import { ownerRegistrationStatus } from '#backend/lib/auth/owner-registration.ts';
import type { OwnerRegistrationRepositoryContract } from '#backend/repositories/owner-registration/repository.ts';

export class OwnerRegistrationService {
  constructor(
    private readonly input: {
      registration: OwnerRegistrationRepositoryContract;
      setupCodeRequired: boolean;
      workspaceDigest?: string | null;
    },
  ) {}

  async status({ authenticated = false } = {}) {
    const status = ownerRegistrationStatus(await this.input.registration.state());
    if (authenticated && status.ownerRegistered && this.input.workspaceDigest) {
      return { ...status, workspaceDigest: this.input.workspaceDigest };
    }
    return !status.ownerRegistered && this.input.setupCodeRequired
      ? { ...status, setupCodeRequired: true as const }
      : status;
  }
}

export type OwnerRegistrationServiceContract = Pick<OwnerRegistrationService, 'status'>;
