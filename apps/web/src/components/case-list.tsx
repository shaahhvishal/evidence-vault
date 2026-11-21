"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { CaseItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CloseCase } from "@/components/close-case";
import { StatusBadge } from "@/components/status-badge";

type SortKey = "caseNumber" | "title" | "date";
type StatusFilter = "all" | "open" | "closed";

export function CaseList({ refreshKey }: { refreshKey: number }) {
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [status, setStatus] = useState<StatusFilter>("all");

  const load = useCallback(async (cursor?: string) => {
    try {
      setLoading(true);
      const res = await api.cases.list({ limit: 20, cursor });
      setCases((prev) => (cursor ? [...prev, ...res.data] : res.data));
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load cases");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const onUpdated = (c: CaseItem) => setCases((prev) => prev.map((x) => (x.id === c.id ? c : x)));

  const q = search.trim().toLowerCase();
  const visible = cases
    .filter((c) => status === "all" || c.status === status)
    .filter((c) => !q || c.caseNumber.toLowerCase().includes(q) || c.title.toLowerCase().includes(q))
    .sort((a, b) => {
      const cmp =
        sortKey === "caseNumber"
          ? a.caseNumber.localeCompare(b.caseNumber)
          : sortKey === "title"
            ? a.title.localeCompare(b.title)
            : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sortDir === "asc" ? cmp : -cmp;
    });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "date" ? "desc" : "asc");
    }
  };
  const label = (key: SortKey, text: string) => (sortKey === key ? `${text} ${sortDir === "asc" ? "↑" : "↓"}` : text);
  const sortable = "cursor-pointer select-none hover:text-foreground";

  if (error) return <p className="text-destructive">Error: {error}</p>;

  return (
    <div>
      {cases.length === 0 && !loading && <p className="text-muted-foreground">No cases yet. Create one above.</p>}
      {cases.length > 0 && (
        <>
          <div className="flex items-center gap-3 mb-4 flex-wrap">
            <Input
              placeholder="Search by case number or title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-sm"
            />
            <div className="flex items-center gap-1 border rounded-md p-0.5">
              {(["all", "open", "closed"] as const).map((s) => (
                <Button
                  key={s}
                  variant={status === s ? "default" : "ghost"}
                  size="sm"
                  className="text-xs h-7 px-3"
                  onClick={() => setStatus(s)}
                >
                  {s === "all" ? "All" : s === "open" ? "Open" : "Closed"}
                </Button>
              ))}
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className={sortable} onClick={() => toggleSort("caseNumber")}>{label("caseNumber", "Case Number")}</TableHead>
                <TableHead className={sortable} onClick={() => toggleSort("title")}>{label("title", "Title")}</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className={sortable} onClick={() => toggleSort("date")}>{label("date", "Created")}</TableHead>
                <TableHead className="w-[80px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link href={`/cases/detail?id=${c.id}`} className="text-accent font-semibold hover:underline">
                      {c.caseNumber}
                    </Link>
                  </TableCell>
                  <TableCell>{c.title}</TableCell>
                  <TableCell>
                    <StatusBadge status={c.status} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{new Date(c.createdAt).toLocaleDateString()}</TableCell>
                  <TableCell>
                    <CloseCase caseItem={c} onUpdated={onUpdated} compact />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {(search || status !== "all") && visible.length === 0 && (
            <p className="text-muted-foreground text-sm mt-2">No cases match your filters.</p>
          )}
        </>
      )}
      {loading && <p className="text-muted-foreground">Loading...</p>}
      {hasMore && !loading && (
        <Button variant="outline" className="mt-4" onClick={() => nextCursor && load(nextCursor)}>
          Load More
        </Button>
      )}
    </div>
  );
}
