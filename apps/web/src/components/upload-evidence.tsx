"use client";

import { useRef, useState } from "react";
import { api, uploadToS3 } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Phase = "idle" | "initiating" | "uploading" | "completing" | "done" | "error";

export function UploadEvidence({ caseId, onComplete }: { caseId: string; onComplete: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setError(null);
    try {
      setPhase("initiating");
      setMessage("Requesting upload URL...");
      const init = await api.evidence.initiate(caseId, {
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      });
      setPhase("uploading");
      setMessage(`Uploading ${file.name}...`);
      await uploadToS3(init.presignedUrl, file);
      setPhase("completing");
      setMessage("Confirming upload...");
      await api.evidence.complete(init.evidenceId);
      setPhase("done");
      setMessage(`${file.name} uploaded successfully`);
      if (fileRef.current) fileRef.current.value = "";
      onComplete();
      setTimeout(() => {
        setPhase("idle");
        setMessage("");
      }, 3000);
    } catch (e) {
      setPhase("error");
      setError(e instanceof Error ? e.message : "Upload failed");
    }
  }

  const busy = phase !== "idle" && phase !== "done" && phase !== "error";

  return (
    <Card className="mb-6">
      <CardContent className="pt-6">
        <h3 className="text-base font-semibold mb-3">Upload Evidence</h3>
        <div className="flex gap-3 items-center flex-wrap">
          <input
            ref={fileRef}
            type="file"
            disabled={busy}
            className="flex-1 min-w-[200px] text-foreground text-sm file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-medium file:bg-muted file:text-foreground hover:file:bg-muted/80 file:cursor-pointer"
          />
          <Button onClick={upload} disabled={busy}>
            {busy ? "Uploading..." : "Upload"}
          </Button>
        </div>
        {message && (
          <p className={`mt-2 text-sm ${phase === "done" ? "text-emerald-600" : "text-muted-foreground"}`}>{message}</p>
        )}
        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
