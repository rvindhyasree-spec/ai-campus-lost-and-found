import Link from "next/link";
import {
  Calendar,
  Clock,
  MapPin,
  PackageCheck,
  PackageSearch,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ItemStatusBadge, TypeBadge } from "@/components/StatusBadge";
import { requireAuthenticatedSession } from "@/lib/auth-helpers";
import { createClient } from "@/lib/supabase/server";
import { createSignedImageUrls } from "@/lib/supabase/storage";
import type { PublicItem } from "@/lib/types";

export default async function DashboardPage() {
  const { user, unreadCount, profileName, configStatus } =
    await requireAuthenticatedSession();

  let lostCount = 0;
  let foundCount = 0;
  let matchCount = 0;
  let pendingVerificationCount = 0;
  let recentItems: PublicItem[] = [];

  if (user && configStatus.supabaseConfigured) {
    const supabase = await createClient();

    const [
      { count: lost },
      { count: found },
      { count: matchesTotal },
      { count: pendingVerif },
      { data: itemsData },
    ] = await Promise.all([
      supabase
        .from("items")
        .select("id", { count: "exact", head: true })
        .eq("type", "lost")
        .neq("status", "closed"),
      supabase
        .from("items")
        .select("id", { count: "exact", head: true })
        .eq("type", "found")
        .neq("status", "closed"),
      supabase
        .from("matches")
        .select("id", { count: "exact", head: true })
        .or(`lost_user_id.eq.${user.id},found_user_id.eq.${user.id}`),
      supabase
        .from("matches")
        .select("id", { count: "exact", head: true })
        .eq("lost_user_id", user.id)
        .eq("status", "pending_verification"),
      supabase
        .from("items")
        .select(
          "id, user_id, type, title, category, description, campus_zone, event_at, image_path, ai_attributes, embedding_status, status, created_at, updated_at"
        )
        .neq("status", "closed")
        .order("created_at", { ascending: false })
        .limit(6),
    ]);

    lostCount = lost ?? 0;
    foundCount = found ?? 0;
    matchCount = matchesTotal ?? 0;
    pendingVerificationCount = pendingVerif ?? 0;

    const rawItems = (itemsData ?? []) as PublicItem[];
    const signedUrls = await createSignedImageUrls(
      rawItems.map((i) => i.image_path)
    );
    recentItems = rawItems.map((item) => ({
      ...item,
      signed_image_url: item.image_path
        ? signedUrls.get(item.image_path) ?? null
        : null,
    }));
  }

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <div className="space-y-8">
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Welcome back, {profileName || "Student"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Track campus lost &amp; found activity, review AI matches, and
              verify ownership securely.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/report-lost"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700"
            >
              <PackageSearch className="h-4 w-4" />
              Report Lost
            </Link>
            <Link
              href="/report-found"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <PackageCheck className="h-4 w-4" />
              Report Found
            </Link>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>Active Lost Reports</span>
              <PackageSearch className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {lostCount}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>Active Found Reports</span>
              <PackageCheck className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {foundCount}
            </p>
          </div>

          <Link
            href="/matches"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-indigo-300"
          >
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>Your Potential Matches</span>
              <Sparkles className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {matchCount}
            </p>
          </Link>

          <Link
            href="/matches"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-amber-300"
          >
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>Pending Verifications</span>
              <ShieldAlert className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {pendingVerificationCount}
            </p>
          </Link>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              Recently Reported Items
            </h2>
            <Link
              href="/browse"
              className="text-sm font-semibold text-indigo-600 hover:underline"
            >
              Browse all items &rarr;
            </Link>
          </div>

          {recentItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No active items reported yet. Use the quick actions above to
              submit a lost or found report.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {recentItems.map((item) => (
                <article
                  key={item.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                >
                  <div className="aspect-[16/10] w-full bg-slate-100">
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
                  <div className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <TypeBadge type={item.type} />
                      <ItemStatusBadge status={item.status} />
                    </div>
                    <div>
                      <h3 className="line-clamp-1 font-semibold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                        {item.description}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {item.campus_zone}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(item.event_at).toLocaleDateString()}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {item.category}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
