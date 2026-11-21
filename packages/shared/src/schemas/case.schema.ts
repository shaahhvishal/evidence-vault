import { z } from "zod";

export const CreateCaseSchema = z.object({
  caseNumber: z.string().min(1, "Case number is required").max(50),
  title: z.string().min(1, "Title is required").max(255),
});

export const UpdateCaseSchema = z.object({
  description: z.string().max(5000).nullable().optional(),
  status: z.enum(["open", "closed"]).optional(),
  closingRemarks: z.string().max(5000).nullable().optional(),
});

export const CaseSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  caseNumber: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  closingRemarks: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  createdBy: z.string(),
});
