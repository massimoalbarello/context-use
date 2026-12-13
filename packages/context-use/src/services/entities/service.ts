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

type PersonPortraitAvailable = (input: { ownerId: string; readableId: string }) => Promise<void>;

export class EntitiesService {
  private readonly assets: Pick<AssetsRepositoryContract, 'find'>;
  private readonly entities: EntityRepositoryContract;
  private readonly onPersonPortraitAvailable: PersonPortraitAvailable;

  constructor({
    assets,
    entities,
    onPersonPortraitAvailable,
  }: {
    assets: Pick<AssetsRepositoryContract, 'find'>;
    entities: EntityRepositoryContract;
    onPersonPortraitAvailable: PersonPortraitAvailable;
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
    const previous = input.entityType === 'person' ? await this.entities.find(input) : null;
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
      await this.onPersonPortraitAvailable({
        ownerId: input.ownerId,
        readableId: input.readableId,
      });
    }
    return entity;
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
      await this.onPersonPortraitAvailable({
        ownerId: input.ownerId,
        readableId: input.readableId,
      });
    }
    return result;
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
      await this.onPersonPortraitAvailable(input);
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
  'create' | 'list' | 'preview' | 'update' | 'setImage' | 'removeImage' | 'archive' | 'unarchive'
>;
