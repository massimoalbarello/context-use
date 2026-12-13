import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import semver from 'semver';

function publishedPackage(spec: string): { version: string; 'dist.integrity': string } | null {
  const result = spawnSync('npm', ['view', spec, 'version', 'dist.integrity', '--json'], {
    encoding: 'utf8',
  });
  if (result.error) {
    throw result.error;
  }
  const output = JSON.parse(result.stdout);
  if (result.status === 0) {
    return output;
  }
  if (output.error?.code === 'E404') {
    return null;
  }
  throw new Error(`npm view ${spec} failed: ${result.stderr}`);
}

interface PublishOptions {
  artifactPath: string;
  metadata: { name: string; publishConfig: { tag: string; access: string } };
  prepareComparison(input: { directory: string; version: string }): void;
}

async function hasPublishedChanges({
  spec,
  version,
  prepareComparison,
}: {
  spec: string;
  version: string;
  prepareComparison: PublishOptions['prepareComparison'];
}): Promise<boolean> {
  const temporary = await mkdtemp(join(tmpdir(), 'context-use-release-compare-'));
  try {
    const directory = join(temporary, 'package');
    await mkdir(directory);
    prepareComparison({ directory, version });
    const changes = execFileSync(
      'npm',
      ['diff', '--diff', spec, '--diff', directory, '--diff-name-only', '--ignore-scripts'],
      { cwd: temporary, encoding: 'utf8' },
    );
    return changes.trim().length > 0;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

// The workflow serializes publishers so the tag cannot change between this check and publication.
export async function publishPackage({
  artifactPath,
  metadata,
  prepareComparison,
}: PublishOptions): Promise<boolean> {
  const artifact = resolve(artifactPath);
  const pkg = JSON.parse(
    execFileSync('tar', ['-xOf', artifact, 'package/package.json'], { encoding: 'utf8' }),
  );
  assert.equal(pkg.name, metadata.name);
  const { tag, access } = metadata.publishConfig;
  assert.equal(
    semver.prerelease(pkg.version)?.[0],
    tag,
    'The artifact must be a prerelease for the configured tag',
  );
  const integrity = `sha512-${createHash('sha512').update(readFileSync(artifact)).digest('base64')}`;
  const spec = `${pkg.name}@${pkg.version}`;
  const existing = publishedPackage(spec);
  if (existing) {
    assert.equal(
      existing['dist.integrity'],
      integrity,
      `${spec} already exists with different contents`,
    );
    console.log(`${spec} is already published with the verified contents.`);
    return true;
  }

  const current = publishedPackage(`${pkg.name}@${tag}`);
  if (current && semver.gt(current.version, pkg.version)) {
    console.log(`Skipping ${spec}: ${tag} already points to newer version ${current.version}.`);
    return false;
  }
  if (
    current &&
    semver.diff(current.version, pkg.version) === 'prerelease' &&
    !(await hasPublishedChanges({
      spec: `${pkg.name}@${current.version}`,
      version: current.version,
      prepareComparison,
    }))
  ) {
    console.log(`Skipping ${spec}: packaged contents are unchanged from ${current.version}.`);
    return false;
  }
  execFileSync('npm', ['publish', artifact, '--tag', tag, '--access', access, '--ignore-scripts'], {
    stdio: 'inherit',
  });
  return true;
}
