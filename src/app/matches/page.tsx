import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MatchStatusBadge } from "@/components/StatusBadge";
import { requireAuthenticatedSession } from "@/lib/auth-helpers";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSignedImageUrls } from "@/lib/supabase/storage";
import type { MatchParticipantItem, MatchStatus } from "@/lib/types";

interface MatchRowDb {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  lost_user_id: string;
  found_user_id: string;
  similarity_score: number;
  match_explanation: string;
  status: MatchStatus;
  created_at: string;
}

export default async function MatchesPage() {
  const { user, unreadCount, configStatus } =
    await requireAuthenticatedSession();

  let hydratedMatches: {
    id: string;
    role: "claimant" | "finder";
    similarityScore: number;
    explanation: string;
    status: MatchStatus;
    createdAt: string;
    lostItem: MatchParticipantItem | null;
    foundItem: MatchParticipantItem | null;
  }[] = [];

  if (user && configStatus.supabaseConfigured && isSupabaseAdminConfigured()) {
    const admin = createAdminClient();
    const { data: matchRows } = await admin
      .from("matches")
      .select(
        "id, lost_item_id, found_item_id, lost_user_id, found_user_id, similarity_score, match_explanation, status, created_at"
      )
      .or(`lost_user_id.eq.${user.id},found_user_id.eq.${user.id}`)
      .order("created_at", { ascending: false });

    const matches = (matchRows ?? []) as MatchRowDb[];
    const itemIds = Array.from(
      new Set(matches.flatMap((m) => [m.lost_item_id, m.found_item_id]))
    );

    if (itemIds.length > 0) {
      const { data: itemsData } = await admin
        .from("items")
        .select(
          "id, user_id, type, title, category, description, campus_zone, event_at, image_path, ai_attributes, status"
        )
        .in("id", itemIds);

      const itemsList = (itemsData ?? []) as MatchParticipantItem[];
      const signedMap = await createSignedImageUrls(
        itemsList.map((i) => i.image_path)
      );
      const itemMap = new Map(
        itemsList.map((i) => [
          i.id,
          {
            ...i,
            signed_image_url: i.image_path
              ? signedMap.get(i.image_path) ?? null
              : null,
          },
        ])
      );

      hydratedMatches = matches.map((m) => ({
        id: m.id,
        role: m.lost_user_id === user.id ? "claimant" : "finder",
        similarityScore: Number(m.similarity_score),
        explanation: m.match_explanation,
        status: m.status,
        createdAt: m.created_at,
        lostItem: itemMap.get(m.lost_item_id) ?? null,
        foundItem: itemMap.get(m.found_item_id) ?? null,
      }));
    }
  }

  function getNextActionLabel(
    role: "claimant" | "finder",
    status: MatchStatus
  ): string {
    if (status === "pending_verification") {
      return role === "claimant"
        ? "Verify Ownership"
        : "View Match Status";
    }
    if (status === "approved") {
      return role === "claimant"
        ? "View Pickup Code"
        : "Enter Pickup Code (Handoff)";
    }
    return "View Details";
  }

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Your Matches</h1>
          <p className="mt-1 text-sm text-slate-600">
            AI-evaluated matches involving your lost or found reports. Private
            verification details are strictly isolated by role.
          </p>
        </div>

        {hydratedMatches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            No matches yet. Submit a lost or found report so Gemini can scan for
            candidates.
          </div>
        ) : (
          <div className="space-y-4">
            {hydratedMatches.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                      <Sparkles className="h-3.5 w-3.5" />
                      {Math.round(m.similarityScore * 100)}% AI Match
                    </span>
                    <MatchStatusBadge status={m.status} />
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      Your Role:{" "}
                      {m.role === "claimant" ? "Lost Owner" : "Finder"}
                    </span>
                  </div>

                  <Link
                    href={`/verification/${m.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    {getNextActionLabel(m.role, m.status)}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <p className="mt-3 text-sm text-slate-700">{m.explanation}</p>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[
                    { label: "Lost Report", item: m.lostItem },
                    { label: "Found Report", item: m.foundItem },
                  ].map(({ label, item }) => (
                    <div
                      key={label}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                        {item?.signed_image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.signed_image_url}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {label}
                        </div>
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {item?.title || "Unavailable"}
                        </div>
                        <div className="text-xs text-slate-500">
                          {item?.campus_zone} &middot; {item?.category}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
