import { AppShell } from "@/components/AppShell";
import { BrowseFeed } from "@/components/BrowseFeed";
import { requireAuthenticatedSession } from "@/lib/auth-helpers";
import { createClient } from "@/lib/supabase/server";
import { createSignedImageUrls } from "@/lib/supabase/storage";
import type { PublicItem } from "@/lib/types";

export default async function BrowsePage() {
  const { user, unreadCount, configStatus } =
    await requireAuthenticatedSession();

  let items: PublicItem[] = [];

  if (user && configStatus.supabaseConfigured) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("items")
      .select(
        "id, user_id, type, title, category, description, campus_zone, event_at, image_path, ai_attributes, embedding_status, status, created_at, updated_at"
      )
      .neq("status", "closed")
      .order("created_at", { ascending: false })
      .limit(60);

    const raw = (data ?? []) as PublicItem[];
    const signedUrls = await createSignedImageUrls(raw.map((i) => i.image_path));
    items = raw.map((item) => ({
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
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Browse Campus Items
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Public feed of active lost and found reports. Confidential ownership
            proof is strictly hidden.
          </p>
        </div>

        <BrowseFeed initialItems={items} />
      </div>
    </AppShell>
  );
}
