import { afterAll, beforeAll, expect, test } from 'bun:test';
import { appendFile, chmod, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { FACE_ENGINE_ASSET_FOLDER } from '#backend/lib/embedded-folders.ts';
import { getContextUseBuildOptions } from '../../build.ts';
import { faceRecognitionBuild } from '../../scripts/shared/build-face-recognition.ts';

const backend = resolve(import.meta.dir, '../..');
const EXECUTABLE_MODE = 0o755;
const SLOW_COMPILER_MS = 16_000;
const SLOW_BUILD_TIMEOUT_MS = 30_000;
const PREVIOUS_LOG_LINES = 4096;

let archiveDirectory: string;
let archive: string;
beforeAll(async () => {
  archiveDirectory = await mkdtemp(join(tmpdir(), 'context-use-native-package-'));
  archive = join(archiveDirectory, 'context-use.tgz');
  await Bun.$`bun pm pack --ignore-scripts --filename ${archive} --quiet`.cwd(backend).quiet();
});
afterAll(() => rm(archiveDirectory, { recursive: true, force: true }));

async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'context-use-dev-build-test-')));
  const app = join(root, 'package');
  const bin = join(root, 'bin');
  await mkdir(bin);
  await Bun.$`tar -xzf ${archive} -C ${root}`.quiet();
  await Bun.write(
    join(bin, 'cmake'),
    `#!${process.execPath}
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
if (!await Bun.file('CMakeLists.txt').exists() || !await Bun.file('main.cpp').exists()) process.exit(1);
console.log('Performing Test HAVE_C_WNON_VIRTUAL_DTOR - Failed');
if (process.argv.includes('--build')) {
  console.log('[ 20%] Building a compiler dependency');
  console.error('Compiler diagnostic: checking optional features');
  if (process.env.TEST_COMPILER_SLOW) await Bun.sleep(${SLOW_COMPILER_MS});
  if (process.env.TEST_COMPILER_FAILURE) {
    for (let i = 0; i < 150; i++) console.log('Compiler progress ' + i);
    console.error('fatal error: fixture dependency is missing');
    process.exit(7);
  }
  const output = join(process.argv[process.argv.indexOf('--build') + 1], 'runtime');
  await mkdir(output, { recursive: true });
  await Bun.write(join(output, 'face-analyzer'), 'compiled engine');
}
`,
  );
  await chmod(join(bin, 'cmake'), EXECUTABLE_MODE);
  await Bun.write(
    join(bin, 'docker'),
    `#!${process.execPath}
if (process.argv[2] === 'info') {
  if (process.env.TEST_DOCKER_UNAVAILABLE) {
    console.error('Docker client plugin inventory');
    console.error('Cannot connect to the Docker daemon at fixture.sock');
    process.exit(1);
  }
} else {
  if (!await Bun.file('Dockerfile').exists() || process.argv.at(-1) !== '.') process.exit(1);
  const output = process.argv[process.argv.indexOf('--output') + 1].split('dest=')[1];
  await Bun.write(output + '/face-analyzer', 'Linux engine');
  await Bun.write(${JSON.stringify(join(root, 'docker-build-started'))}, 'started');
}
`,
  );
  await chmod(join(bin, 'docker'), EXECUTABLE_MODE);
  return {
    root,
    app,
    engine: join(app, '.cache/face-engine-host/face-analyzer'),
    log: join(app, '.cache/face-build-host/build.log'),
    run: async ({
      command,
      fail = false,
      slow = false,
      dockerUnavailable = false,
    }: {
      command: 'build:faces' | 'build:faces:host';
      fail?: boolean;
      slow?: boolean;
      dockerUnavailable?: boolean;
    }) => {
      const child = Bun.spawn([process.execPath, 'run', '--silent', command], {
        cwd: app,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          TEST_COMPILER_FAILURE: fail ? '1' : undefined,
          TEST_COMPILER_SLOW: slow ? '1' : undefined,
          BUILD_TARGET: 'bun-linux-x64',
          TEST_DOCKER_UNAVAILABLE: dockerUnavailable ? '1' : undefined,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      return { code, stdout, stderr };
    },
    close: () => rm(root, { recursive: true, force: true }),
  };
}

test('the build helper omits the analyzer by default and can embed a supplied executable', async () => {
  const plain = await getContextUseBuildOptions();
  try {
    expect(plain.assets.some((path) => basename(path) === FACE_ENGINE_ASSET_FOLDER)).toBe(false);
  } finally {
    await plain.dispose();
  }

  const root = await mkdtemp(join(tmpdir(), 'context-use-supplied-analyzer-'));
  try {
    const input = join(root, 'custom-engine');
    await Bun.write(input, 'supplied analyzer');
    const build = await getContextUseBuildOptions({
      faceRecognition: faceRecognitionBuild({ faceAnalyzerPath: input }),
    });
    try {
      const folder = build.assets.find((path) => basename(path) === FACE_ENGINE_ASSET_FOLDER);
      expect(await Bun.file(join(folder!, 'face-analyzer')).text()).toBe('supplied analyzer');
    } finally {
      await build.dispose();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('managed builds reuse the matching native inputs and keep host and Linux binaries separate', async () => {
  const context = await fixture();
  try {
    const inspect = `
      import { prepareFaceAnalyzer } from './scripts/build-faces.ts';
      const executable = await prepareFaceAnalyzer(process.argv[1]);
      console.log(await Bun.file(executable).text());
    `;
    const prepare = ({ target, offline = false }: { target: string; offline?: boolean }) =>
      Bun.$`bun -e ${inspect} ${target}`
        .cwd(context.app)
        .env({
          ...process.env,
          PATH: `${join(context.root, 'bin')}:${process.env.PATH}`,
          XDG_CACHE_HOME: join(context.root, 'cache'),
          TMPDIR: context.root,
          TEST_COMPILER_FAILURE: offline ? '1' : '',
          TEST_DOCKER_UNAVAILABLE: offline ? '1' : '',
        })
        .quiet()
        .nothrow();

    expect((await prepare({ target: 'host' })).text()).toContain('compiled engine');
    expect((await prepare({ target: 'bun-linux-x64' })).text()).toContain('Linux engine');
    expect((await prepare({ target: 'host', offline: true })).text().trim()).toBe(
      'compiled engine',
    );
    expect(
      (await prepare({ target: 'bun-linux-x64-baseline-musl', offline: true })).text().trim(),
    ).toBe('Linux engine');
    expect((await prepare({ target: 'bun-linux-arm64' })).stderr.toString()).toContain(
      'Unsupported face analyzer target',
    );

    await appendFile(join(context.app, 'native/faces/main.cpp'), '\n// different build input\n');
    expect((await prepare({ target: 'host', offline: true })).exitCode).not.toBe(0);
    expect((await prepare({ target: 'host' })).text()).toContain('compiled engine');
  } finally {
    await context.close();
  }
});

test('an unavailable Docker daemon reports recovery steps before compiling for Linux', async () => {
  const context = await fixture();
  try {
    const engine = join(context.app, '.cache/face-engine-linux/face-analyzer');
    await Bun.write(engine, 'previous Linux engine');
    const result = await context.run({
      command: 'build:faces',
      dockerUnavailable: true,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Docker is not running or cannot be reached.');
    expect(result.stderr).toContain('open Docker Desktop');
    expect(result.stderr).toContain('wait until `docker info` succeeds');
    expect(result.stderr).toContain('retry the same command');
    expect(result.stderr).not.toContain('Docker client plugin inventory');
    expect(result.stderr).not.toContain('Cannot connect to the Docker daemon at fixture.sock');
    expect(result.stderr).not.toContain('BuildPrerequisiteError');
    const logPath = join(context.app, '.cache/face-build-linux/build.log');
    expect(result.stderr).toContain(`Full build output: ${logPath}`);
    const log = await Bun.file(logPath).text();
    expect(log).toContain('Docker client plugin inventory');
    expect(log).toContain('Cannot connect to the Docker daemon at fixture.sock');
    expect(result.stdout).not.toContain('Face recognition ready');
    expect(await Bun.file(join(context.root, 'docker-build-started')).exists()).toBe(false);
    expect(await Bun.file(engine).text()).toBe('previous Linux engine');
  } finally {
    await context.close();
  }
});

test('an available Docker daemon allows the Linux build to proceed', async () => {
  const context = await fixture();
  try {
    const result = await context.run({ command: 'build:faces' });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Face recognition ready');
    expect(await Bun.file(join(context.root, 'docker-build-started')).exists()).toBe(true);
  } finally {
    await context.close();
  }
});

test('the optional native build installs the local engine', async () => {
  const context = await fixture();
  try {
    const result = await context.run({ command: 'build:faces:host' });
    expect(result.code).toBe(0);
    expect(await Bun.file(context.engine).text()).toBe('compiled engine');
    expect(result.stdout).toContain('first build can take several minutes');
    expect(result.stdout).toContain('Checking build configuration');
    expect(result.stdout).toContain('Building face recognition engine');
    expect(result.stdout).toContain('Face recognition ready');
    expect(result.stdout).not.toContain('HAVE_C_WNON_VIRTUAL_DTOR');
    expect(result.stdout).not.toContain('Building a compiler dependency');
    expect(result.stderr).toBe('');
    const log = await Bun.file(context.log).text();
    expect(log).toContain('HAVE_C_WNON_VIRTUAL_DTOR');
    expect(log).toContain('Compiler diagnostic: checking optional features');
  } finally {
    await context.close();
  }
});

test('a failed optional native build preserves the engine and full diagnostics', async () => {
  const context = await fixture();
  try {
    await Bun.write(context.engine, 'previous working engine');
    await Bun.write(context.log, 'Previous successful build output\n'.repeat(PREVIOUS_LOG_LINES));
    const result = await context.run({ command: 'build:faces:host', fail: true });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('exit 7');
    expect(result.stderr).toContain(context.log);
    expect(result.stdout).not.toContain('Face recognition ready');
    expect(result.stdout).not.toContain('Compiler progress');
    expect(result.stderr).toContain('fatal error: fixture dependency is missing');
    expect(result.stderr).not.toContain('Compiler progress 0\n');
    const log = await Bun.file(context.log).text();
    expect(log).toContain('Compiler progress 0');
    expect(log).toContain('Compiler progress 149');
    expect(log).toContain('fatal error: fixture dependency is missing');
    expect(log).not.toContain('Previous successful build output');
    expect(await Bun.file(context.engine).text()).toBe('previous working engine');
  } finally {
    await context.close();
  }
});

test(
  'a quiet compiler still reports elapsed progress when output is piped through Turbo or CI',
  async () => {
    const context = await fixture();
    try {
      const result = await context.run({
        command: 'build:faces:host',
        slow: true,
      });
      expect(result.code).toBe(0);
      expect(result.stdout).toMatch(/Building face recognition engine · [1-9]\d*s elapsed/);
      expect(result.stdout).toContain('Face recognition ready');
      expect(result.stdout).not.toContain('Building a compiler dependency');
      expect(result.stderr).toBe('');
    } finally {
      await context.close();
    }
  },
  SLOW_BUILD_TIMEOUT_MS,
);
