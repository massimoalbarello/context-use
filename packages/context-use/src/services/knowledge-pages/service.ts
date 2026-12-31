import { createLogger } from '#backend/lib/logger.ts';
import type { StorageClient } from '#backend/lib/storage/storage.ts';
import { readVerifiedBytes } from '#backend/lib/storage/verified-file.ts';
import type { CollectionsPatch, MembershipError } from '#backend/models/collections/membership.ts';
import type { ChangeContext } from '#backend/models/history/model.ts';
import { diffPageMarkdown, type KnowledgePageDiff } from '#backend/models/knowledge-pages/diff.ts';
import { createPageDocument, editPageDocument } from '#backend/models/knowledge-pages/document.ts';
import {
  InvalidKnowledgePageMarkdownError,
  parseKnowledgePageWriteMarkdown,
} from '#backend/models/knowledge-pages/markdown.ts';
import type {
  KnowledgePage,
  KnowledgePageIntervalFilter,
  KnowledgePagePreview,
  KnowledgePageRevisionActor,
  KnowledgePageSummary,
  StoredKnowledgePage,
  StoredKnowledgePageRevision,
} from '#backend/models/knowledge-pages/model.ts';
import {
  InvalidTemporalCoverageError,
  type ParsedTemporalCoverage,
  parseTemporalCoverage as parseTemporalCoverageExpression,
  type TemporalBounds,
} from '#backend/models/knowledge-pages/temporal-coverage.ts';
import type { PageTextEdits } from '#backend/models/knowledge-pages/text-edits.ts';
import type { PublicationVisibility } from '#backend/models/publications/model.ts';
import {
  READABLE_ID_SUFFIX_LENGTH,
  readableIdFrom,
  readableIdWithSuffix,
} from '#backend/models/readable-ids/model.ts';
import type { ResourceStatus } from '#backend/models/resource-archiving/model.ts';
import type {
  KnowledgePagesRepositoryContract,
  PageEditSource,
} from '#backend/repositories/knowledge-pages/repository.ts';

const MAX_EDIT_ATTEMPTS = 4;

export type KnowledgePageMutationResult =
  | MembershipError
  | { state: 'invalid_update'; message: string }
  | { state: 'saved'; page: KnowledgePage }
  | { state: 'invalid_markdown'; message: string }
  | { state: 'invalid_temporal_coverage'; message: string }
  | { state: 'not_found' }
  | { state: 'title_conflict' }
  | { state: 'revision_conflict'; currentRevisionNumber: number }
  | { state: 'link_target_not_found'; target: string };

function checkEditConflict({
  existing,
  input,
  previousCoverage,
}: {
  existing: PageEditSource;
  input: Parameters<KnowledgePagesService['update']>[0];
  previousCoverage: string | null | undefined;
}) {
  if (
    input.expectedRevisionNumber !== undefined &&
    existing.revisionNumber !== input.expectedRevisionNumber
  ) {
    return { state: 'revision_conflict' as const, currentRevisionNumber: existing.revisionNumber };
  }
  if (
    input.temporalCoverage !== undefined &&
    previousCoverage !== undefined &&
    existing.temporalCoverage !== previousCoverage &&
    existing.temporalCoverage !== input.temporalCoverage
  ) {
    return {
      state: 'invalid_update' as const,
      message: 'Time coverage changed during this edit. Reread the page and reconcile the dates.',
    };
  }
}

export class KnowledgePagesService {
  private readonly logger = createLogger({ scope: 'knowledge-pages' });
  private readonly pages: KnowledgePagesRepositoryContract;
  private readonly storage: StorageClient;

  constructor({
    pages,
    storage,
  }: {
    pages: KnowledgePagesRepositoryContract;
    storage: StorageClient;
  }) {
    this.pages = pages;
    this.storage = storage;
  }

  async create(input: {
    ownerId: string;
    actor: KnowledgePageRevisionActor;
    message: string;
    markdown: string;
    temporalCoverage?: string | null;
    allowDuplicate?: boolean;
  }): Promise<KnowledgePageMutationResult> {
    const parsed = this.parse(input.markdown);
    if ('message' in parsed) {
      return parsed;
    }
    const parsedTemporalCoverage = this.parseTemporalCoverageInput(input.temporalCoverage ?? null);
    if (parsedTemporalCoverage && 'state' in parsedTemporalCoverage) {
      return parsedTemporalCoverage;
    }
    const derivedReadableId = readableIdFrom(parsed.title);
    const readableId = input.allowDuplicate
      ? readableIdWithSuffix({
          readableId: derivedReadableId,
          suffix: Bun.randomUUIDv7().slice(-READABLE_ID_SUFFIX_LENGTH),
        })
      : derivedReadableId;
    const pageId = Bun.randomUUIDv7();
    const yjsState = createPageDocument(input.markdown);
    const revision = await this.writeRevisionFile({
      ownerId: input.ownerId,
      pageId,
      markdown: input.markdown,
    });

    let result: Awaited<ReturnType<KnowledgePagesRepositoryContract['create']>>;
    try {
      result = await this.pages.create({
        pageId,
        ...revision,
        yjsState,
        ownerId: input.ownerId,
        readableId,
        title: parsed.title,
        excerpt: parsed.excerpt,
        searchableText: parsed.searchableText,
        temporalCoverage: parsedTemporalCoverage,
        links: parsed.links,
        actor: input.actor,
        message: input.message,
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      await this.storage.delete(revision.storageKey);
      throw error;
    }
    if (result.state !== 'created') {
      await this.storage.delete(revision.storageKey);
      return result.state === 'readable_id_conflict' ? { state: 'title_conflict' } : result;
    }
    const page = await this.detail({ ownerId: input.ownerId, readableId });
    if (!page) {
      throw new Error('Created knowledge page could not be read');
    }
    return { state: 'saved', page };
  }

  list(input: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    interval?: KnowledgePageIntervalFilter;
    temporalBounds?: TemporalBounds;
    entityReadableId?: string;
    order?: 'timeline';
  }) {
    return this.pages.list(input);
  }

  async detail({
    ownerId,
    readableId,
    includeArchived,
  }: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<KnowledgePage | null> {
    const detail = await this.pages.detail({ ownerId, readableId, includeArchived });
    if (!detail) {
      return null;
    }
    const { page, ...links } = detail;
    return {
      ...this.summary(page),
      collections: page.collections,
      markdown: await this.readMarkdown(page),
      ...links,
    };
  }

  async preview({
    ownerId,
    readableId,
    includeArchived,
  }: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<KnowledgePagePreview | null> {
    const preview = await this.pages.preview({ ownerId, readableId, includeArchived });
    if (!preview) {
      return null;
    }
    const { page, mentions, recordReferences, collectionDefinitions } = preview;
    return {
      ...this.summary(page),
      collections: page.collections,
      markdown: await this.readMarkdown(page),
      collectionDefinitions,
      mentions,
      recordReferences,
    };
  }

  async revision(input: { ownerId: string; readableId: string; revisionNumber: number }) {
    const [revision] = await this.pages.revisionsByNumber({
      ownerId: input.ownerId,
      readableId: input.readableId,
      revisionNumbers: [input.revisionNumber],
    });
    if (!revision) {
      return null;
    }
    return {
      revisionNumber: revision.revisionNumber,
      temporalCoverage: revision.temporalCoverage,
      markdown: await this.readMarkdown(revision),
    };
  }

  async diff(input: {
    ownerId: string;
    readableId: string;
    from: number;
    to: number;
  }): Promise<
    { state: 'compared'; diff: KnowledgePageDiff } | { state: 'not_found' } | { state: 'too_large' }
  > {
    const revisions = await this.pages.revisionsByNumber({
      ownerId: input.ownerId,
      readableId: input.readableId,
      revisionNumbers: [input.from, input.to],
    });
    const before = revisions.find((revision) => revision.revisionNumber === input.from);
    const after = revisions.find((revision) => revision.revisionNumber === input.to);
    if ((!before && input.from !== 0) || !after) {
      return { state: 'not_found' };
    }
    const markdown = await Promise.all(revisions.map((revision) => this.readMarkdown(revision)));
    const content = diffPageMarkdown({
      before: before ? markdown[revisions.indexOf(before)]! : '',
      after: markdown[revisions.indexOf(after)]!,
    });
    if (!content) {
      return { state: 'too_large' };
    }
    const previousCoverage = before?.temporalCoverage ?? null;
    return {
      state: 'compared',
      diff: {
        from: input.from,
        to: input.to,
        ...content,
        temporalCoverage:
          previousCoverage === after.temporalCoverage
            ? null
            : { from: previousCoverage, to: after.temporalCoverage },
      },
    };
  }

  async update(input: {
    ownerId: string;
    actor: KnowledgePageRevisionActor;
    message: string;
    readableId: string;
    collections?: CollectionsPatch;
    expectedRevisionNumber?: number;
    markdown?: string;
    edits?: PageTextEdits;
    temporalCoverage?: string | null;
  }): Promise<KnowledgePageMutationResult> {
    if (input.markdown !== undefined && input.edits !== undefined) {
      return { state: 'invalid_update', message: 'Provide either markdown or edits.' };
    }
    const content = input.markdown ?? input.edits;
    if (content === undefined) {
      if (!input.collections || input.temporalCoverage !== undefined) {
        return {
          state: 'invalid_update',
          message:
            'Provide collections, markdown, or edits. Time coverage edits require markdown or edits.',
        };
      }
      const result = await this.pages.updateCollections({
        ...input,
        collections: input.collections,
        updatedAt: new Date().toISOString(),
      });
      if (result.state !== 'saved') {
        return result;
      }
      const page = await this.detail({ ownerId: input.ownerId, readableId: input.readableId });
      return page ? { state: 'saved', page } : { state: 'not_found' };
    }
    if (typeof content === 'string' && input.expectedRevisionNumber === undefined) {
      return {
        state: 'invalid_update',
        message: 'A full Markdown save requires expectedRevisionNumber.',
      };
    }
    return this.updateContent({ ...input, content });
  }

  private async updateContent(
    input: Parameters<KnowledgePagesService['update']>[0] & { content: string | PageTextEdits },
  ): Promise<KnowledgePageMutationResult> {
    let pendingState: Uint8Array | undefined;
    let previousCoverage: string | null | undefined;
    for (let attempt = 1; ; attempt++) {
      const existing = await this.pages.findForEdit({
        ownerId: input.ownerId,
        readableId: input.readableId,
      });
      if (!existing) {
        return { state: 'not_found' };
      }
      const conflict = checkEditConflict({ existing, input, previousCoverage });
      if (conflict) {
        return conflict;
      }
      const markdown = await this.readMarkdown(existing);
      const yjsState =
        existing.yjsState ??
        (await this.pages.initializePageDocument({
          ownerId: input.ownerId,
          pageId: existing.id,
          currentRevisionId: existing.currentRevisionId,
          yjsState: createPageDocument(markdown),
        }));
      if (!yjsState) {
        return {
          state: 'invalid_update',
          message: 'The page changed during this edit. Reread the page and reconcile your changes.',
        };
      }
      const document = editPageDocument({
        markdown,
        yjsState,
        content: input.content,
        pendingState,
      });
      if ('message' in document) {
        return { state: 'invalid_update', message: document.message };
      }
      const result = await this.saveDocument({ input, existing, document });
      if (
        result.state !== 'revision_conflict' ||
        input.expectedRevisionNumber !== undefined ||
        attempt >= MAX_EDIT_ATTEMPTS
      ) {
        return result;
      }
      pendingState = document.yjsState;
      previousCoverage = existing.temporalCoverage;
    }
  }

  private async saveDocument({
    input,
    existing,
    document,
  }: {
    input: Parameters<KnowledgePagesService['update']>[0];
    existing: PageEditSource;
    document: { markdown: string; yjsState: Uint8Array };
  }): Promise<KnowledgePageMutationResult> {
    const { markdown, yjsState } = document;
    const parsed = this.parse(markdown);
    if ('message' in parsed) {
      return parsed;
    }
    const parsedTemporalCoverage = this.parseTemporalCoverageInput(
      input.temporalCoverage === undefined ? existing.temporalCoverage : input.temporalCoverage,
    );
    if (parsedTemporalCoverage && 'state' in parsedTemporalCoverage) {
      return parsedTemporalCoverage;
    }
    const revision = await this.writeRevisionFile({
      ownerId: input.ownerId,
      pageId: existing.id,
      markdown,
    });

    let result: Awaited<ReturnType<KnowledgePagesRepositoryContract['update']>>;
    try {
      result = await this.pages.update({
        ...revision,
        yjsState,
        ownerId: input.ownerId,
        readableId: input.readableId,
        collections: input.collections,
        expectedRevisionNumber: existing.revisionNumber,
        title: parsed.title,
        excerpt: parsed.excerpt,
        searchableText: parsed.searchableText,
        temporalCoverage: parsedTemporalCoverage,
        links: parsed.links,
        actor: input.actor,
        message: input.message,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      await this.storage.delete(revision.storageKey);
      throw error;
    }
    if (result.state !== 'updated') {
      await this.storage.delete(revision.storageKey);
      if (result.state !== 'unchanged') {
        return result;
      }
    }
    await this.drainRevisionDeletionQueue({ ownerId: input.ownerId, pageId: result.page.id });
    const page = await this.detail({ ownerId: input.ownerId, readableId: input.readableId });
    if (!page) {
      throw new Error('Updated knowledge page could not be read');
    }
    return { state: 'saved', page };
  }

  private async drainRevisionDeletionQueue(input: {
    ownerId: string;
    pageId: string;
  }): Promise<void> {
    const batchSize = 100;
    let afterStorageKey = '';
    try {
      while (true) {
        const keys = await this.pages.pendingRevisionDeletions({
          ...input,
          afterStorageKey,
          limit: batchSize,
        });
        if (keys.length === 0) {
          return;
        }
        for (const storageKey of keys) {
          try {
            if (await this.storage.exists(storageKey)) {
              await this.storage.delete(storageKey);
            }
            await this.pages.completeRevisionDeletion({ ...input, storageKey });
          } catch {
            this.logger.warn(
              'Could not remove an obsolete page revision; cleanup will retry on the next save.',
            );
          }
          afterStorageKey = storageKey;
        }
      }
    } catch {
      this.logger.warn(
        'Could not read pending page revision deletions; cleanup will retry on the next save.',
      );
    }
  }

  unarchive(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
  }): ReturnType<KnowledgePagesRepositoryContract['unarchive']> {
    return this.pages.unarchive({
      ...input,
      unarchivedAt: new Date().toISOString(),
    });
  }

  archive(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
  }): ReturnType<KnowledgePagesRepositoryContract['archive']> {
    return this.pages.archive({
      change: input.change,
      ownerId: input.ownerId,
      readableId: input.readableId,
      archivedAt: new Date().toISOString(),
    });
  }

  private parse(
    markdown: string,
  ):
    | ReturnType<typeof parseKnowledgePageWriteMarkdown>
    | { state: 'invalid_markdown'; message: string } {
    try {
      return parseKnowledgePageWriteMarkdown(markdown);
    } catch (error) {
      if (error instanceof InvalidKnowledgePageMarkdownError) {
        return { state: 'invalid_markdown', message: error.message };
      }
      throw error;
    }
  }

  private async readMarkdown(page: StoredKnowledgePageRevision): Promise<string> {
    const bytes = await readVerifiedBytes({
      storage: this.storage,
      storageKey: page.storageKey,
      contentHash: page.contentHash,
      sizeBytes: page.sizeBytes,
      label: `Knowledge page revision ${page.revisionNumber}`,
    });
    // Preserve a leading BOM so the snapshot and Y.Text have identical characters.
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  }

  private async writeRevisionFile({
    ownerId,
    pageId,
    markdown,
  }: {
    ownerId: string;
    pageId: string;
    markdown: string;
  }) {
    const revisionId = Bun.randomUUIDv7();
    const storageKey = `${ownerId}/pages/${pageId}/revisions/${revisionId}.md`;
    const bytes = new TextEncoder().encode(markdown);
    const file = {
      storageKey,
      sizeBytes: bytes.byteLength,
      contentHash: Bun.SHA256.hash(bytes, 'hex'),
    };
    try {
      const written = await this.storage.write(
        storageKey,
        new Blob([bytes], { type: 'text/markdown;charset=utf-8' }),
      );
      if (written !== file.sizeBytes) {
        throw new Error('Knowledge page file was not fully written');
      }
      await readVerifiedBytes({
        storage: this.storage,
        ...file,
        label: `New knowledge page revision ${revisionId}`,
      });
      return { revisionId, ...file };
    } catch (error) {
      try {
        if (await this.storage.exists(storageKey)) {
          await this.storage.delete(storageKey);
        }
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Page revision write and cleanup failed');
      }
      throw error;
    }
  }

  private summary(page: StoredKnowledgePage): KnowledgePageSummary {
    return {
      archivedAt: page.archivedAt,
      publicId: page.publicId,
      publishedAt: page.publishedAt,
      publishedRevisionNumber: page.publishedRevisionNumber,
      id: page.id,
      readableId: page.readableId,
      title: page.title,
      excerpt: page.excerpt,
      temporalCoverage: page.temporalCoverage,
      revisionNumber: page.revisionNumber,
      createdAt: page.createdAt,
      updatedAt: page.updatedAt,
    };
  }

  private parseTemporalCoverageInput(
    value: string | null,
  ): ParsedTemporalCoverage | null | { state: 'invalid_temporal_coverage'; message: string } {
    if (value === null) {
      return null;
    }
    try {
      return parseTemporalCoverageExpression(value);
    } catch (error) {
      if (error instanceof InvalidTemporalCoverageError) {
        return { state: 'invalid_temporal_coverage', message: error.message };
      }
      throw error;
    }
  }
}

export type KnowledgePagesServiceContract = Pick<
  KnowledgePagesService,
  | 'create'
  | 'list'
  | 'detail'
  | 'preview'
  | 'update'
  | 'archive'
  | 'unarchive'
  | 'diff'
  | 'revision'
>;
