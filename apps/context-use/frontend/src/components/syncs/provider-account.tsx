import { Button } from '@repo/ui/button';
import type { SyncProvider } from '../../queries/managed-syncs';
import { ResourceDetailHeading } from '../knowledge/resource-detail-heading';
import { providerAuthorization } from './authorization';

export function ProviderAccount(input: {
  provider: SyncProvider;
  pending: boolean;
  authorization?: 'failed' | 'connected';
  onResume: (key: string) => void;
  onConnect: () => void;
  onReauthorize: () => void;
}) {
  const { provider } = input;
  if (!provider.oauthApp) {
    return null;
  }
  const { guidance, paused, syncing } = accountFeedback(input);
  const configured = provider.oauthApp.configured || provider.oauthApp.automaticRegistration;
  return (
    <section aria-label="Account" className="grid gap-5">
      <ResourceDetailHeading
        actions={
          configured &&
          (provider.account.status === 'disconnected' ? (
            <Button size="lg" disabled={input.pending} onClick={input.onConnect}>
              Connect account
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              {provider.syncs.some((sync) => sync.state === 'disconnected') && (
                <Button size="lg" disabled={input.pending} onClick={input.onConnect}>
                  Start sync
                </Button>
              )}
              <Button
                size="lg"
                variant={guidance ? 'default' : 'outline'}
                disabled={input.pending}
                onClick={input.onReauthorize}
              >
                Reauthorize account
              </Button>
            </div>
          ))
        }
      >
        Account
      </ResourceDetailHeading>
      {guidance && (
        <p role="alert" className="text-destructive text-sm">
          {guidance}
        </p>
      )}
      {provider.account.name && (
        <p>
          {provider.account.status === 'connected' ? 'Authorized as' : 'Account'}{' '}
          <strong>{provider.account.name}</strong>
        </p>
      )}
      {syncing && (
        <p role="status" className="text-sm">
          Syncing…
        </p>
      )}
      {paused && (
        <div className="grid justify-items-start gap-3">
          <p role="status" className="text-sm">
            Syncing is still paused. You can resume where you left off.
          </p>
          {paused.map((sync) => (
            <Button
              key={sync.key}
              disabled={input.pending}
              onClick={() => input.onResume(sync.key)}
            >
              {paused.length === 1 ? 'Resume sync' : `Resume ${sync.name}`}
            </Button>
          ))}
        </div>
      )}
      {!configured && <p className="text-muted-foreground">Set up your OAuth app first.</p>}
    </section>
  );
}

function accountFeedback({
  provider,
  authorization,
}: {
  provider: SyncProvider;
  authorization?: 'failed' | 'connected';
}) {
  if (authorization === 'failed') {
    return {
      guidance:
        provider.account.status === 'disconnected'
          ? 'Authorization did not finish. Select Connect account to try again.'
          : 'Authorization did not finish. Select Reauthorize account and approve the requested permissions.',
    };
  }
  const access = providerAuthorization(provider);
  if (authorization === 'connected' && !access.setup) {
    const paused = provider.syncs.filter((sync) => sync.state === 'paused');
    if (paused.length) {
      return { paused };
    }
    if (provider.syncs.some((sync) => sync.state === 'syncing')) {
      return { syncing: true };
    }
  }
  return { guidance: access.guidance };
}
