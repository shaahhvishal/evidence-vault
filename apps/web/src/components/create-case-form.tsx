"use client";

import { useState, type FormEvent } from "react";
import { CreateCaseSchema } from "@evidence-vault/shared";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function CreateCaseForm({ onCreated }: { onCreated: () => void }) {
  const [caseNumber, setCaseNumber] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = CreateCaseSchema.safeParse({ caseNumber, title });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setSubmitting(true);
    try {
      await api.cases.create(parsed.data);
      setCaseNumber("");
      setTitle("");
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create case");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-8 flex gap-3 items-end flex-wrap">
      <div className="space-y-1">
        <Label htmlFor="caseNumber">Case Number</Label>
        <Input id="caseNumber" value={caseNumber} onChange={(e) => setCaseNumber(e.target.value)} placeholder="e.g. C-001" required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="title">Title</Label>
        <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Case title" required className="min-w-[250px]" />
      </div>
      <Button type="submit" disabled={submitting}>
        {submitting ? "Creating..." : "Create Case"}
      </Button>
      {error && <p className="text-destructive text-sm m-0">{error}</p>}
    </form>
  );
}
