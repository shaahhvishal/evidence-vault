import { z } from "zod";

export const AuditEventRecordSchema = z.object({
  evidenceId: z.string().uuid(),
  seq: z.number().int().positive(),
  eventTime: z.string(),
  eventType: z.string(),
  actor: z.string(),
  details: z.record(z.unknown()),
  prevHash: z.string(),
  eventHash: z.string(),
});

export const AuditVerifyResultSchema = z.object({
  valid: z.boolean(),
  firstBadSeq: z.number().optional(),
  message: z.string().optional(),
  totalEvents: z.number(),
});
