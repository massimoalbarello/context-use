import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { getContextUseBuildOptions } from '@context-use/context-use/build';
import { packager } from '@electron/packager';
import { clientMigrationDirectory } from '@repo/agent/migrations';
import { $ } from 'bun';
import { devDependencies, productName } from './package.json';

const launch = process.argv.includes('--launch');
if (process.platform !== 'darwin') {
  if (!launch) {
    throw new Error('Desktop distribution requires macOS.');
  }
  await $`electron main.mjs`;
  process.exit(0);
}

const output = join(import.meta.dir, 'dist');
const app = join(output, 'app');
const host = join(output, 'context-use-host');
await rm(app, { recursive: true, force: true });
await mkdir(app, { recursive: true });

const build = await getContextUseBuildOptions();
try {
  await Bun.build({
    entrypoints: ['./host.ts'],
    target: 'bun',
    compile: {
      outfile: host,
      assets: [
        join(import.meta.dir, '../web/dist/instance/public'),
        clientMigrationDirectory,
        ...build.assets,
      ],
    },
    plugins: build.plugins,
    external: build.external,
    naming: { asset: '[dir]/[name].[ext]' },
  });
} finally {
  await build.dispose();
}

await Bun.build({
  entrypoints: ['./main.mjs'],
  target: 'node',
  external: ['electron'],
  outdir: app,
  naming: 'main.mjs',
});
await Bun.write(
  join(app, 'package.json'),
  JSON.stringify({
    name: 'context-use',
    productName,
    main: 'main.mjs',
    version: `0.0.${process.env.GITHUB_RUN_NUMBER ?? 0}`,
  }),
);
for (const file of ['preload.cjs', 'icon.png']) {
  await copyFile(file, join(app, file));
}

const icons = join(output, 'app.iconset');
const icon = join(output, 'app.icns');
await mkdir(icons, { recursive: true });
await copyFile('icon.png', join(icons, 'icon_512x512@2x.png'));
await $`iconutil -c icns ${icons} -o ${icon}`;

const [folder] = await packager({
  dir: app,
  out: output,
  name: productName,
  appBundleId: 'com.context-use.desktop',
  electronVersion: devDependencies.electron,
  extraResource: host,
  icon,
  overwrite: true,
  prune: false,
  asar: true,
});
if (!folder) {
  throw new Error('Electron packaging failed.');
}

const bundle = join(folder, `${productName}.app`);
for (const notice of ['LICENSE', 'LICENSES.chromium.html']) {
  await copyFile(join(folder, notice), join(bundle, 'Contents/Resources', notice));
}
await $`codesign --force --deep --sign - ${bundle}`;
await $`codesign --verify --deep --strict ${bundle}`;
const executable = join(bundle, 'Contents/MacOS', productName);
if (launch) {
  await $`${executable}`;
} else {
  await $`node verify-package.mjs ${executable}`;
  const archive = join(output, `Context-Use-macOS-${process.arch}.zip`);
  await $`ditto -c -k --sequesterRsrc --keepParent ${bundle} ${archive}`;
}
