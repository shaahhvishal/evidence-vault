"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { CaseItem } from "@/lib/types";
import { cn } from "@/lib/utils";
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

/** Close (with optional remarks) / reopen a case. `compact` is the case-list variant. */
export function CloseCase({
  caseItem,
  onUpdated,
  compact = false,
}: {
  caseItem: Pick<CaseItem, "id" | "caseNumber" | "status">;
  onUpdated: (c: CaseItem) => void;
  compact?: boolean;
}) {
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const update = async (body: Parameters<typeof api.cases.update>[1], failMsg: string, done?: () => void) => {
    setBusy(true);
    try {
      onUpdated(await api.cases.update(caseItem.id, body));
      done?.();
    } catch (e) {
      alert(e instanceof Error ? e.message : failMsg);
    } finally {
      setBusy(false);
    }
  };

  if (caseItem.status === "closed") {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        className={cn(
          compact ? "text-xs" : "bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200",
        )}
        onClick={() => update({ status: "open", closingRemarks: null }, "Failed to reopen case")}
      >
        {busy ? (compact ? "..." : "Reopening...") : compact ? "Reopen" : "Reopen Case"}
      </Button>
    );
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={compact ? "text-xs" : "bg-gray-100 text-gray-700 border-gray-300 hover:bg-gray-200"}
        >
          {compact ? "Close" : "Close Case"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{compact ? `Close Case: ${caseItem.caseNumber}` : "Close Case"}</AlertDialogTitle>
          <AlertDialogDescription>
            {compact
              ? "Close this case? You can add optional closing remarks below."
              : "Are you sure you want to close this case? You can add optional closing remarks below."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <textarea
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
          placeholder="Enter closing remarks (optional)..."
        />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => {
              e.preventDefault(); // keep the dialog open until the request settles
              update({ status: "closed", closingRemarks: remarks.trim() || null }, "Failed to close case", () => {
                setOpen(false);
                setRemarks("");
              });
            }}
          >
            {busy ? "Closing..." : "Close Case"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
