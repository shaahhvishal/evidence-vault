"use client";

import { useCallback, useEffect, useState } from "react";
import { CreateShareSchema } from "@evidence-vault/shared";
import { api } from "@/lib/api";
import type { EvidenceItem, ShareItem } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function ShareLinks({ caseId, evidence }: { caseId: string; evidence: EvidenceItem[] }) {
  const [shares, setShares] = useState<ShareItem[]>([]);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hours, setHours] = useState(24);
  const [maxDownloads, setMaxDownloads] = useState(100);
  const [submitting, setSubmitting] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setShares(await api.shares.list(caseId));
    } catch {
      /* list failure leaves the previous rows in place */
    }
  }, [caseId]);

  useEffect(() => {
    load();
  }, [load]);

  const ready = evidence.filter((e) => e.status === "READY");

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const create = async () => {
    const parsed = CreateShareSchema.safeParse({
      expiresInHours: hours,
      maxDownloads,
      evidenceIds: Array.from(selected),
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setSubmitting(true);
    setError(null);
    try {
      setToken((await api.shares.create(caseId, parsed.data)).token);
      setSelected(new Set());
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create share");
    } finally {
      setSubmitting(false);
    }
  };

  const revoke = async (id: string) => {
    try {
      await api.shares.revoke(id);
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Revoke failed");
    }
  };

  const url = token ? `${window.location.origin}/share?token=${token}` : null;

  return (
    <div className="mt-8">
      <div className="flex items-center justify-between mb-4">
        <h3 className="m-0 text-lg font-semibold">Share Links</h3>
        <Button
          variant="secondary"
          size="sm"
          className="bg-yellow-500 hover:bg-yellow-600 text-black"
          onClick={() => {
            setCreating(!creating);
            setToken(null);
            setError(null);
          }}
        >
          {creating ? "Cancel" : "Create Share Link"}
        </Button>
      </div>

      {creating && (
        <Card className="mb-4">
          <CardContent className="pt-6">
            {url ? (
              <div>
                <p className="font-semibold text-emerald-600 mb-2">
                  Share link created! Copy the URL below. It will not be shown again.
                </p>
                <div className="flex gap-2 items-center">
                  <Input readOnly value={url} className="flex-1 font-mono text-xs" onClick={(e) => e.currentTarget.select()} />
                  <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(url)}>
                    Copy
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <p className="mb-2 text-sm text-muted-foreground">Select evidence to share:</p>
                {ready.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No evidence in READY status to share.</p>
                ) : (
                  <div className="flex flex-col gap-2 mb-4">
                    {ready.map((e) => (
                      <div key={e.id} className="flex items-center gap-2">
                        <Checkbox id={`ev-${e.id}`} checked={selected.has(e.id)} onCheckedChange={() => toggle(e.id)} />
                        <Label htmlFor={`ev-${e.id}`} className="text-sm cursor-pointer">
                          {e.filename}
                        </Label>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-4 mb-4 flex-wrap items-end">
                  <div className="space-y-1">
                    <Label className="text-xs">Expires in (hours)</Label>
                    <Input type="number" value={hours} onChange={(e) => setHours(Number(e.target.value))} min={1} max={720} className="w-20" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max downloads</Label>
                    <Input type="number" value={maxDownloads} onChange={(e) => setMaxDownloads(Number(e.target.value))} min={1} max={10000} className="w-20" />
                  </div>
                </div>
                {error && <p className="text-destructive text-sm mb-2">{error}</p>}
                <Button onClick={create} disabled={submitting || selected.size === 0}>
                  {submitting ? "Creating..." : "Create Share"}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {shares.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Created</TableHead>
              <TableHead>Expires</TableHead>
              <TableHead>Downloads</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shares.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="text-sm">{new Date(s.createdAt).toLocaleDateString()}</TableCell>
                <TableCell className="text-sm">{new Date(s.expiresAt).toLocaleString()}</TableCell>
                <TableCell className="text-sm">
                  {s.downloadsUsed} / {s.maxDownloads}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={
                      (s.isActive
                        ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                        : s.revokedAt
                          ? "bg-red-100 text-red-800 border-red-200"
                          : "bg-gray-100 text-gray-600 border-gray-200") + " rounded-full text-xs"
                    }
                  >
                    {s.revokedAt ? "Revoked" : s.isActive ? "Active" : "Expired"}
                  </Badge>
                </TableCell>
                <TableCell>
                  {s.isActive && (
                    <Button variant="destructive" size="sm" className="text-xs h-7" onClick={() => revoke(s.id)}>
                      Revoke
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {shares.length === 0 && <p className="text-muted-foreground text-sm">No share links created yet.</p>}
    </div>
  );
}
