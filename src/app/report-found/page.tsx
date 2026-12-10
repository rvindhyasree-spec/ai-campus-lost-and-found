import { AppShell } from "@/components/AppShell";
import { ReportItemForm } from "@/components/ReportItemForm";
import { requireAuthenticatedSession } from "@/lib/auth-helpers";

export default async function ReportFoundPage() {
  const { user, unreadCount, configStatus } =
    await requireAuthenticatedSession();

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <ReportItemForm type="found" />
    </AppShell>
  );
}
