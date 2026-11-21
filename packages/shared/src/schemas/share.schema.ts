import { z } from "zod";

export const CreateShareSchema = z.object({
  expiresInHours: z.number().int().min(1).max(720).default(24),
  maxDownloads: z.number().int().min(1).max(10000).default(100),
  evidenceIds: z
    .array(z.string().uuid())
    .min(1, "At least one evidence ID is required"),
});

export const ShareLinkSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  caseId: z.string().uuid(),
  createdBy: z.string(),
  expiresAt: z.coerce.date(),
  revokedAt: z.coerce.date().nullable(),
  maxDownloads: z.number(),
  downloadsUsed: z.number(),
  scopeJson: z.object({ evidenceIds: z.array(z.string().uuid()) }),
  createdAt: z.coerce.date(),
});

export const LegalHoldSchema = z.object({
  legalHold: z.boolean(),
});
