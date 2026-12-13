import {
  type ContextUseApi,
  type ContextUseApiWithFaceRecognition,
  type ContextUseApiWithSync,
  type PasskeyChange,
  type PasskeyChangePlugin,
  publicResourcePath,
} from '@context-use/context-use/client';
import { normalizeKnowledgeHeadingId } from '@context-use/context-use/markdown';
import { McpEntitySchema } from '@context-use/context-use/mcp';
import { treaty } from '@elysiajs/eden';
import { createAuthClient, InferPlugin } from 'better-auth/client';

const api = treaty<ContextUseApi>(location.origin);
const faceApi = treaty<ContextUseApiWithFaceRecognition>(location.origin);
const syncApi = treaty<ContextUseApiWithSync>(location.origin);
const auth = createAuthClient({ plugins: [InferPlugin<PasskeyChangePlugin>()] });

export async function passkeyChallenge(change: PasskeyChange) {
  const { data } = await auth.passkey.beginChange(change);
  return data?.challenge;
}

export async function createPage(markdown: string) {
  const { data } = await api.api.pages.post({ markdown, changeMessage: 'Create a page' });
  return data?.readableId;
}

export function entityHeading(entity: unknown) {
  return normalizeKnowledgeHeadingId(McpEntitySchema.parse(entity).name);
}

export const publicPage = publicResourcePath({ kind: 'page', publicId: 'example' });

export const faceSettings = faceApi.api['face-recognition'].settings.get;
export const assetFaces = faceApi.api.assets({ assetReadableId: 'portrait' }).faces.get;
// @ts-expect-error The default host has no face recognition settings.
export type MissingFaceSettings = (typeof api.api)['face-recognition'];
// @ts-expect-error Uploaded images need no face analysis.
export const missingFaces = api.api.assets({ assetReadableId: 'portrait' }).faces;

export const listSyncs = syncApi.api.syncs.managed.get;
// @ts-expect-error Hosts without sync do not expose managed providers.
export type MissingSyncs = typeof api.api.syncs;

// @ts-expect-error The route contract requires a markdown string.
export const invalidMarkdown: Parameters<typeof api.api.pages.post>[0]['markdown'] = 42;
// @ts-expect-error This frontend has no Bun runtime types.
export type ServerRuntime = typeof Bun;
