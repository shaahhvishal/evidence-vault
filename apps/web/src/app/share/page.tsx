"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { publicApi } from "@/lib/api";
import type { PublicShare } from "@/lib/types";
import { formatBytes } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PreviewCard } from "@/components/preview-card";

const ErrorCard = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="p-8 text-center">
    <Card className="max-w-[400px] mx-auto bg-red-50 border-red-200">
      <CardContent className="pt-6">
        <h2 className="m-0 mb-2 text-xl font-semibold text-red-800">{title}</h2>
        <p className="m-0 text-sm text-red-700">{children}</p>
      </CardContent>
    </Card>
  </div>
);

function SharedEvidence({ token }: { token: string }) {
  const [share, setShare] = useState<PublicShare | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    publicApi.shares
      .view(token)
      .then(setShare)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load share"))
      .finally(() => setLoading(false));
  }, [token]);

  const download = async (evidenceId: string) => {
    setDownloadingId(evidenceId);
    try {
      window.open((await publicApi.shares.download(token, evidenceId)).url, "_blank");
      setShare(await publicApi.shares.view(token)); // refresh downloadsRemaining
    } catch (e) {
      alert(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) return <div className="p-8 text-center text-gray-500">Loading shared evidence...</div>;
  if (error) return <ErrorCard title="Share Unavailable">{error}</ErrorCard>;
  if (!share) return null;

  return (
    <div className="max-w-[700px] mx-auto p-8">
      <h1 className="text-2xl font-bold mb-2 text-gray-900">Shared Evidence</h1>
      <div className="flex gap-4 mb-6 text-sm text-gray-500 flex-wrap">
        <span>Expires: {new Date(share.expiresAt).toLocaleString()}</span>
        <span>Downloads remaining: {share.downloadsRemaining}</span>
      </div>
      {share.evidence.length === 0 ? (
        <p className="text-gray-400">No evidence available.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {share.evidence.map((e) => (
            <div key={e.id}>
              <div className="flex justify-between items-center p-4 bg-gray-50 rounded-lg border border-gray-200">
                <div>
                  <div className="font-semibold text-gray-900">{e.filename}</div>
                  <div className="text-xs text-gray-500">
                    {e.contentType} · {formatBytes(e.sizeBytes)}
                  </div>
                </div>
                {e.status === "READY" ? (
                  <Button
                    onClick={() => download(e.id)}
                    disabled={downloadingId === e.id || share.downloadsRemaining <= 0}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {downloadingId === e.id ? "Preparing..." : share.downloadsRemaining <= 0 ? "Limit Reached" : "Download"}
                  </Button>
                ) : (
                  <span className="text-xs text-gray-400 italic">Not ready</span>
                )}
              </div>
              {e.status === "READY" && (
                <PreviewCard contentType={e.contentType} status={e.status} getPreviewUrl={() => publicApi.shares.preview(token, e.id)} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SharePage() {
  const token = useSearchParams().get("token");
  return token ? (
    <SharedEvidence token={token} />
  ) : (
    <ErrorCard title="Invalid Share Link">No share token provided. Please check your link.</ErrorCard>
  );
}

export default function Page() {
  return (
    <div className="min-h-screen -mx-8 -my-4 px-8 py-4">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">Loading shared evidence...</div>}>
        <SharePage />
      </Suspense>
    </div>
  );
}
