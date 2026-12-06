import { runContextUseCron } from '@context-use/headless/cron';

if (await runContextUseCron()) {
  process.exit(0);
}

await import('./main.ts');
