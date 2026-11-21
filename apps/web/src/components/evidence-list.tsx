"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { EvidenceItem } from "@/lib/types";
import { formatBytes } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/status-badge";

export function EvidenceList({ caseId, refreshKey }: { caseId: string; refreshKey: number }) {
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (cursor?: string) => {
      try {
        setLoading(true);
        const res = await api.evidence.list(caseId, { limit: 20, cursor });
        setItems((prev) => (cursor ? [...prev, ...res.data] : res.data));
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load evidence");
      } finally {
        setLoading(false);
      }
    },
    [caseId],
  );

  useEffect(() => {
    setItems([]);
    load();
  }, [load, refreshKey]);

  if (error) return <p className="text-destructive">Error: {error}</p>;

  return (
    <div>
      <h3 className="mb-3">Evidence</h3>
      {items.length === 0 && !loading && <p className="text-muted-foreground">No evidence uploaded yet.</p>}
      {items.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Filename</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Uploaded</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((e) => (
              <TableRow key={e.id}>
                <TableCell>
                  <Link href={`/evidence/detail?id=${e.id}`} className="text-accent hover:underline">
                    {e.filename}
                  </Link>
                </TableCell>
                <TableCell>
                  <StatusBadge status={e.status} />
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatBytes(e.sizeBytes)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{new Date(e.uploadedAt).toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {loading && <p className="text-muted-foreground">Loading...</p>}
      {hasMore && !loading && (
        <Button variant="outline" className="mt-2" onClick={() => nextCursor && load(nextCursor)}>
          Load More
        </Button>
      )}
    </div>
  );
}
