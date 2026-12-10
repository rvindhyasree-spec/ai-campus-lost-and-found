"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";

export function RetryMatchButton({ itemId }: { itemId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleRunMatch() {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ai/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Could not run matching.");
      } else if (data.matchedCount > 0) {
        setMessage(`Found ${data.matchedCount} new match(es)!`);
        router.refresh();
      } else {
        setMessage(
          data.warning ||
            `Checked ${data.candidatesEvaluated ?? 0} candidates — no new matches >= 70%.`
        );
      }
    } catch {
      setMessage("Failed to contact matching service.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleRunMatch}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" />
        )}
        Search Matches
      </button>
      {message && (
        <span className="max-w-xs text-right text-[11px] text-slate-600">
          {message}
        </span>
      )}
    </div>
  );
}
