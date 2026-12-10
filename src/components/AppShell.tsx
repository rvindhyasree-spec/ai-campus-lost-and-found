import { Navbar } from "./Navbar";
import { SetupBanner } from "./SetupBanner";

interface AppShellProps {
  userEmail?: string | null;
  unreadCount?: number;
  configStatus: {
    supabaseConfigured: boolean;
    supabaseAdminConfigured: boolean;
    geminiConfigured: boolean;
  };
  children: React.ReactNode;
}

export function AppShell({
  userEmail,
  unreadCount = 0,
  configStatus,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen bg-slate-50">
      <SetupBanner {...configStatus} />
      <Navbar userEmail={userEmail} unreadCount={unreadCount} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
