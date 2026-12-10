import { AppShell } from "@/components/AppShell";
import { NotificationsClient } from "@/components/NotificationsClient";
import { requireAuthenticatedSession } from "@/lib/auth-helpers";
import { createClient } from "@/lib/supabase/server";
import type { NotificationRecord } from "@/lib/types";

export default async function NotificationsPage() {
  const { user, unreadCount, configStatus } =
    await requireAuthenticatedSession();

  let notifications: NotificationRecord[] = [];
  if (user && configStatus.supabaseConfigured) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("notifications")
      .select("id, user_id, match_id, type, title, message, is_read, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    notifications = (data ?? []) as NotificationRecord[];
  }

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <NotificationsClient initialNotifications={notifications} />
    </AppShell>
  );
}
