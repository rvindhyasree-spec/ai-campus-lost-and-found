import Link from "next/link";
import { Calendar, MapPin, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RetryMatchButton } from "@/components/RetryMatchButton";
import {
  ItemStatusBadge,
  MatchStatusBadge,
  TypeBadge,
} from "@/components/StatusBadge";
import { requireAuthenticatedSession } from "@/lib/auth-helpers";
import { createClient } from "@/lib/supabase/server";
import { createSignedImageUrls } from "@/lib/supabase/storage";
import type { MatchStatus, PublicItem } from "@/lib/types";

interface SimpleMatchRow {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  similarity_score: number;
  status: MatchStatus;
}

export default async function MyReportsPage() {
  const { user, unreadCount, configStatus } =
    await requireAuthenticatedSession();

  let items: PublicItem[] = [];
  let matchesByItemId = new Map<string, SimpleMatchRow[]>();

  if (user && configStatus.supabaseConfigured) {
    const supabase = await createClient();
    const [{ data: itemsData }, { data: matchesData }] = await Promise.all([
      supabase
        .from("items")
        .select(
          "id, user_id, type, title, category, description, campus_zone, event_at, image_path, ai_attributes, embedding_status, status, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("matches")
        .select("id, lost_item_id, found_item_id, similarity_score, status")
        .or(`lost_user_id.eq.${user.id},found_user_id.eq.${user.id}`)
        .order("created_at", { ascending: false }),
    ]);

    const rawItems = (itemsData ?? []) as PublicItem[];
    const signedUrls = await createSignedImageUrls(
      rawItems.map((i) => i.image_path)
    );
    items = rawItems.map((item) => ({
      ...item,
      signed_image_url: item.image_path
        ? signedUrls.get(item.image_path) ?? null
        : null,
    }));

    const map = new Map<string, SimpleMatchRow[]>();
    for (const m of (matchesData ?? []) as SimpleMatchRow[]) {
      const lostList = map.get(m.lost_item_id) ?? [];
      lostList.push(m);
      map.set(m.lost_item_id, lostList);

      const foundList = map.get(m.found_item_id) ?? [];
      foundList.push(m);
      map.set(m.found_item_id, foundList);
    }
    matchesByItemId = map;
  }

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">My Reports</h1>
            <p className="mt-1 text-sm text-slate-600">
              View your submitted lost and found reports, AI attributes, and
              match progress.
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/report-lost"
              className="rounded-xl bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700"
            >
              + Report Lost
            </Link>
            <Link
              href="/report-found"
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              + Report Found
            </Link>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            You haven&apos;t submitted any reports yet.
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((item) => {
              const relatedMatches = matchesByItemId.get(item.id) ?? [];
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row"
                >
                  <div className="h-36 w-full shrink-0 overflow-hidden rounded-xl bg-slate-100 md:w-48">
                    {item.signed_image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.signed_image_url}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-600">
                        Photo unavailable
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <TypeBadge type={item.type} />
                          <ItemStatusBadge status={item.status} />
                          {item.embedding_status === "unavailable" && (
                            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-600/20">
                              Matching temporarily unavailable
                            </span>
                          )}
                        </div>
                        <h2 className="text-lg font-semibold text-slate-900">
                          {item.title}
                        </h2>
                        <p className="text-sm text-slate-600">
                          {item.description}
                        </p>
                      </div>

                      {item.status !== "closed" &&
                        item.embedding_status === "ready" && (
                          <RetryMatchButton itemId={item.id} />
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {item.campus_zone}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(item.event_at).toLocaleString()}
                      </span>
                      {item.ai_attributes && (
                        <span className="inline-flex items-center gap-1 text-indigo-700">
                          <Sparkles className="h-3.5 w-3.5" />
                          {item.ai_attributes.mainColor}{" "}
                          {item.ai_attributes.objectType}
                          {item.ai_attributes.brand
                            ? ` (${item.ai_attributes.brand})`
                            : ""}
                        </span>
                      )}
                    </div>

                    {relatedMatches.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                        <span className="text-xs font-semibold text-slate-700">
                          Matches:
                        </span>
                        {relatedMatches.map((m) => (
                          <Link
                            key={m.id}
                            href={`/verification/${m.id}`}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50"
                          >
                            <span>
                              {Math.round(Number(m.similarity_score) * 100)}%
                              match
                            </span>
                            <MatchStatusBadge status={m.status} />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
