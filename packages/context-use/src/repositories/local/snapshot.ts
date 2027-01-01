import type { SQL } from 'bun';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';

export async function referencedFiles(db: SQL) {
  return (await db`
    select storage_key, content_hash, size_bytes from asset where owner_id=${OWNER_USER_ID}
    union all
    select storage_key, content_hash, size_bytes from knowledge_page_revision where owner_id=${OWNER_USER_ID}
  `) as { storage_key: string; content_hash: string; size_bytes: number }[];
}

// Start from SQLite's consistent copy so revision links, editing state and FTS rowids survive.
// Only the disposable copy is writable. VACUUM removes free pages left by deleted credentials.
export async function sanitizeSnapshot({ db, setupHash }: { db: SQL; setupHash: string }) {
  const [source] = await db`
    select workspace_id from local_workspace where owner_id=${OWNER_USER_ID}
    and (select count(*) from auth_user)=1
    and not exists(select 1 from auth_passkey)
    and not exists(select 1 from record)
    and not exists(select 1 from workspace_import)
  `;
  if (!source || !/^[a-f0-9]{64}$/.test(setupHash)) {
    throw new Error('Expected a local workspace and a protected deployment.');
  }
  const localOnly = [
    'auth_session',
    'auth_account',
    'auth_verification',
    'auth_jwks',
    'auth_oauthAccessToken',
    'auth_oauthRefreshToken',
    'auth_oauthConsent',
    'auth_oauthClientAssertion',
    'auth_oauthClientResource',
    'auth_oauthResource',
    'auth_oauthClient',
    'api_key',
    'publication_approval',
    'publication_authorization',
    'knowledge_page_revision_deletion_queue',
    'asset_depicts_entity',
    'entity_face_reference',
    'asset_face',
    'asset_face_analysis',
    'face_recognition_setting',
    'local_workspace',
  ];
  const known = new Set([
    ...localOnly,
    '__migrations',
    'auth_user',
    'auth_passkey',
    'workspace_import',
    'entity',
    'knowledge_profile',
    'asset',
    'collections',
    'knowledge_page',
    'knowledge_page_revision',
    'knowledge_page_asset_usage',
    'knowledge_page_entity_mention',
    'knowledge_page_reference',
    'knowledge_page_record_reference',
    'mcp_client_authorization',
    'record',
    'record_asset_usage',
    'resource_change',
    'hypermedia_search_resource',
    'hypermedia_search_fts',
  ]);
  for (const { name } of await db`select name from pragma_table_list where "schema"='main'
      and type in ('table','virtual') and name not glob 'sqlite_*'`) {
    if (!known.has(name)) {
      throw new Error('Unsupported local database. Update Context Use before deploying.');
    }
  }
  await db.unsafe('PRAGMA foreign_keys=OFF');
  for (const name of localOnly) {
    await db.unsafe(`delete from "${name}"`);
  }
  await db.unsafe(`
    update knowledge_page set public_id=null, published_at=null, published_revision_id=null,public_homepage=0;
    update asset set public_id=null, published_at=null;
    update entity set public_id=null, published_at=null;
    update auth_user set image=null;
  `);
  // Preserve only named, archived authors needed by existing revision foreign keys.
  await db`delete from mcp_client_authorization where id not in
    (select author_mcp_client_authorization_id from knowledge_page_revision where author_kind='mcp_client')`;
  const now = new Date().toISOString();
  await db`update mcp_client_authorization set archived_at=${now}, verified_client_id=null, oauth_client_id=id`;
  await db`insert into auth_oauthClient(id,clientId,disabled,redirectUris)
    select id,id,1,'[]' from mcp_client_authorization`;
  await db.unsafe('VACUUM');
  return source.workspace_id as string;
}

export async function sealSnapshot({
  db,
  workspaceId,
  setupHash,
  digest,
}: {
  db: SQL;
  workspaceId: string;
  setupHash: string;
  digest: string;
}) {
  const now = new Date().toISOString();
  await db`insert into workspace_import(owner_id,workspace_id,digest,committed_at,setup_hash)
    values(${OWNER_USER_ID},${workspaceId},${digest},${now},${setupHash})`;
  if ((await db.unsafe('PRAGMA foreign_key_check')).length) {
    throw new Error('Invalid snapshot references');
  }
}
