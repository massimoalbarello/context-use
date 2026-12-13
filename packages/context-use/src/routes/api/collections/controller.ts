import { Elysia, StatusMap } from 'elysia';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { createAuthPlugin } from '#backend/lib/auth/plugin.ts';
import { ErrorResponseSchema } from '#backend/lib/errors.ts';
import type { CollectionsServiceContract } from '#backend/services/collections/service.ts';
import { CreateCollectionSchema, UpdateCollectionSchema } from '../../collections.ts';
import { DEFAULT_LIST_LIMIT } from '../model.ts';
import {
  CollectionList,
  CollectionListQuery,
  CollectionParams,
  CollectionQueryBody,
  CollectionResponse,
  CollectionResults,
} from './model.ts';

export function createCollectionsController({
  auth,
  collectionsService,
}: {
  auth: Auth;
  collectionsService: CollectionsServiceContract;
}) {
  const missing = { error: 'Collection not found' };
  return new Elysia()
    .use(createAuthPlugin({ auth }))
    .guard({ auth: true, response: { [StatusMap.Unauthorized]: ErrorResponseSchema } })
    .get(
      '/collections',
      ({ user, query }) =>
        collectionsService.list({
          ownerId: user.id,
          search: query.search?.trim(),
          memberType: query.memberType,
          limit: query.limit ?? DEFAULT_LIST_LIMIT,
          offset: query.offset ?? 0,
        }),
      {
        detail: { tags: ['Collections'], summary: 'List collections' },
        query: CollectionListQuery,
        response: { [StatusMap.OK]: CollectionList },
      },
    )
    .post(
      '/collections',
      async ({ user, body, status }) => {
        const { changeMessage, ...definition } = body;
        const result = await collectionsService.create({
          ...definition,
          ownerId: user.id,
          change: { clientName: null, message: changeMessage },
        });
        return result.state === 'saved'
          ? status(StatusMap.Created, result.collection)
          : status(StatusMap.Conflict, { error: 'A collection with this key already exists.' });
      },
      {
        detail: { tags: ['Collections'], summary: 'Create a collection' },
        body: CreateCollectionSchema,
        response: {
          [StatusMap.Created]: CollectionResponse,
          [StatusMap.Conflict]: ErrorResponseSchema,
        },
      },
    )
    .get(
      '/collections/:collectionReadableId',
      async ({ user, params, status }) => {
        const collection = await collectionsService.find({
          ownerId: user.id,
          readableId: params.collectionReadableId,
        });
        return collection ?? status(StatusMap['Not Found'], missing);
      },
      {
        detail: { tags: ['Collections'], summary: 'Read a collection schema' },
        params: CollectionParams,
        response: {
          [StatusMap.OK]: CollectionResponse,
          [StatusMap['Not Found']]: ErrorResponseSchema,
        },
      },
    )
    .put(
      '/collections/:collectionReadableId',
      async ({ user, body, params, status }) => {
        const { changeMessage, ...definition } = body;
        const result = await collectionsService.update({
          ...definition,
          ownerId: user.id,
          readableId: params.collectionReadableId,
          change: { clientName: null, message: changeMessage },
        });
        if (result.state === 'not_found') {
          return status(StatusMap['Not Found'], missing);
        }
        if (result.state === 'invalid_property_order') {
          return status(StatusMap.Conflict, {
            error: 'The order must include each current property exactly once.',
          });
        }
        if (result.state === 'property_in_use') {
          return status(StatusMap.Conflict, {
            error: `Property ${result.property} is in use on ${result.affected} resource(s).`,
          });
        }
        return result.collection;
      },
      {
        detail: { tags: ['Collections'], summary: 'Update a collection schema' },
        body: UpdateCollectionSchema,
        params: CollectionParams,
        response: {
          [StatusMap.OK]: CollectionResponse,
          [StatusMap['Not Found']]: ErrorResponseSchema,
          [StatusMap.Conflict]: ErrorResponseSchema,
        },
      },
    )
    .post(
      '/collections/:collectionReadableId/query',
      async ({ user, body, params, status }) => {
        const result = await collectionsService.query({
          ...body,
          ownerId: user.id,
          readableId: params.collectionReadableId,
          limit: body.limit ?? DEFAULT_LIST_LIMIT,
          offset: body.offset ?? 0,
        });
        if (result.state === 'not_found') {
          return status(StatusMap['Not Found'], missing);
        }
        if (result.state === 'invalid_query') {
          return status(StatusMap['Bad Request'], { error: result.message });
        }
        return result.page;
      },
      {
        detail: { tags: ['Collections'], summary: 'Query active collection members' },
        params: CollectionParams,
        body: CollectionQueryBody,
        response: {
          [StatusMap.OK]: CollectionResults,
          [StatusMap['Not Found']]: ErrorResponseSchema,
          [StatusMap['Bad Request']]: ErrorResponseSchema,
        },
      },
    );
}
