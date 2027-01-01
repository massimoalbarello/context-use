import { mkdir, rename } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { $ } from 'bun';
import electron from 'electron';
import { version } from 'electron/package.json';
import { productName } from './package.json';

// The Dock reads the bundle metadata before Electron runs main.mjs.
// Clone the installed runtime so other projects keep their own identity.
async function macLauncher() {
  const output = join(import.meta.dirname, 'dist', version);
  const contents = join(output, `${productName}.app/Contents`);
  const executable = join(contents, 'MacOS', productName);
  const resources = join(contents, 'Resources');
  const app = join(resources, 'app');
  const manifest = join(app, 'package.json');
  if (await Bun.file(manifest).exists()) {
    return executable;
  }

  await mkdir(output, { recursive: true });
  await $`/bin/cp -cR ${join(electron, '../../..')}/ ${join(contents, '..')}`;
  const plist = join(contents, 'Info.plist');
  for (const key of ['CFBundleName', 'CFBundleDisplayName', 'CFBundleExecutable']) {
    await $`plutil -replace ${key} -string ${productName} ${plist}`;
  }
  await $`plutil -replace CFBundleIdentifier -string com.context-use.desktop ${plist}`;
  await rename(join(contents, 'MacOS/Electron'), executable);
  const icons = join(output, 'app.iconset');
  await Bun.write(join(icons, 'icon_512x512@2x.png'), Bun.file('icon.png'));
  await $`iconutil -c icns ${icons} -o ${join(resources, 'electron.icns')}`;
  const main = relative(app, join(import.meta.dirname, 'main.mjs'));
  await Bun.write(manifest, JSON.stringify({ name: productName, main }));
  return executable;
}

if (process.platform === 'darwin') {
  const executable = await macLauncher();
  process.execve(executable, [executable], process.env);
} else {
  await $`electron main.mjs`;
}
