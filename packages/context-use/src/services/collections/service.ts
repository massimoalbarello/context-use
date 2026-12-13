import type { Property } from '#backend/models/collections/model.ts';
import type { ChangeContext } from '#backend/models/history/model.ts';
import { readableIdFrom } from '#backend/models/readable-ids/model.ts';
import type {
  CollectionsRepositoryContract,
  MemberUpdate,
  UpdateCollection,
} from '#backend/repositories/collections/repository.ts';

type Change = { ownerId: string; change: ChangeContext };
export class CollectionsService {
  constructor(private readonly collections: CollectionsRepositoryContract) {}
  create(input: Change & { title: string; description: string; properties?: Property[] }) {
    return this.collections.create({
      ...input,
      properties: input.properties ?? [],
      id: Bun.randomUUIDv7(),
      readableId: readableIdFrom(input.title),
      now: new Date().toISOString(),
    });
  }
  update(input: Change & UpdateCollection & { readableId: string }) {
    return this.collections.update({ ...input, now: new Date().toISOString() });
  }
  updateMember(input: MemberUpdate) {
    return this.collections.updateMember({ ...input, now: new Date().toISOString() });
  }
  find(input: Parameters<CollectionsRepositoryContract['find']>[0]) {
    return this.collections.find(input);
  }
  list(input: Parameters<CollectionsRepositoryContract['list']>[0]) {
    return this.collections.list(input);
  }
  query(input: Parameters<CollectionsRepositoryContract['query']>[0]) {
    return this.collections.query(input);
  }
}
export type CollectionsServiceContract = Pick<
  CollectionsService,
  'create' | 'update' | 'find' | 'list' | 'query' | 'updateMember'
>;
