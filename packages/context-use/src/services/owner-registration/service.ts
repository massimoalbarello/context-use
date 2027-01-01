import { ownerRegistrationStatus } from '#backend/lib/auth/owner-registration.ts';
import type { OwnerRegistrationRepositoryContract } from '#backend/repositories/owner-registration/repository.ts';

export class OwnerRegistrationService {
  constructor(
    private readonly input: {
      registration: OwnerRegistrationRepositoryContract;
      setupCodeRequired: boolean;
    },
  ) {}

  async status() {
    const status = ownerRegistrationStatus(await this.input.registration.state());
    return !status.ownerRegistered && this.input.setupCodeRequired
      ? { ...status, setupCodeRequired: true as const }
      : status;
  }
}

export type OwnerRegistrationServiceContract = Pick<OwnerRegistrationService, 'status'>;
