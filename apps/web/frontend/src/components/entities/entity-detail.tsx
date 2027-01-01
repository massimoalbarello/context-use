import { ENTITY_TYPE_LABELS, publicResourcePath } from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { type UseQueryResult, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { desktop } from '../../lib/desktop';
import { useArchiveEntity } from '../../lib/hooks/use-archive-entity';
import { useEntity } from '../../lib/hooks/use-entity';
import { usePublicationApproval } from '../../lib/hooks/use-publication-approval';
import { useUpdateEntity } from '../../lib/hooks/use-update-entity';
import type { EntityDetail as Entity } from '../../queries/entities';
import { entityPagesQueryOptions } from '../../queries/pages';
import { publicationStatusQueryOptions } from '../../queries/publications';
import { ResourceCollections } from '../collections/resource-collections';
import { EntityIdentityEditor } from '../entities/entity-identity-editor';
import { EntityImageEditor } from '../entities/entity-image-editor';
import { EntityAvatar } from '../entities/entity-link';
import { EntityPageSections } from '../entities/entity-page-sections';
import { PersonImages } from '../faces/person-faces';
import { ArchivedResourceDetail } from '../knowledge/archived-resource-detail';
import { DetailHeader, DetailShell } from '../knowledge/detail-shell';
import { ResourceArchiveAction } from '../knowledge/resource-archive-action';
import { ResourceDetailActions } from '../knowledge/resource-detail-actions';
import { ResourceDetailHeading } from '../knowledge/resource-detail-heading';
import { ResourceName } from '../knowledge/resource-name';
import { WorkspaceResourceError } from '../knowledge/workspace-resource-error';
import { KnowledgePageLink } from '../pages/knowledge-page-link';
import { ViewPublicLink } from '../publications/publication-appearance';
import { PublicationReviewDialog } from '../publications/publication-review-dialog';
import { PublicationStatus } from '../publications/publication-status';
import { Badge } from '../ui/badge';
import { EntityProfile } from './entity-profile';
export function EntityDetail({ id, onArchived }: { id: string; onArchived: () => void }) {
  const { data: entity, error, refetch } = useEntity(id);

  if (error) {
    return (
      <WorkspaceResourceError
        resource="entity"
        error={error}
        retry={() => {
          void refetch();
        }}
      />
    );
  }
  if (!entity) {
    return (
      <p className="p-8 text-muted-foreground text-sm" role="status">
        Loading entity…
      </p>
    );
  }
  if (entity.archivedAt) {
    return (
      <ArchivedResourceDetail
        resourceType="entity"
        readableId={entity.readableId}
        archivedAt={entity.archivedAt}
        onUnarchived={onArchived}
      >
        <div className="flex items-start gap-5">
          <EntityAvatar entity={entity} className="size-24 text-3xl" />
          <div>
            <ResourceName>{entity.name}</ResourceName>
            <p className="mt-3 text-muted-foreground">{entity.description}</p>
          </div>
        </div>
        <ResourceCollections resource={entity} />
      </ArchivedResourceDetail>
    );
  }
  return <EntityDetailContent key={entity.readableId} entity={entity} onArchived={onArchived} />;
}

function EntityDetailContent({ entity, onArchived }: { entity: Entity; onArchived: () => void }) {
  const archiveEntity = useArchiveEntity();
  const publication = useQuery(
    publicationStatusQueryOptions({ resourceType: 'entity', readableId: entity.readableId }),
  );
  const approval = usePublicationApproval();
  const [editing, setEditing] = useState(false);
  const [archiveConflict, setArchiveConflict] = useState<'publication' | 'mentions' | null>(null);
  const mentions = useInfiniteQuery(
    entityPagesQueryOptions({ entityReadableId: entity.readableId, order: 'timeline' }),
  );
  const hasInboundUsages = (mentions.data?.pages[0]?.total ?? 0) > 0;
  const isPublic = !publication.isError && publication.data?.publishedAt != null;

  return (
    <DetailShell>
      {editing ? (
        <EntityEditing entity={entity} publication={publication} onDone={() => setEditing(false)} />
      ) : (
        <DetailHeader>
          <ResourceDetailHeading
            context={<PublicationStatus query={publication} />}
            actions={
              <ResourceDetailActions
                mode="view"
                resource="entity"
                onEdit={() => {
                  setArchiveConflict(null);
                  setEditing(true);
                }}
                publicationActions={
                  publication.isSuccess && (
                    <EntityPublicationActions
                      publicId={isPublic ? publication.data.publicId : null}
                      isPublic={isPublic}
                      unavailable={!!approval.request}
                      onReview={() => {
                        setArchiveConflict(null);
                        approval.review({
                          resourceType: 'entity',
                          readableId: entity.readableId,
                          action: isPublic ? 'unpublish' : 'publish',
                        });
                      }}
                    />
                  )
                }
              >
                {!entity.isSelf && (
                  <ResourceArchiveAction
                    blocked={isPublic || hasInboundUsages}
                    pending={archiveEntity.isPending}
                    resource="entity"
                    onBlocked={() => {
                      setArchiveConflict(isPublic ? 'publication' : 'mentions');
                    }}
                    onConfirm={() => {
                      archiveEntity.mutate(
                        { readableId: entity.readableId },
                        {
                          onSuccess: (result) => {
                            if (result.state === 'archived') {
                              onArchived();
                            } else {
                              setArchiveConflict('mentions');
                            }
                          },
                        },
                      );
                    }}
                  />
                )}
              </ResourceDetailActions>
            }
          >
            {entity.entityType ? ENTITY_TYPE_LABELS[entity.entityType] : 'Entity'}{' '}
            {entity.isSelf && <Badge variant="secondary">You</Badge>}
          </ResourceDetailHeading>
          <EntityProfile
            entity={entity}
            portrait={<EntityAvatar entity={entity} className="size-24 text-3xl" />}
          />
        </DetailHeader>
      )}

      {archiveEntity.error && (
        <p className="text-destructive text-sm" role="alert">
          {archiveEntity.error.message}
        </p>
      )}

      {!entity.isSelf && archiveConflict && <EntityArchiveConflict reason={archiveConflict} />}

      <EntityPublicationReview approval={approval} />

      <ResourceCollections resource={entity} />

      <div
        className={cn('grid items-start gap-8', entity.entityType === 'person' && 'md:grid-cols-2')}
      >
        <EntityPageSections
          query={mentions}
          renderPage={(page) => <KnowledgePageLink page={page} presentation="card" />}
        />
        {!desktop && entity.entityType === 'person' && (
          <PersonImages readableId={entity.readableId} />
        )}
      </div>
    </DetailShell>
  );
}

function EntityArchiveConflict({ reason }: { reason: 'publication' | 'mentions' }) {
  return (
    <p className="text-destructive text-sm" role="alert">
      {reason === 'publication' ? (
        'Unpublish this entity before archiving it.'
      ) : (
        <>
          This entity can’t be archived until every mention is removed or replaced.{' '}
          <a className="font-medium underline" href="#mentioned-by">
            Review mentions
          </a>
          .
        </>
      )}
    </p>
  );
}

function EntityPublicationReview({
  approval,
}: {
  approval: ReturnType<typeof usePublicationApproval>;
}) {
  return (
    <PublicationReviewDialog approval={approval}>
      <p className="text-sm">
        {approval.request?.action === 'unpublish'
          ? 'The public entity and its page index will stop being available. Unpublishing this entity does not unpublish its image assets. Unpublish those assets separately when needed.'
          : 'Anyone with the public link can view this entity and its public page index.'}
      </p>
    </PublicationReviewDialog>
  );
}

function EntityPublicationActions({
  publicId,
  isPublic,
  unavailable,
  onReview,
}: {
  publicId: string | null;
  isPublic: boolean;
  unavailable: boolean;
  onReview: () => void;
}) {
  return (
    <>
      {publicId && (
        <ViewPublicLink size="lg" href={publicResourcePath({ kind: 'entity', publicId })} />
      )}
      <Button variant="outline" size="lg" disabled={unavailable} onClick={onReview}>
        {isPublic ? 'Unpublish' : 'Publish'}
      </Button>
    </>
  );
}

function EntityEditing({
  entity,
  publication,
  onDone,
}: {
  entity: Entity;
  publication: UseQueryResult<{ publishedAt: string | null }>;
  onDone: () => void;
}) {
  const updateEntity = useUpdateEntity();
  const [imageEditing, setImageEditing] = useState(false);
  const isPublic = !publication.isError && publication.data?.publishedAt != null;
  return (
    <div className="grid gap-5">
      <EntityIdentityEditor
        context={<PublicationStatus query={publication} showPublic />}
        name={entity.name}
        description={entity.description}
        entityType={entity.entityType}
        isSelf={entity.isSelf}
        image={entity.image}
        imageEditorOpen={imageEditing}
        pending={updateEntity.isPending}
        error={updateEntity.error}
        onEditImage={() => setImageEditing((visible) => !visible)}
        onCancel={() => {
          updateEntity.reset();
          setImageEditing(false);
          onDone();
        }}
        onSubmit={(identity) =>
          updateEntity.mutate(
            { readableId: entity.readableId, body: identity },
            {
              onSuccess: () => {
                setImageEditing(false);
                onDone();
              },
            },
          )
        }
      >
        {isPublic && (
          <p className="text-muted-foreground text-sm">
            This entity is public. Saved changes to its name, description, and type appear publicly.
          </p>
        )}
      </EntityIdentityEditor>
      {imageEditing &&
        (desktop || publication.isSuccess ? (
          <EntityImageEditor
            key={isPublic ? 'public' : 'private'}
            entity={entity}
            isPublic={isPublic}
            onDone={() => setImageEditing(false)}
          />
        ) : (
          <p id="entity-image-editor" className="text-muted-foreground text-sm">
            Resolve publication status before choosing an image.
          </p>
        ))}
    </div>
  );
}
