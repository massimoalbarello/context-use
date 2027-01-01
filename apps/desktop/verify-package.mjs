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
  } finally {
    await app.close();
  }
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
