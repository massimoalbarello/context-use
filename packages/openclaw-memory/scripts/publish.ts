import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { publishPackage } from '@repo/build-tools/publish-package';
import metadata from '../package.json';

if (import.meta.main) {
  const artifactPath = process.argv[2];
  assert.ok(artifactPath, 'Pass the verified package tarball');
  const published = await publishPackage({
    artifactPath,
    metadata,
    prepareComparison: ({ directory, version }) => {
      // The plugin embeds the generated release version in its JavaScript.
      execFileSync(process.execPath, [resolve(import.meta.dir, 'build.ts'), directory, version]);
    },
  });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `published=${published}\n`);
  }
}
