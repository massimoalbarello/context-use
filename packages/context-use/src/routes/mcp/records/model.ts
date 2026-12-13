import { z } from 'zod';
import { RecordInputSchema } from '#backend/models/records/model.ts';
import { McpMembershipFields } from '../collections/model.ts';
import { McpReadableIdSchema, RecordAddressSchema } from '../coordinates.ts';
import { McpKnowledgePageSummarySchema } from '../pages/model.ts';
import { McpPublicationSchema } from '../publications/model.ts';
export const McpRecordSchema = z.object({
  address: RecordAddressSchema,
  readableId: McpReadableIdSchema,
  publication: McpPublicationSchema,
  ...RecordInputSchema.shape,
  ...McpMembershipFields,
  backlinks: z.array(McpKnowledgePageSummarySchema),
});
