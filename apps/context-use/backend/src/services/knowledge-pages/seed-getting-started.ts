/// <reference path="../../text-assets.d.ts" />

import type { KnowledgeProfilesRepositoryContract } from '#backend/repositories/knowledge-profiles/repository.ts';
import type { KnowledgePagesServiceContract } from '#backend/services/knowledge-pages/service.ts';
import guide from './getting-started.md' with { type: 'text' };

export async function seedGettingStarted({
  ownerId,
  profiles,
  pages,
}: {
  ownerId: string;
  profiles: Pick<KnowledgeProfilesRepositoryContract, 'find'>;
  pages: Pick<KnowledgePagesServiceContract, 'create'>;
}): Promise<void> {
  if (await profiles.find({ ownerId })) {
    return;
  }
  const result = await pages.create({
    ownerId,
    actor: { kind: 'owner' },
    message: 'Add the getting started guide',
    markdown: guide,
  });
  // The original readable ID stays reserved through edits and archiving.
  if (result.state !== 'saved' && result.state !== 'title_conflict') {
    throw new Error(`Could not seed the getting started page: ${result.state}`);
  }
}
