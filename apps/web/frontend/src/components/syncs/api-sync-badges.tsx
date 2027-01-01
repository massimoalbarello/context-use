import type { ApiSync } from '../../queries/api-keys';
import { Badge } from '../ui/badge';

export function ApiSyncBadges({ sync }: { sync: ApiSync }) {
  return (
    <>
      <Badge variant="secondary">{sync.revokedAt ? 'Revoked' : 'Authorized'}</Badge>
      <Badge variant="outline">
        {sync.syncKind === 'assets-shortcut' ? 'Apple Shortcuts' : 'API'}
      </Badge>
    </>
  );
}
