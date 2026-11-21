import type {
  CreateCaseInput,
  CreateShareInput,
  InitiateUploadInput,
  UpdateCaseInput,
} from "@evidence-vault/shared";
import { AUTH_MODE } from "./config";
import type {
  AuditPage,
  AuditVerifyResult,
  CaseItem,
  EvidenceItem,
  InitiateUploadResult,
  PaginatedResponse,
  PublicShare,
  ShareItem,
} from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

// Stub auth: matches the API's AUTH_MODE=stub headers.
const STUB_HEADERS = { "x-tenant-id": "tenant-001", "x-user-id": "user-001", "x-roles": "admin" };

let tokenProvider: (() => Promise<string | null>) | null = null;
export const setTokenProvider = (fn: () => Promise<string | null>) => {
  tokenProvider = fn;
};

async function authHeaders(): Promise<Record<string, string>> {
  if (AUTH_MODE === "stub") return STUB_HEADERS;
  const token = tokenProvider && (await tokenProvider());
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(body.message ?? `Request failed: ${res.status}`);
  }
  return res.json();
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(await authHeaders()), ...init.headers },
  });
  if (res.status === 401) {
    if (AUTH_MODE !== "stub") window.location.href = "/login";
    throw new Error("Unauthorized");
  }
  return parse<T>(res);
}

// Public share routes carry no auth.
const publicRequest = <T>(path: string, init: RequestInit = {}) =>
  fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  }).then((r) => parse<T>(r));

const qs = (p?: { limit?: number; cursor?: string | null }) => {
  const q = new URLSearchParams();
  if (p?.limit) q.set("limit", String(p.limit));
  if (p?.cursor) q.set("cursor", p.cursor);
  const s = q.toString();
  return s ? `?${s}` : "";
};

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const api = {
  cases: {
    list: (p?: { limit?: number; cursor?: string | null }) =>
      request<PaginatedResponse<CaseItem>>(`/cases${qs(p)}`),
    get: (id: string) => request<CaseItem>(`/cases/${id}`),
    create: (body: CreateCaseInput) => request<CaseItem>("/cases", json("POST", body)),
    update: (id: string, body: UpdateCaseInput) => request<CaseItem>(`/cases/${id}`, json("PATCH", body)),
  },
  evidence: {
    initiate: (caseId: string, body: InitiateUploadInput) =>
      request<InitiateUploadResult>(`/cases/${caseId}/evidence/initiate`, json("POST", body)),
    complete: (id: string) => request<unknown>(`/evidence/${id}/complete`, json("POST")),
    list: (caseId: string, p?: { limit?: number; cursor?: string | null }) =>
      request<PaginatedResponse<EvidenceItem>>(`/cases/${caseId}/evidence${qs(p)}`),
    get: (id: string) => request<EvidenceItem>(`/evidence/${id}`),
    download: (id: string) => request<{ url: string }>(`/evidence/${id}/download`, json("POST")),
    setLegalHold: (id: string, legalHold: boolean) =>
      request<unknown>(`/evidence/${id}/legal-hold`, json("POST", { legalHold })),
    delete: (id: string) => request<unknown>(`/evidence/${id}`, json("DELETE")),
    audit: (id: string, p?: { limit?: number; cursor?: string | null }) =>
      request<AuditPage>(`/evidence/${id}/audit${qs(p)}`),
    verifyAudit: (id: string) => request<AuditVerifyResult>(`/evidence/${id}/audit/verify`),
    preview: (id: string) => request<{ url: string }>(`/evidence/${id}/preview`),
  },
  shares: {
    create: (caseId: string, body: CreateShareInput) =>
      request<{ token: string }>(`/cases/${caseId}/shares`, json("POST", body)),
    list: (caseId: string) => request<ShareItem[]>(`/cases/${caseId}/shares`),
    revoke: (id: string) => request<unknown>(`/shares/${id}/revoke`, json("POST")),
  },
};

export const publicApi = {
  shares: {
    view: (token: string) => publicRequest<PublicShare>(`/public/shares/${token}`),
    download: (token: string, evidenceId: string) =>
      publicRequest<{ url: string }>(`/public/shares/${token}/download/${evidenceId}`, json("POST")),
    preview: (token: string, evidenceId: string) =>
      publicRequest<{ url: string }>(`/public/shares/${token}/preview/${evidenceId}`),
  },
};

/** Browser PUTs the file straight to S3 using the presigned URL. */
export async function uploadToS3(url: string, file: File): Promise<void> {
  const res = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!res.ok) throw new Error(`S3 upload failed: ${res.status} ${res.statusText}`);
}
