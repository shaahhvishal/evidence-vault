"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"];

export function PreviewCard({
  contentType,
  status,
  getPreviewUrl,
}: {
  contentType: string;
  status: string;
  getPreviewUrl: () => Promise<{ url: string }>;
}) {
  const kind = IMAGE_TYPES.includes(contentType) ? "image" : contentType === "application/pdf" ? "pdf" : null;
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);

  if (!kind || status !== "READY") return null;

  const show = async () => {
    setLoading(true);
    setError(null);
    try {
      setUrl((await getPreviewUrl()).url);
      setShown(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load preview");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="mt-6">
      <CardContent className="pt-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="m-0 text-base font-semibold">Preview</h3>
          {!shown ? (
            <Button variant="outline" size="sm" onClick={show} disabled={loading}>
              {loading ? "Loading..." : "Show Preview"}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShown(false);
                setUrl(null);
              }}
            >
              Hide Preview
            </Button>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {shown && url && kind === "image" && (
          <div className="rounded-md overflow-hidden border border-border bg-muted/30">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="Evidence preview" className="max-w-full max-h-[600px] object-contain mx-auto block" />
          </div>
        )}
        {shown && url && kind === "pdf" && (
          <div className="rounded-md overflow-hidden border border-border">
            <iframe src={url} title="PDF preview" className="w-full h-[700px] border-0" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
