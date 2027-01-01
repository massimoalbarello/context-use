import { strictEqual } from 'node:assert';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from 'playwright';

const profile = await mkdtemp(join(tmpdir(), 'context-use-smoke-'));
try {
  const app = await electron.launch({
    executablePath: resolve(process.argv[2]),
    args: [`--user-data-dir=${profile}`],
    cwd: profile,
  });
  try {
    const page = await app.firstWindow();
    await page.getByRole('link', { name: 'Sign in to your Context Use cloud instance' }).click();
    await page.getByLabel('Instance URL').waitFor();
    await page.getByRole('link', { name: 'Back to setup' }).click();
    await page.getByRole('link', { name: 'Create your local Context Use instance' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Desktop test');
    await page.getByLabel('Distinguishing description').fill('Smoke test');
    await page.getByRole('button', { name: 'Create my profile' }).click();
    await page.getByRole('searchbox', { name: 'Search pages' }).waitFor();
    await page.getByRole('button', { name: 'Open sidebar' }).click();
    await page.getByRole('link', { name: 'Agent', exact: true }).click();
    await page.getByRole('button', { name: 'Continue with ChatGPT' }).waitFor();
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('link', { name: 'Appearance' }).click();
    const solid = page.getByRole('button', { name: 'Solid', pressed: true });
    const glass = page.getByRole('button', { name: 'Liquid Glass', pressed: true });
    await solid.waitFor();
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.getByRole('button', { name: 'Liquid Glass' }).click();
    await glass.waitFor();
    strictEqual(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'dark');
    await page.reload();
    await glass.waitFor();
    await page.getByRole('button', { name: 'Light' }).click();
    await page.getByRole('button', { name: 'Light', pressed: true }).waitFor();
    strictEqual(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'light');
    await page.getByRole('button', { name: 'Solid' }).click();
    await solid.waitFor();
    strictEqual(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'system');
  } finally {
    await app.close();
  }
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
