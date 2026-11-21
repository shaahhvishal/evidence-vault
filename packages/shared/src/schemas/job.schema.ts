import { z } from "zod";

export const PostUploadProcessJobSchema = z.object({
  type: z.literal("POST_UPLOAD_PROCESS"),
  evidenceId: z.string().uuid(),
  tenantId: z.string(),
  caseId: z.string().uuid(),
  requestedBy: z.string(),
  requestedAt: z.string().datetime(),
});

export const AuditEventJobSchema = z.object({
  type: z.literal("AUDIT_EVENT"),
  evidenceId: z.string().uuid(),
  tenantId: z.string(),
  caseId: z.string().uuid(),
  eventType: z.string(),
  actor: z.string(),
  eventTime: z.string().datetime(),
  details: z.record(z.unknown()),
});

export const JobMessageSchema = z.discriminatedUnion("type", [
  PostUploadProcessJobSchema,
  AuditEventJobSchema,
]);
