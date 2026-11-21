"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import type { CaseItem, EvidenceItem } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/card";
import { CaseDescription } from "@/components/case-description";
import { CloseCase } from "@/components/close-case";
import { Dd, Dt } from "@/components/dl";
import { EvidenceList } from "@/components/evidence-list";
import { ShareLinks } from "@/components/share-links";
import { StatusBadge } from "@/components/status-badge";
import { UploadEvidence } from "@/components/upload-evidence";

function CaseDetail({ caseId }: { caseId: string }) {
  const [item, setItem] = useState<CaseItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    api.evidence.list(caseId, { limit: 100 }).then((r) => setEvidence(r.data)).catch(() => {});
  }, [caseId, refreshKey]);

  useEffect(() => {
    api.cases
      .get(caseId)
      .then(setItem)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load case"))
      .finally(() => setLoading(false));
  }, [caseId]);

  if (loading) return <p className="text-muted-foreground">Loading...</p>;
  if (error) return <p className="text-destructive">Error: {error}</p>;
  if (!item) return <p>Case not found.</p>;

  return (
    <div>
      <Link href="/cases" className="text-accent text-sm hover:underline">
        ← Back to Cases
      </Link>
      <div className="flex items-center justify-between mt-4">
        <h2 className="m-0">{item.title}</h2>
        <CloseCase caseItem={item} onUpdated={setItem} />
      </div>
      <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-2 mb-8 mt-4">
        <Dt>Case Number</Dt>
        <Dd>{item.caseNumber}</Dd>
        <Dt>Status</Dt>
        <Dd>
          <StatusBadge status={item.status} />
        </Dd>
        <Dt>Created By</Dt>
        <Dd>{item.createdBy}</Dd>
        <Dt>Created At</Dt>
        <Dd>{new Date(item.createdAt).toLocaleString()}</Dd>
        <Dt>ID</Dt>
        <Dd className="font-mono text-sm text-muted-foreground">{item.id}</Dd>
      </dl>
      {item.status === "closed" && item.closingRemarks && (
        <Card className="mb-6 border-gray-200 bg-gray-50">
          <CardContent className="pt-6">
            <h3 className="text-base font-semibold mb-2">Closing Remarks</h3>
            <p className="text-sm text-foreground whitespace-pre-wrap m-0">{item.closingRemarks}</p>
          </CardContent>
        </Card>
      )}
      <CaseDescription
        caseId={caseId}
        description={item.description}
        onSaved={(description) => setItem((c) => (c ? { ...c, description } : c))}
      />
      <UploadEvidence caseId={caseId} onComplete={refresh} />
      <EvidenceList caseId={caseId} refreshKey={refreshKey} />
      <ShareLinks caseId={caseId} evidence={evidence} />
    </div>
  );
}

function CaseDetailPage() {
  const id = useSearchParams().get("id");
  return id ? <CaseDetail caseId={id} /> : <p className="text-destructive">Missing case ID.</p>;
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading...</p>}>
      <CaseDetailPage />
    </Suspense>
  );
}
