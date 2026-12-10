import { NextResponse } from "next/server";
import { z } from "zod";
import { PICKUP_CODE_TTL_HOURS } from "@/lib/constants";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import { generatePickupCode, hashPickupCode } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const matchIdSchema = z.string().uuid("Invalid match ID.");

export async function POST(
  _request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  if (!isSupabaseConfigured() || !isSupabaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { matchId } = await context.params;
  const parsedId = matchIdSchema.safeParse(matchId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid match ID." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: match, error } = await admin
    .from("matches")
    .select("id, lost_user_id, status")
    .eq("id", parsedId.data)
    .single();

  if (error || !match) {
    return NextResponse.json({ error: "Match not found." }, { status: 404 });
  }

  if (match.lost_user_id !== user.id) {
    return NextResponse.json(
      { error: "Only the verified owner can generate a pickup code." },
      { status: 403 }
    );
  }

  if (match.status !== "approved") {
    return NextResponse.json(
      { error: "Pickup codes are only available for approved matches." },
      { status: 409 }
    );
  }

  const rawCode = generatePickupCode();
  const codeHash = hashPickupCode(match.id, rawCode);
  const expiresAt = new Date(
    Date.now() + PICKUP_CODE_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  const { error: updateError } = await admin
    .from("matches")
    .update({
      pickup_code_hash: codeHash,
      pickup_code_expires_at: expiresAt,
      pickup_attempts: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("id", match.id)
    .eq("status", "approved");

  if (updateError) {
    return NextResponse.json(
      { error: "Failed to regenerate pickup code." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    pickupCode: rawCode,
    expiresAt,
  });
}
