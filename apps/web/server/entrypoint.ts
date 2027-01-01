import { runContextUseCron } from '@context-use/context-use/cron';

if (await runContextUseCron()) {
  process.exit(0);
}

await import('./main.ts');
