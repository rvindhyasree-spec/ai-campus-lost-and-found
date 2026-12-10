import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  isGeminiConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "./env";
import { createClient } from "./supabase/server";

export async function getAuthenticatedSession() {
  // Opt every session-aware page into dynamic per-request rendering
  await cookies();

  const supabaseConfigured = isSupabaseConfigured();
  const supabaseAdminConfigured = isSupabaseAdminConfigured();
  const geminiConfigured = isGeminiConfigured();

  if (!supabaseConfigured) {
    return {
      user: null,
      unreadCount: 0,
      profileName: null,
      configStatus: {
        supabaseConfigured,
        supabaseAdminConfigured,
        geminiConfigured,
      },
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      user: null,
      unreadCount: 0,
      profileName: null,
      configStatus: {
        supabaseConfigured,
        supabaseAdminConfigured,
        geminiConfigured,
      },
    };
  }

  const [{ count }, { data: profile }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
    supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  return {
    user,
    unreadCount: count ?? 0,
    profileName:
      profile?.full_name ||
      (user.user_metadata?.full_name as string | undefined) ||
      user.email?.split("@")[0] ||
      "Student",
    configStatus: {
      supabaseConfigured,
      supabaseAdminConfigured,
      geminiConfigured,
    },
  };
}

export async function requireAuthenticatedSession() {
  const session = await getAuthenticatedSession();
  if (session.configStatus.supabaseConfigured && !session.user) {
    redirect("/login");
  }
  return session;
}
