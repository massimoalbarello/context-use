import type { Database } from 'bun:sqlite';
import type { SQL } from 'bun';
import type { FaceAnalyzer } from '../../packages/context-use/src/lib/face-analysis/analyzer.ts';
import type { Storage } from '../../packages/context-use/src/lib/storage/storage.ts';
import { AssetsRepository } from '../../packages/context-use/src/repositories/assets/repository.ts';
import { EntitiesRepository } from '../../packages/context-use/src/repositories/entities/repository.ts';
import { FacesRepository } from '../../packages/context-use/src/repositories/faces/repository.ts';
import { HealthRepository } from '../../packages/context-use/src/repositories/health/repository.ts';
import { HistoryRepository } from '../../packages/context-use/src/repositories/history/repository.ts';
import { HypermediaRetrievalRepository } from '../../packages/context-use/src/repositories/hypermedia-retrieval/repository.ts';
import { KnowledgePagesRepository } from '../../packages/context-use/src/repositories/knowledge-pages/repository.ts';
import { KnowledgeProfilesRepository } from '../../packages/context-use/src/repositories/knowledge-profiles/repository.ts';
import { PublicationsRepository } from '../../packages/context-use/src/repositories/publications/repository.ts';
import { RecordsRepository } from '../../packages/context-use/src/repositories/records/repository.ts';
import { AssetFacesService } from '../../packages/context-use/src/services/assets/faces.ts';
import { AssetsService } from '../../packages/context-use/src/services/assets/service.ts';
import { EntitiesService } from '../../packages/context-use/src/services/entities/service.ts';
import { HealthService } from '../../packages/context-use/src/services/health/service.ts';
import { HistoryService } from '../../packages/context-use/src/services/history/service.ts';
import { HypermediaRetrievalService } from '../../packages/context-use/src/services/hypermedia-retrieval/service.ts';
import { KnowledgePagesService } from '../../packages/context-use/src/services/knowledge-pages/service.ts';
import { KnowledgeProfilesService } from '../../packages/context-use/src/services/knowledge-profiles/service.ts';
import { RecordsService } from '../../packages/context-use/src/services/records/service.ts';
import { createDemoFaces } from './faces';
import { createDemoPublications } from './publications';

/** Demo composition only. Seeding is sequential; serving uses a read-only connection. */
export function createDemoResources({
  database,
  facesDatabase,
  storage,
  crops,
  analyzer,
}: {
  database: SQL;
  facesDatabase: Database;
  storage: Storage;
  crops: Storage;
  analyzer: FaceAnalyzer;
}) {
  const assets = new AssetsRepository(database);
  const entities = new EntitiesRepository(database);
  const pages = new KnowledgePagesRepository(database);
  const facesService = new AssetFacesService({
    repository: new FacesRepository(facesDatabase),
    assets,
    entities,
    storage,
    crops,
    analyzer,
  });
  const faces = createDemoFaces(facesService);
  return {
    facesService,
    publicationApprovalService: createDemoPublications(new PublicationsRepository(database)),
    assetsService: new AssetsService({
      assets,
      storage,
      faces,
    }),
    entitiesService: new EntitiesService({
      assets,
      onPersonPortraitAvailable: (input) => faces.preparePortrait(input),
      entities,
    }),
    historyService: new HistoryService(new HistoryRepository(database)),
    healthService: new HealthService(new HealthRepository(database)),
    retrievalService: new HypermediaRetrievalService({
      retrieval: new HypermediaRetrievalRepository({ database, storage }),
    }),
    pagesService: new KnowledgePagesService({ pages, storage }),
    profilesService: new KnowledgeProfilesService(new KnowledgeProfilesRepository(database)),
    recordsService: new RecordsService({ records: new RecordsRepository(database), storage }),
  };
}
