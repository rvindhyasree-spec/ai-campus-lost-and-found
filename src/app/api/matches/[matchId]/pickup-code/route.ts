import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireApiAuth } from "@/lib/api-utils";
import { PICKUP_CODE_TTL_HOURS } from "@/lib/constants";
import { generatePickupCode, hashPickupCode } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";

const matchIdSchema = z.string().uuid("Invalid match ID.");

export async function POST(
  _request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  const [auth, { matchId }] = await Promise.all([
    requireApiAuth({ requireAdmin: true }),
    context.params,
  ]);
  if (auth.errorResponse) return auth.errorResponse;

  const parsedId = matchIdSchema.safeParse(matchId);
  if (!parsedId.success) {
    return jsonError("Invalid match ID.", 400);
  }

  const admin = createAdminClient();
  const { data: match, error } = await admin
    .from("matches")
    .select("id, lost_user_id, status")
    .eq("id", parsedId.data)
    .single();

  if (error || !match) {
    return jsonError("Match not found.", 404);
  }

  if (match.lost_user_id !== auth.user.id) {
    return jsonError(
      "Only the verified owner can generate a pickup code.",
      403
    );
  }

  if (match.status !== "approved") {
    return jsonError(
      "Pickup codes are only available for approved matches.",
      409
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
    return jsonError("Failed to regenerate pickup code.", 500);
  }

  return NextResponse.json({
    pickupCode: rawCode,
    expiresAt,
  });
}
