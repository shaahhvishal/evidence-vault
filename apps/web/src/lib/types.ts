import type { AuditEventRecord, AuditVerifyResult, PaginatedResponse } from "@evidence-vault/shared";

export type { AuditEventRecord, AuditVerifyResult, PaginatedResponse };

// API responses are JSON, so dates arrive as ISO strings.
export interface CaseItem {
  id: string;
  caseNumber: string;
  title: string;
  description: string | null;
  status: "open" | "closed";
  closingRemarks: string | null;
  createdBy: string;
  createdAt: string;
}

export type EvidenceStatus = "UPLOADING" | "READY" | "PROCESSING" | "QUARANTINED" | "DELETED";

export interface EvidenceItem {
  id: string;
  caseId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  s3Key: string;
  sha256: string | null;
  status: EvidenceStatus;
  uploadedBy: string;
  uploadedAt: string;
  readyAt: string | null;
  legalHold: boolean;
}

export interface ShareItem {
  id: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  downloadsUsed: number;
  maxDownloads: number;
  isActive: boolean;
}

export interface InitiateUploadResult {
  evidenceId: string;
  presignedUrl: string;
}

export interface PublicShare {
  expiresAt: string;
  downloadsRemaining: number;
  evidence: Pick<EvidenceItem, "id" | "filename" | "contentType" | "sizeBytes" | "status">[];
}

export interface AuditPage {
  events: AuditEventRecord[];
  nextCursor: string | null;
}

export interface SessionUser {
  email: string;
  userId: string;
  tenantId: string;
  roles: string[];
}
