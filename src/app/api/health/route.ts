import { NextResponse } from "next/server";
import {
  isGeminiConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@/lib/env";

export async function GET() {
  return NextResponse.json({
    ok: true,
    services: {
      supabasePublic: isSupabaseConfigured(),
      supabaseAdmin: isSupabaseAdminConfigured(),
      gemini: isGeminiConfigured(),
    },
  });
}
