import { isEmbeddableAssetMedia } from '#backend/models/assets/presentation.ts';
import type { Entity, EntityType, EntityTypeFilter } from '#backend/models/entities/model.ts';
import type { ChangeContext } from '#backend/models/history/model.ts';
import type { PublicationVisibility } from '#backend/models/publications/model.ts';
import {
  READABLE_ID_SUFFIX_LENGTH,
  readableIdFrom,
  readableIdWithSuffix,
} from '#backend/models/readable-ids/model.ts';
import type { ResourceStatus } from '#backend/models/resource-archiving/model.ts';
import type { AssetsRepositoryContract } from '#backend/repositories/assets/repository.ts';
import type { EntityRepositoryContract } from '#backend/repositories/entities/repository.ts';

const DEFAULT_IMAGE_LIMIT = 30;

type PortraitInput = { ownerId: string; readableId: string };
type PersonPortraitAvailable = (input: PortraitInput) => Promise<void>;

export class EntitiesService {
  private readonly assets: Pick<AssetsRepositoryContract, 'find'>;
  private readonly entities: EntityRepositoryContract;
  private readonly onPersonPortraitAvailable?: PersonPortraitAvailable;

  constructor({
    assets,
    entities,
    onPersonPortraitAvailable,
  }: {
    assets: Pick<AssetsRepositoryContract, 'find'>;
    entities: EntityRepositoryContract;
    onPersonPortraitAvailable?: PersonPortraitAvailable;
  }) {
    this.assets = assets;
    this.entities = entities;
    this.onPersonPortraitAvailable = onPersonPortraitAvailable;
  }

  create(input: {
    change: ChangeContext;
    ownerId: string;
    name: string;
    description: string;
    entityType?: EntityType | null;
    allowDuplicate?: boolean;
  }): Promise<{ state: 'created'; entity: Entity } | { state: 'name_conflict' }> {
    const derivedReadableId = readableIdFrom(input.name);
    const readableId = input.allowDuplicate
      ? readableIdWithSuffix({
          readableId: derivedReadableId,
          suffix: Bun.randomUUIDv7().slice(-READABLE_ID_SUFFIX_LENGTH),
        })
      : derivedReadableId;
    return this.entities
      .create({
        id: Bun.randomUUIDv7(),
        ownerId: input.ownerId,
        change: input.change,
        readableId,
        name: input.name.trim(),
        description: input.description.trim(),
        entityType: input.entityType,
        createdAt: new Date().toISOString(),
      })
      .then((result) =>
        result.state === 'readable_id_conflict' ? { state: 'name_conflict' as const } : result,
      );
  }

  list(input: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    entityType?: EntityTypeFilter;
  }) {
    return this.entities.list(input);
  }

  preview(input: { ownerId: string; readableId: string; includeArchived?: boolean }) {
    return this.entities.detail(input);
  }

  async update(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
    name: string;
    description: string;
    entityType?: EntityType | null;
  }): Promise<Entity | null> {
    const previous =
      this.onPersonPortraitAvailable && input.entityType === 'person'
        ? await this.entities.find(input)
        : null;
    const entity = await this.entities.update({
      ownerId: input.ownerId,
      change: input.change,
      readableId: input.readableId,
      name: input.name.trim(),
      description: input.description.trim(),
      entityType: input.entityType,
      updatedAt: new Date().toISOString(),
    });
    if (
      input.entityType === 'person' &&
      previous?.entityType !== 'person' &&
      entity?.entityType === 'person' &&
      entity.image
    ) {
      await this.preparePortrait(input);
    }
    return entity;
  }

  async images(input: {
    ownerId: string;
    entityReadableId: string;
    offset: number;
    limit?: number;
  }) {
    const entity = await this.entities.find({
      ownerId: input.ownerId,
      readableId: input.entityReadableId,
    });
    if (!entity) {
      return null;
    }
    const limit = input.limit ?? DEFAULT_IMAGE_LIMIT;
    const images = await this.entities.images({ ...input, limit: limit + 1 });
    return {
      items: images.slice(0, limit),
      nextOffset: images.length > limit ? input.offset + limit : null,
    };
  }

  async setImage(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
    assetReadableId: string;
  }) {
    const asset = await this.assets.find({
      ownerId: input.ownerId,
      readableId: input.assetReadableId,
    });
    if (!asset) {
      return { state: 'not_found' } as const;
    }
    if (!isEmbeddableAssetMedia(asset.mediaType)) {
      return { state: 'invalid_asset_type' } as const;
    }
    const result = await this.entities.setImage({
      ownerId: input.ownerId,
      change: input.change,
      readableId: input.readableId,
      assetId: asset.id,
      updatedAt: new Date().toISOString(),
    });
    if (result.state === 'updated' && result.entity.entityType === 'person') {
      await this.preparePortrait(input);
    }
    return result;
  }

  private preparePortrait({ ownerId, readableId }: PortraitInput): Promise<void> {
    return this.onPersonPortraitAvailable?.({ ownerId, readableId }) ?? Promise.resolve();
  }

  removeImage(input: { change: ChangeContext; ownerId: string; readableId: string }) {
    return this.entities.removeImage({ ...input, updatedAt: new Date().toISOString() });
  }

  async unarchive(input: { change: ChangeContext; ownerId: string; readableId: string }) {
    const result = await this.entities.unarchive({
      ...input,
      unarchivedAt: new Date().toISOString(),
    });
    if (result.state === 'unarchived') {
      await this.preparePortrait(input);
    }
    return result;
  }

  archive(input: { change: ChangeContext; ownerId: string; readableId: string }) {
    return this.entities.archive({
      ownerId: input.ownerId,
      change: input.change,
      readableId: input.readableId,
      archivedAt: new Date().toISOString(),
    });
  }
}

export type EntitiesServiceContract = Pick<
  EntitiesService,
  | 'create'
  | 'list'
  | 'preview'
  | 'images'
  | 'update'
  | 'setImage'
  | 'removeImage'
  | 'archive'
  | 'unarchive'
>;
