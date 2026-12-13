import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { publishPackage } from '@repo/build-tools/publish-package';
import metadata from '../packages/context-use/package.json';

export function prepareContextUseComparison({
  artifactPath,
  directory,
  version,
}: {
  artifactPath: string;
  directory: string;
  version: string;
}) {
  execFileSync('tar', ['-xzf', artifactPath, '--strip-components=1', '-C', directory]);
  // Use the same manifest writer as the build to preserve the packaged dependency order.
  execFileSync(process.execPath, ['pm', 'pkg', 'set', `version=${version}`], { cwd: directory });
}

if (import.meta.main) {
  const tarball = process.argv[2];
  assert.ok(tarball, 'Pass the verified Context Use tarball');
  const artifactPath = resolve(tarball);
  await publishPackage({
    artifactPath,
    metadata,
    prepareComparison: (input) => prepareContextUseComparison({ ...input, artifactPath }),
  });
}
