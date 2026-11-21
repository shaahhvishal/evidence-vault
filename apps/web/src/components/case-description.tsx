"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function CaseDescription({
  caseId,
  description,
  onSaved,
}: {
  caseId: string;
  description: string | null;
  onSaved: (d: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(description ?? "");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.cases.update(caseId, { description: text.trim() || null });
      onSaved(updated.description);
      setEditing(false);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to save description");
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <Card className="mb-6">
        <CardContent className="pt-6">
          <h3 className="text-base font-semibold mb-3">Description</h3>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
            placeholder="Enter a description for this case..."
          />
          <div className="flex gap-2 mt-3">
            <Button size="sm" onClick={save} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => {
                setText(description ?? "");
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mb-6">
      <CardContent className="pt-6">
        <div className={`flex items-center justify-between ${description ? "mb-2" : ""}`}>
          <h3 className="text-base font-semibold m-0">Description</h3>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setText(description ?? "");
              setEditing(true);
            }}
          >
            {description ? "Edit Description" : "Add Description"}
          </Button>
        </div>
        {description ? (
          <p className="text-sm text-foreground whitespace-pre-wrap m-0">{description}</p>
        ) : (
          <p className="text-sm text-muted-foreground mt-2 mb-0">No description added yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
