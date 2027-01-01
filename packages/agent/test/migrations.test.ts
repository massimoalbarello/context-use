import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { migrate } from '../migrations.ts';

test('a versioned client applies only pending SQL and can retry a failed upgrade', async () => {
  using db = new Database(':memory:');
  db.exec(
    "create table note (body text); insert into note values ('saved'); pragma user_version=1;",
  );
  const files = new Map([
    ['0001_initial.sql', new Blob(['create table note (body text);'])],
    ['0002_title.sql', new Blob(['alter table note add column title text; invalid sql;'])],
  ]);
  const upgrade = () =>
    migrate({
      db,
      files,
      initialize: () => {
        throw new Error('Already initialized');
      },
    });
  await expect(upgrade()).rejects.toThrow('syntax error');
  expect(db.query('pragma user_version').get()).toEqual({ user_version: 1 });
  expect(db.query('select * from note').get()).toEqual({ body: 'saved' });
  files.set('0002_title.sql', new Blob(['alter table note add column title text;']));
  await upgrade();
  await upgrade();
  expect(db.query('pragma user_version').get()).toEqual({ user_version: 2 });
  expect(db.query('select * from note').get()).toEqual({ body: 'saved', title: null });
});

test('missing client migration files fail before any schema change', async () => {
  using db = new Database(':memory:');
  const files = new Map<string, Blob>();
  const upgrade = () => migrate({ db, files, initialize: () => {} });
  await expect(upgrade()).rejects.toThrow('missing');
  files.set('0002_late.sql', new Blob(['create table note (body text);']));
  await expect(upgrade()).rejects.toThrow('0001');
  expect(db.query('pragma user_version').get()).toEqual({ user_version: 0 });
});
