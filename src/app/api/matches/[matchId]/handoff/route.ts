import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import { verifyPickupCodeHash } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { pickupHandoffSchema } from "@/lib/validation";

const matchIdSchema = z.string().uuid("Invalid match ID.");

export async function POST(
  request: Request,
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = pickupHandoffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid pickup code format." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: match, error: matchError } = await admin
    .from("matches")
    .select(
      "id, lost_item_id, found_item_id, lost_user_id, found_user_id, status, pickup_code_hash, pickup_code_expires_at, pickup_attempts, max_pickup_attempts, pickup_confirmed_at"
    )
    .eq("id", parsedId.data)
    .single();

  if (matchError || !match) {
    return NextResponse.json({ error: "Match not found." }, { status: 404 });
  }

  if (match.found_user_id !== user.id) {
    return NextResponse.json(
      { error: "Only the authorized finder can confirm pickup handoff." },
      { status: 403 }
    );
  }

  if (match.status === "closed" || match.pickup_confirmed_at) {
    return NextResponse.json(
      { error: "This pickup handoff has already been completed and closed." },
      { status: 409 }
    );
  }

  if (match.status !== "approved") {
    return NextResponse.json(
      { error: "Ownership verification must be approved before handoff." },
      { status: 409 }
    );
  }

  if (!match.pickup_code_hash || !match.pickup_code_expires_at) {
    return NextResponse.json(
      { error: "No active pickup code exists for this match." },
      { status: 400 }
    );
  }

  if (Date.now() > Date.parse(match.pickup_code_expires_at)) {
    return NextResponse.json(
      {
        error:
          "This pickup code has expired. Ask the owner to generate a fresh code.",
      },
      { status: 410 }
    );
  }

  if (match.pickup_attempts >= match.max_pickup_attempts) {
    return NextResponse.json(
      {
        error:
          "Too many incorrect pickup code attempts. Ask the owner to issue a fresh pickup code.",
      },
      { status: 429 }
    );
  }

  const isValid = verifyPickupCodeHash(
    match.id,
    parsed.data.pickupCode,
    match.pickup_code_hash
  );

  if (!isValid) {
    const nextAttempts = match.pickup_attempts + 1;
    await admin
      .from("matches")
      .update({
        pickup_attempts: nextAttempts,
        updated_at: new Date().toISOString(),
      })
      .eq("id", match.id);

    return NextResponse.json(
      {
        error: "Invalid pickup code.",
        remainingAttempts: Math.max(0, match.max_pickup_attempts - nextAttempts),
      },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();

  // Atomically close the match and clear the hash so the code can never be reused
  const { error: closeMatchError } = await admin
    .from("matches")
    .update({
      status: "closed",
      pickup_confirmed_at: nowIso,
      pickup_code_hash: null,
      updated_at: nowIso,
    })
    .eq("id", match.id)
    .eq("status", "approved");

  if (closeMatchError) {
    return NextResponse.json(
      { error: "Failed to close match after handoff." },
      { status: 500 }
    );
  }

  // Close both related item records
  await admin
    .from("items")
    .update({ status: "closed", updated_at: nowIso })
    .in("id", [match.lost_item_id, match.found_item_id]);

  // Notify both users
  await admin.from("notifications").insert([
    {
      user_id: match.lost_user_id,
      match_id: match.id,
      type: "pickup_confirmed",
      title: "Pickup Confirmed — Case Closed",
      message:
        "The finder confirmed your pickup code and completed the handoff. Both reports and the match are now closed.",
    },
    {
      user_id: match.found_user_id,
      match_id: match.id,
      type: "pickup_confirmed",
      title: "Handoff Completed — Thank You!",
      message:
        "Pickup code verified! Both item reports and this match have been marked as closed.",
    },
  ]);

  return NextResponse.json({
    ok: true,
    status: "closed",
    pickupConfirmedAt: nowIso,
  });
}
