import { AlertTriangle } from "lucide-react";

interface SetupBannerProps {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  geminiConfigured: boolean;
}

export function SetupBanner({
  supabaseConfigured,
  supabaseAdminConfigured,
  geminiConfigured,
}: SetupBannerProps) {
  if (supabaseConfigured && supabaseAdminConfigured && geminiConfigured) {
    return null;
  }

  const missing: string[] = [];
  if (!supabaseConfigured) {
    missing.push(
      "NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY"
    );
  }
  if (!supabaseAdminConfigured) {
    missing.push("SUPABASE_SERVICE_ROLE_KEY");
  }
  if (!geminiConfigured) {
    missing.push("GEMINI_API_KEY");
  }

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <div className="mx-auto flex max-w-7xl items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <span className="font-semibold">Setup required:</span> Missing{" "}
          <span className="font-mono text-xs">{missing.join(", ")}</span> in{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
            .env.local
          </code>
          . See{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
            README.md
          </code>{" "}
          and{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
            supabase/migrations/001_init.sql
          </code>{" "}
          to connect real Supabase &amp; Gemini services.
        </div>
      </div>
    </div>
  );
}
