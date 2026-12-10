import { NextResponse } from "next/server";
import { z } from "zod";
import {
  PICKUP_CODE_TTL_HOURS,
  VERIFICATION_CONFIDENCE_THRESHOLD,
} from "@/lib/constants";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import {
  evaluateVerificationAnswers,
  generateVerificationQuestions,
} from "@/lib/gemini";
import { generatePickupCode, hashPickupCode } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createSignedImageUrls } from "@/lib/supabase/storage";
import type { VerificationQuestion } from "@/lib/types";
import { submitVerificationAnswersSchema } from "@/lib/validation";

const matchIdQuerySchema = z.string().uuid("Invalid matchId.");

interface MatchRow {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  lost_user_id: string;
  found_user_id: string;
  similarity_score: number;
  match_explanation: string;
  status: "pending_verification" | "approved" | "rejected" | "closed";
  verification_questions: VerificationQuestion[] | null;
  verification_attempts: number;
  max_verification_attempts: number;
  pickup_code_expires_at: string | null;
  pickup_attempts: number;
  max_pickup_attempts: number;
  pickup_confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET(request: Request) {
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

  const { searchParams } = new URL(request.url);
  const parsedId = matchIdQuerySchema.safeParse(searchParams.get("matchId"));
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid matchId." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: match, error: matchError } = await admin
    .from("matches")
    .select(
      "id, lost_item_id, found_item_id, lost_user_id, found_user_id, similarity_score, match_explanation, status, verification_questions, verification_attempts, max_verification_attempts, pickup_code_expires_at, pickup_attempts, max_pickup_attempts, pickup_confirmed_at, created_at, updated_at"
    )
    .eq("id", parsedId.data)
    .single<MatchRow>();

  if (matchError || !match) {
    return NextResponse.json({ error: "Match not found." }, { status: 404 });
  }

  const isClaimant = match.lost_user_id === user.id;
  const isFinder = match.found_user_id === user.id;

  if (!isClaimant && !isFinder) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: itemsData } = await admin
    .from("items")
    .select(
      "id, user_id, type, title, category, description, campus_zone, event_at, image_path, ai_attributes, status"
    )
    .in("id", [match.lost_item_id, match.found_item_id]);

  const items = itemsData ?? [];
  const signedMap = await createSignedImageUrls(
    items.map((item) => item.image_path)
  );

  const lostItem = items.find((i) => i.id === match.lost_item_id) || null;
  const foundItem = items.find((i) => i.id === match.found_item_id) || null;

  let questions: VerificationQuestion[] | null = null;
  let questionError: string | undefined;

  // ONLY the lost-item owner (claimant) may view or trigger generation of verification questions.
  if (isClaimant) {
    if (
      Array.isArray(match.verification_questions) &&
      match.verification_questions.length === 3
    ) {
      questions = match.verification_questions;
    } else if (match.status === "pending_verification" && lostItem) {
      const { data: secretRow } = await admin
        .from("item_secrets")
        .select("confidential_details")
        .eq("item_id", match.lost_item_id)
        .single();

      if (secretRow?.confidential_details) {
        const generated = await generateVerificationQuestions({
          lostItemTitle: lostItem.title,
          lostItemCategory: lostItem.category,
          lostItemDescription: lostItem.description,
          confidentialDetails: secretRow.confidential_details,
        });

        if (generated.questions) {
          questions = generated.questions;
          await admin
            .from("matches")
            .update({
              verification_questions: generated.questions,
              updated_at: new Date().toISOString(),
            })
            .eq("id", match.id);
        } else {
          questionError = generated.error;
        }
      } else {
        questionError = "Confidential ownership details are unavailable.";
      }
    }
  }

  return NextResponse.json({
    match: {
      id: match.id,
      lost_item_id: match.lost_item_id,
      found_item_id: match.found_item_id,
      similarity_score: Number(match.similarity_score),
      match_explanation: match.match_explanation,
      status: match.status,
      verification_attempts: match.verification_attempts,
      max_verification_attempts: match.max_verification_attempts,
      pickup_code_expires_at: match.pickup_code_expires_at,
      pickup_attempts: match.pickup_attempts,
      max_pickup_attempts: match.max_pickup_attempts,
      pickup_confirmed_at: match.pickup_confirmed_at,
      created_at: match.created_at,
      updated_at: match.updated_at,
      role: isClaimant ? "claimant" : "finder",
      lost_item: lostItem
        ? {
            ...lostItem,
            signed_image_url: lostItem.image_path
              ? signedMap.get(lostItem.image_path) ?? null
              : null,
          }
        : null,
      found_item: foundItem
        ? {
            ...foundItem,
            signed_image_url: foundItem.image_path
              ? signedMap.get(foundItem.image_path) ?? null
              : null,
          }
        : null,
    },
    questions,
    questionError,
  });
}

export async function POST(request: Request) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = submitVerificationAnswersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid answers." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: match, error: matchError } = await admin
    .from("matches")
    .select(
      "id, lost_item_id, found_item_id, lost_user_id, found_user_id, status, verification_questions, verification_attempts, max_verification_attempts"
    )
    .eq("id", parsed.data.matchId)
    .single<MatchRow>();

  if (matchError || !match) {
    return NextResponse.json({ error: "Match not found." }, { status: 404 });
  }

  // Strictly enforce lost-item owner authorization on the backend
  if (match.lost_user_id !== user.id) {
    return NextResponse.json(
      { error: "Only the lost-item owner can submit ownership verification." },
      { status: 403 }
    );
  }

  if (match.status !== "pending_verification") {
    return NextResponse.json(
      {
        error: `Verification is no longer open because this match is currently '${match.status}'.`,
      },
      { status: 409 }
    );
  }

  if (match.verification_attempts >= match.max_verification_attempts) {
    return NextResponse.json(
      { error: "Maximum verification attempts reached for this match." },
      { status: 429 }
    );
  }

  if (
    !Array.isArray(match.verification_questions) ||
    match.verification_questions.length !== 3
  ) {
    return NextResponse.json(
      { error: "Verification questions have not been initialized yet." },
      { status: 400 }
    );
  }

  // Retrieve confidential details strictly on the server
  const { data: secretRow, error: secretError } = await admin
    .from("item_secrets")
    .select("confidential_details")
    .eq("item_id", match.lost_item_id)
    .single();

  if (secretError || !secretRow?.confidential_details) {
    return NextResponse.json(
      { error: "Confidential details not found for verification." },
      { status: 500 }
    );
  }

  const evaluationRes = await evaluateVerificationAnswers({
    confidentialDetails: secretRow.confidential_details,
    questions: match.verification_questions,
    answers: parsed.data.answers,
  });

  if (!evaluationRes.evaluation) {
    return NextResponse.json(
      {
        error:
          evaluationRes.error ||
          "Verification AI service is temporarily unavailable.",
      },
      { status: 503 }
    );
  }

  const { verdict, confidence, internalExplanation } = evaluationRes.evaluation;
  const nextAttempts = match.verification_attempts + 1;

  // Conservative threshold enforced in backend code — Gemini never overrides status rules
  const isApproved =
    verdict === "approved" && confidence >= VERIFICATION_CONFIDENCE_THRESHOLD;

  await admin.from("verification_logs").insert({
    match_id: match.id,
    user_id: user.id,
    answers: parsed.data.answers,
    ai_result: verdict,
    confidence: Number(confidence.toFixed(3)),
    internal_explanation: internalExplanation,
  });

  if (isApproved) {
    const rawPickupCode = generatePickupCode();
    const pickupCodeHash = hashPickupCode(match.id, rawPickupCode);
    const expiresAt = new Date(
      Date.now() + PICKUP_CODE_TTL_HOURS * 60 * 60 * 1000
    ).toISOString();

    const { error: updateError } = await admin
      .from("matches")
      .update({
        status: "approved",
        verification_attempts: nextAttempts,
        last_verification_confidence: Number(confidence.toFixed(3)),
        last_verification_internal_note: internalExplanation,
        pickup_code_hash: pickupCodeHash,
        pickup_code_expires_at: expiresAt,
        pickup_attempts: 0,
        updated_at: new Date().toISOString(),
      })
      .eq("id", match.id)
      .eq("status", "pending_verification");

    if (updateError) {
      return NextResponse.json(
        { error: "Failed to finalize verification approval." },
        { status: 500 }
      );
    }

    await admin.from("notifications").insert([
      {
        user_id: match.lost_user_id,
        match_id: match.id,
        type: "verification_approved",
        title: "Ownership Verified — Pickup Code Ready",
        message:
          "Your ownership verification succeeded! Share your 6-character pickup code with the finder when you meet to collect your item.",
      },
      {
        user_id: match.found_user_id,
        match_id: match.id,
        type: "verification_approved",
        title: "Owner Verified — Ready for Handoff",
        message:
          "The claimant passed private ownership verification. When you hand over the item, ask for their 6-character pickup code and enter it in the match page.",
      },
    ]);

    return NextResponse.json({
      approved: true,
      status: "approved",
      confidence: Number(confidence.toFixed(3)),
      pickupCode: rawPickupCode,
      expiresAt,
      attemptsUsed: nextAttempts,
      maxAttempts: match.max_verification_attempts,
    });
  }

  const exhausted = nextAttempts >= match.max_verification_attempts;
  const nextStatus = exhausted ? "rejected" : "pending_verification";

  await admin
    .from("matches")
    .update({
      status: nextStatus,
      verification_attempts: nextAttempts,
      last_verification_confidence: Number(confidence.toFixed(3)),
      last_verification_internal_note: internalExplanation,
      updated_at: new Date().toISOString(),
    })
    .eq("id", match.id)
    .eq("status", "pending_verification");

  if (exhausted) {
    await admin.from("notifications").insert([
      {
        user_id: match.lost_user_id,
        match_id: match.id,
        type: "verification_rejected",
        title: "Ownership Verification Rejected",
        message:
          "Ownership verification did not meet the required confidence threshold within the allowed attempts.",
      },
      {
        user_id: match.found_user_id,
        match_id: match.id,
        type: "verification_rejected",
        title: "Claimant Verification Did Not Pass",
        message:
          "The claimant did not pass private ownership verification for this match.",
      },
    ]);
  }

  return NextResponse.json({
    approved: false,
    status: nextStatus,
    attemptsUsed: nextAttempts,
    maxAttempts: match.max_verification_attempts,
    remainingAttempts: Math.max(0, match.max_verification_attempts - nextAttempts),
    message: exhausted
      ? "Verification did not pass and maximum attempts have been reached."
      : "Your answers did not match the confidential ownership details with enough certainty. Please review carefully and try again.",
  });
}
