// Reconstructed: the original type-only module was erased at build time and not in the source maps.
import type { z } from "zod";
import type { AuditEventRecordSchema, AuditVerifyResultSchema } from "../schemas/audit.schema";
import type { CreateCaseSchema, UpdateCaseSchema } from "../schemas/case.schema";
import type { InitiateUploadSchema } from "../schemas/evidence.schema";
import type { AuditEventJobSchema, JobMessageSchema, PostUploadProcessJobSchema } from "../schemas/job.schema";
import type { CreateShareSchema, LegalHoldSchema } from "../schemas/share.schema";

export interface TenantContext {
  tenantId: string;
  userId: string;
  roles: string[];
}

export interface PaginatedResponse<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export type AuditEventRecord = z.infer<typeof AuditEventRecordSchema>;
export type AuditVerifyResult = z.infer<typeof AuditVerifyResultSchema>;
export type CreateCaseInput = z.infer<typeof CreateCaseSchema>;
export type UpdateCaseInput = z.infer<typeof UpdateCaseSchema>;
export type InitiateUploadInput = z.infer<typeof InitiateUploadSchema>;
export type LegalHoldInput = z.infer<typeof LegalHoldSchema>;
export type CreateShareInput = z.infer<typeof CreateShareSchema>;
export type JobMessage = z.infer<typeof JobMessageSchema>;
export type PostUploadProcessJob = z.infer<typeof PostUploadProcessJobSchema>;
export type AuditEventJob = z.infer<typeof AuditEventJobSchema>;
