"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import type { EvidenceItem } from "@/lib/types";
import { formatBytes } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { AuditTimeline } from "@/components/audit-timeline";
import { Dd, Dt } from "@/components/dl";
import { PreviewCard } from "@/components/preview-card";
import { StatusBadge } from "@/components/status-badge";

function EvidenceDetail({ evidenceId }: { evidenceId: string }) {
  const router = useRouter();
  const [item, setItem] = useState<EvidenceItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [togglingHold, setTogglingHold] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.evidence
      .get(evidenceId)
      .then(setItem)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load evidence"))
      .finally(() => setLoading(false));
  }, [evidenceId]);

  useEffect(load, [load]);

  const download = async () => {
    setDownloading(true);
    try {
      window.open((await api.evidence.download(evidenceId)).url, "_blank");
    } catch (e) {
      alert(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const toggleHold = async () => {
    if (!item) return;
    setTogglingHold(true);
    try {
      await api.evidence.setLegalHold(evidenceId, !item.legalHold);
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to update legal hold");
    } finally {
      setTogglingHold(false);
    }
  };

  const remove = async () => {
    if (!item) return;
    setDeleting(true);
    try {
      await api.evidence.delete(evidenceId);
      router.push(`/cases/detail?id=${item.caseId}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Delete failed");
      setDeleting(false);
    }
  };

  if (loading) return <p className="text-muted-foreground">Loading...</p>;
  if (error) return <p className="text-destructive">Error: {error}</p>;
  if (!item) return <p>Evidence not found.</p>;

  return (
    <div>
      <div className="flex justify-between items-center">
        <Link href={`/cases/detail?id=${item.caseId}`} className="text-accent text-sm hover:underline">
          ← Back to Case
        </Link>
        <div className="flex gap-2">
          {item.status === "PROCESSING" && (
            <Button variant="outline" size="sm" className="bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-200" onClick={load}>
              Refresh Status
            </Button>
          )}
          {item.status === "READY" && (
            <Button size="sm" disabled={downloading} className="bg-emerald-600 hover:bg-emerald-700 text-white border-0" onClick={download}>
              {downloading ? "Preparing..." : "Download"}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={togglingHold}
            className={item.legalHold ? "bg-yellow-100 text-yellow-800 border-yellow-300 hover:bg-yellow-200" : ""}
            onClick={toggleHold}
          >
            {togglingHold ? "..." : item.legalHold ? "Remove Legal Hold" : "Legal Hold"}
          </Button>
          {!item.legalHold && item.status !== "DELETED" && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" size="sm" disabled={deleting}>
                  {deleting ? "Deleting..." : "Delete"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete Evidence</AlertDialogTitle>
                  <AlertDialogDescription>
                    Are you sure you want to delete “{item.filename}”? This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={remove} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      <h2 className="mt-4">{item.filename}</h2>
      <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-2">
        <Dt>Status</Dt>
        <Dd><StatusBadge status={item.status} /></Dd>
        <Dt>Content Type</Dt>
        <Dd>{item.contentType}</Dd>
        <Dt>Size</Dt>
        <Dd>{formatBytes(item.sizeBytes)}</Dd>
        <Dt>S3 Key</Dt>
        <Dd className="font-mono text-xs break-all">{item.s3Key}</Dd>
        {item.sha256 && (
          <>
            <Dt>SHA-256</Dt>
            <Dd className="font-mono text-xs break-all">{item.sha256}</Dd>
          </>
        )}
        <Dt>Uploaded By</Dt>
        <Dd>{item.uploadedBy}</Dd>
        <Dt>Uploaded At</Dt>
        <Dd>{new Date(item.uploadedAt).toLocaleString()}</Dd>
        {item.readyAt && (
          <>
            <Dt>Ready At</Dt>
            <Dd>{new Date(item.readyAt).toLocaleString()}</Dd>
          </>
        )}
        <Dt>Legal Hold</Dt>
        <Dd>
          <Badge
            variant="outline"
            className={
              (item.legalHold
                ? "bg-yellow-100 text-yellow-800 border-yellow-200"
                : "bg-gray-100 text-gray-500 border-gray-200") + " rounded-full text-xs"
            }
          >
            {item.legalHold ? "ACTIVE" : "None"}
          </Badge>
        </Dd>
        <Dt>Evidence ID</Dt>
        <Dd className="font-mono text-xs">{item.id}</Dd>
        <Dt>Case ID</Dt>
        <Dd className="font-mono text-xs">{item.caseId}</Dd>
      </dl>

      <PreviewCard contentType={item.contentType} status={item.status} getPreviewUrl={() => api.evidence.preview(evidenceId)} />
      <AuditTimeline evidenceId={evidenceId} />
    </div>
  );
}

function EvidenceDetailPage() {
  const id = useSearchParams().get("id");
  return id ? <EvidenceDetail evidenceId={id} /> : <p className="text-destructive">Missing evidence ID.</p>;
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading...</p>}>
      <EvidenceDetailPage />
    </Suspense>
  );
}
