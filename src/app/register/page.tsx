import { AppShell } from "@/components/AppShell";
import { AuthForm } from "@/components/AuthForm";
import { getAuthenticatedSession } from "@/lib/auth-helpers";

export default async function RegisterPage() {
  const { user, unreadCount, configStatus } = await getAuthenticatedSession();

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <div className="py-8">
        <AuthForm
          mode="register"
          supabaseConfigured={configStatus.supabaseConfigured}
        />
      </div>
    </AppShell>
  );
}
