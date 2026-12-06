import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { clearLine, cursorTo } from 'node:readline';

const packageRoot = resolve(import.meta.dir, '..');
const nativeSource = join(packageRoot, 'native/faces');
const SPINNER_FRAMES = ['|', '/', '-', '\\'];
const SPINNER_INTERVAL_MS = 100;
const STATUS_INTERVAL_MS = 15_000;
const MILLISECONDS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const FAILURE_LOG_BYTES = 8192;
const FAILURE_LOG_LINES = 12;

class BuildPrerequisiteError extends Error {}

async function printFailureDiagnostics({ error, logPath }: { error: unknown; logPath: string }) {
  if (error instanceof BuildPrerequisiteError) {
    return;
  }
  const file = Bun.file(logPath);
  const tail = await file.slice(Math.max(0, file.size - FAILURE_LOG_BYTES)).text();
  if (tail.trim()) {
    console.error(tail.trim().split(/\r?\n/).slice(-FAILURE_LOG_LINES).join('\n'));
  }
}

function isHostTarget(target: string) {
  if (target === 'host') {
    return true;
  }
  if (/^bun-linux-x64(?:-(?:baseline|modern))?(?:-(?:glibc|musl))?$/.test(target)) {
    return false;
  }
  throw new Error(
    `Unsupported face analyzer target ${target}. Use host or a Bun Linux x64 target.`,
  );
}

async function buildFaceAnalyzer({
  host,
  build,
  destination,
  logPath = join(build, 'build.log'),
}: {
  host: boolean;
  build: string;
  destination: string;
  logPath?: string;
}) {
  await mkdir(build, { recursive: true });
  await writeFile(logPath, '');
  const log = Bun.file(logPath).writer();
  const started = performance.now();
  function elapsed() {
    const seconds = Math.floor((performance.now() - started) / MILLISECONDS_PER_SECOND);
    const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
    return minutes ? `${minutes}m ${seconds % SECONDS_PER_MINUTE}s` : `${seconds}s`;
  }
  console.log(`Preparing face recognition for ${host ? 'this computer' : 'Linux deployment'}.`);
  console.log(
    'This builds the engine that finds people in images. The first build can take several minutes; later builds reuse cached work.',
  );

  async function run({ command, label }: { command: string[]; label: string }) {
    log.write(`\n> ${command.join(' ')}\n`);
    if (!Bun.which(command[0]!)) {
      throw new BuildPrerequisiteError(
        `${command[0]} is required to build face recognition. ${host ? 'Install CMake 3.24+ and a C++ toolchain (on macOS: brew install cmake and xcode-select --install).' : 'Install and start Docker.'}`,
      );
    }
    const child = Bun.spawn(command, {
      cwd: nativeSource,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const interrupt = () => child.kill('SIGINT');
    const terminate = () => child.kill('SIGTERM');
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', terminate);
    const interactive = Boolean(process.stdout.isTTY);
    let frame = 0;
    function progress() {
      const message = `${interactive ? SPINNER_FRAMES[frame++ % SPINNER_FRAMES.length] : '…'} ${label} · ${elapsed()} elapsed`;
      if (interactive) {
        clearLine(process.stdout, 0);
        cursorTo(process.stdout, 0);
        process.stdout.write(message);
      } else {
        console.log(message);
      }
    }
    progress();
    const timer = setInterval(progress, interactive ? SPINNER_INTERVAL_MS : STATUS_INTERVAL_MS);
    async function capture(stream: ReadableStream<Uint8Array>) {
      for await (const chunk of stream) {
        log.write(chunk);
      }
    }
    try {
      const [exitCode] = await Promise.all([
        child.exited,
        capture(child.stdout),
        capture(child.stderr),
      ]);
      if (exitCode !== 0) {
        throw new Error(`${label} failed (exit ${exitCode}).`);
      }
    } finally {
      clearInterval(timer);
      if (interactive) {
        clearLine(process.stdout, 0);
        cursorTo(process.stdout, 0);
      }
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', terminate);
    }
  }

  try {
    if (host) {
      await run({
        label: 'Checking build configuration',
        command: ['cmake', '-S', '.', '-B', build, '-DCMAKE_BUILD_TYPE=Release'],
      });
      await run({
        label: 'Building face recognition engine',
        command: ['cmake', '--build', build, '--target', 'face-analyzer', '-j2'],
      });
    } else {
      try {
        await run({ label: 'Checking Docker', command: ['docker', 'info'] });
      } catch (error) {
        if (error instanceof BuildPrerequisiteError) {
          throw error;
        }
        throw new BuildPrerequisiteError(
          'Docker is not running or cannot be reached. Start Docker (on macOS, open Docker Desktop), wait until `docker info` succeeds, then retry the same command.',
        );
      }
      await run({
        label: 'Building face recognition engine',
        command: [
          'docker',
          'buildx',
          'build',
          '--platform',
          'linux/amd64',
          '--progress=plain',
          '--output',
          `type=local,dest=${join(build, 'runtime')}`,
          '.',
        ],
      });
    }
    await mkdir(destination, { recursive: true, mode: 0o700 });
    const temporary = join(destination, `face-analyzer-${Bun.randomUUIDv7()}`);
    try {
      await cp(join(build, 'runtime/face-analyzer'), temporary);
      await rename(temporary, join(destination, 'face-analyzer'));
    } finally {
      await rm(temporary, { force: true });
    }
    console.log(`Face recognition ready · ${elapsed()}.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await log.flush();
    await printFailureDiagnostics({ error, logPath });
    log.write(`\n${message}\n`);
    throw new Error(`${message}\nFull build output: ${logPath}`);
  } finally {
    await log.end();
  }
}

/** Resolve a build artifact independently of the host project and the package installation. */
export async function prepareFaceAnalyzer(
  target: 'host' | Bun.Build.CompileTarget,
): Promise<string> {
  const host = isHostTarget(target);
  const hasher = new Bun.CryptoHasher('sha256');
  hasher.update(await Bun.file(import.meta.path).arrayBuffer());
  const files = Array.from(
    new Bun.Glob('**/*').scanSync({ cwd: nativeSource, onlyFiles: true }),
  ).sort();
  for (const name of files) {
    hasher.update(name);
    hasher.update(await Bun.file(join(nativeSource, name)).arrayBuffer());
  }
  const cacheRoot = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  // All supported Linux compile targets run the same statically linked x64 executable.
  const platform = host ? `host-${process.platform}-${process.arch}` : 'linux-x64-static';
  const destination = join(
    cacheRoot,
    'context-use',
    'face-analyzers',
    platform,
    hasher.digest('hex'),
  );
  const binary = join(destination, 'face-analyzer');
  if (await Bun.file(binary).exists()) {
    return binary;
  }

  // Separate builds can publish the same artifact atomically without sharing compiler state.
  const scratch = await mkdtemp(join(tmpdir(), 'context-use-face-build-'));
  const build = join(scratch, 'build');
  try {
    await buildFaceAnalyzer({ host, build, destination, logPath: join(scratch, 'build.log') });
  } catch (error) {
    await rm(build, { recursive: true, force: true });
    throw error;
  }
  await rm(scratch, { recursive: true, force: true });
  return binary;
}

if (import.meta.main) {
  try {
    const target = Bun.argv.includes('--host')
      ? 'host'
      : process.env.BUILD_TARGET || 'bun-linux-x64';
    const host = isHostTarget(target);
    await buildFaceAnalyzer({
      host,
      build: join(packageRoot, '.cache', host ? 'face-build-host' : 'face-build-linux'),
      destination: join(packageRoot, '.cache', host ? 'face-engine-host' : 'face-engine-linux'),
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
