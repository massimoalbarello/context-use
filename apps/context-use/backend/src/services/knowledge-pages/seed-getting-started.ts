/// <reference path="../../text-assets.d.ts" />

import { parseKnowledgePageMarkdown } from '#backend/models/knowledge-pages/markdown.ts';
import { readableIdFrom } from '#backend/models/readable-ids/model.ts';
import type { KnowledgeProfilesRepositoryContract } from '#backend/repositories/knowledge-profiles/repository.ts';
import type { KnowledgePagesServiceContract } from '#backend/services/knowledge-pages/service.ts';
import guide from './getting-started.md' with { type: 'text' };
import importGuide from './import-existing-memories.md' with { type: 'text' };

const walkthroughId = readableIdFrom(parseKnowledgePageMarkdown(guide).title);
const importGuideId = readableIdFrom(parseKnowledgePageMarkdown(importGuide).title);

export async function seedGettingStarted({
  ownerId,
  profiles,
  pages,
}: {
  ownerId: string;
  profiles: Pick<KnowledgeProfilesRepositoryContract, 'find'>;
  pages: Pick<KnowledgePagesServiceContract, 'create' | 'preview'>;
}): Promise<void> {
  if (await profiles.find({ ownerId })) {
    return;
  }
  if (await pages.preview({ ownerId, readableId: walkthroughId, includeArchived: true })) {
    return;
  }

  // Create the link target first. A retry can reuse an intact guide after an interrupted seed.
  const create = (markdown: string) =>
    pages.create({
      ownerId,
      actor: { kind: 'owner' },
      message: 'Add an onboarding guide',
      markdown,
    });
  const companion = await create(importGuide);
  if (companion.state === 'title_conflict') {
    const existing = await pages.preview({ ownerId, readableId: importGuideId });
    if (
      existing?.markdown !== importGuide ||
      existing.revisionNumber !== 1 ||
      existing.publishedAt
    ) {
      return;
    }
  } else if (companion.state !== 'saved') {
    throw new Error(`Could not seed the memory import guide: ${companion.state}`);
  }

  const result = await create(guide);
  if (result.state !== 'saved' && result.state !== 'title_conflict') {
    throw new Error(`Could not seed the getting started page: ${result.state}`);
  }
}
