"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { AuditEventRecord, AuditVerifyResult } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const EVENT_META: Record<string, { label: string; icon: string }> = {
  UPLOAD_COMPLETED: { label: "Upload Completed", icon: "⬆" },
  EVIDENCE_READY: { label: "Evidence Ready", icon: "✅" },
  VIEWED: { label: "Viewed", icon: "👁" },
  DOWNLOADED: { label: "Downloaded", icon: "⬇" },
  SHARE_CREATED: { label: "Share Created", icon: "🔗" },
  SHARE_ACCESSED: { label: "Share Accessed", icon: "🌐" },
  SHARE_REVOKED: { label: "Share Revoked", icon: "🚫" },
  LEGAL_HOLD_UPDATED: { label: "Legal Hold Updated", icon: "⚖" },
  EVIDENCE_DELETED: { label: "Evidence Deleted", icon: "🗑" },
};

export function AuditTimeline({ evidenceId }: { evidenceId: string }) {
  const [events, setEvents] = useState<AuditEventRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [verify, setVerify] = useState<AuditVerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      try {
        const res = await api.evidence.audit(evidenceId, { limit: 50, cursor });
        setEvents((prev) => (cursor ? [...prev, ...res.events] : res.events));
        setNextCursor(res.nextCursor);
      } catch {
        /* empty timeline is shown */
      } finally {
        setLoading(false);
      }
    },
    [evidenceId],
  );

  useEffect(() => {
    load();
  }, [load]);

  const runVerify = async () => {
    setVerifying(true);
    try {
      setVerify(await api.evidence.verifyAudit(evidenceId));
    } catch {
      setVerify({ valid: false, totalEvents: 0, message: "Verification request failed" });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Card className="mt-8">
      <CardContent className="pt-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="m-0 text-base font-semibold">Audit Timeline</h3>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => load()}>
              Refresh
            </Button>
            <Button size="sm" disabled={verifying} className="bg-yellow-500 hover:bg-yellow-600 text-black" onClick={runVerify}>
              {verifying ? "Verifying..." : "Verify Chain"}
            </Button>
          </div>
        </div>

        {verify && (
          <div
            className={`mb-4 p-3 rounded-md text-sm font-medium ${
              verify.valid
                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                : "bg-red-100 text-red-800 border border-red-200"
            }`}
          >
            <strong>{verify.valid ? "Chain Valid" : "Chain Invalid"}</strong> — {verify.message} ({verify.totalEvents} event
            {verify.totalEvents !== 1 ? "s" : ""})
            {verify.firstBadSeq !== undefined && <> — First bad seq: #{verify.firstBadSeq}</>}
          </div>
        )}

        {loading && events.length === 0 ? (
          <p className="m-0 text-muted-foreground text-sm">Loading audit events...</p>
        ) : events.length === 0 ? (
          <p className="m-0 text-muted-foreground text-sm">
            No audit events yet. Events appear after the worker processes the upload.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {events.map((e) => {
              const meta = EVENT_META[e.eventType] ?? { label: e.eventType, icon: "📋" };
              return (
                <div key={`${e.evidenceId}-${e.seq}`} className="flex gap-3 p-3 bg-muted/50 rounded-md border border-border text-sm">
                  <span className="flex-shrink-0 text-base">{meta.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-foreground">
                      #{e.seq} {meta.label}
                    </div>
                    <div className="text-muted-foreground text-xs mt-0.5">
                      {new Date(e.eventTime).toLocaleString()} · {e.actor}
                    </div>
                    {Object.keys(e.details).length > 0 && (
                      <div className="mt-1 font-mono text-[0.6875rem] text-muted-foreground break-all">
                        {JSON.stringify(e.details)}
                      </div>
                    )}
                  </div>
                  <div
                    className="flex-shrink-0 font-mono text-[0.625rem] text-muted-foreground max-w-[80px] overflow-hidden text-ellipsis"
                    title={e.eventHash}
                  >
                    {e.eventHash.substring(0, 12)}...
                  </div>
                </div>
              );
            })}
            {nextCursor !== null && (
              <Button variant="outline" size="sm" onClick={() => load(nextCursor)} disabled={loading}>
                {loading ? "Loading..." : "Load More"}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
