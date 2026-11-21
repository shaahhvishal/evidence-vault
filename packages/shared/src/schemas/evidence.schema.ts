import { z } from "zod";

export const EvidenceStatusEnum = z.enum([
  "UPLOADING",
  "READY",
  "PROCESSING",
  "QUARANTINED",
  "DELETED",
]);

export const InitiateUploadSchema = z.object({
  filename: z.string().min(1, "Filename is required").max(255),
  contentType: z.string().min(1, "Content type is required").max(255),
  sizeBytes: z.number().int().positive("File size must be positive"),
});

export const EvidenceSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  caseId: z.string().uuid(),
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
  s3Bucket: z.string(),
  s3Key: z.string(),
  s3VersionId: z.string().nullable(),
  sha256: z.string().nullable(),
  status: EvidenceStatusEnum,
  uploadedBy: z.string(),
  uploadedAt: z.coerce.date(),
  readyAt: z.coerce.date().nullable(),
  metadataJson: z.unknown().nullable(),
  retentionUntil: z.coerce.date().nullable().optional(),
  legalHold: z.boolean().optional(),
  deletedAt: z.coerce.date().nullable().optional(),
});

export const InitiateUploadResponseSchema = z.object({
  evidenceId: z.string().uuid(),
  uploadMethod: z.enum(["SINGLE_PUT"]),
  presignedUrl: z.string().url(),
  s3Key: z.string(),
  expiresAt: z.string().datetime(),
});
