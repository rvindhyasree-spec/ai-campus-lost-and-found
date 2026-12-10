import { AppShell } from "@/components/AppShell";
import { VerificationClient } from "@/components/VerificationClient";
import { requireAuthenticatedSession } from "@/lib/auth-helpers";

export default async function VerificationPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const [{ user, unreadCount, configStatus }, { matchId }] = await Promise.all(
    [requireAuthenticatedSession(), params]
  );

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <VerificationClient matchId={matchId} />
    </AppShell>
  );
}
