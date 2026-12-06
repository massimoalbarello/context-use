import type { PublicationsRepositoryContract } from '../../packages/context-use/src/repositories/publications/repository.ts';
import type { PublicationApprovalServiceContract } from '../../packages/context-use/src/services/publications/approval-service.ts';
import { readPublicationStatus } from '../../packages/context-use/src/services/publications/status.ts';

export function createDemoPublications(
  publications: PublicationsRepositoryContract,
): PublicationApprovalServiceContract {
  const deny = () => Promise.reject(new Error('Public demo publication is read-only'));
  return {
    status: (input) => readPublicationStatus({ publications, ...input }),
    begin: deny,
    complete: deny,
  };
}
