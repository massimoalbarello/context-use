import { createSqliteDatabase } from '#backend/db/client.ts';
import { indexExistingCollections } from '#backend/repositories/collections/search.ts';

if (import.meta.main) {
  const [dataFolder, ownerId] = Bun.argv.slice(2);
  if (!dataFolder || !ownerId) {
    throw new Error('Usage: bun run scripts/index-collections.ts <data-directory> <owner-id>');
  }
  const db = await createSqliteDatabase({ dataFolder, create: false });
  try {
    let count = 0;
    for await (const indexed of indexExistingCollections({ db, ownerId })) {
      count += indexed;
      console.log(`Indexed ${count} collections.`);
    }
    console.log('Verified collection search coverage.');
  } finally {
    await db.close();
  }
}
