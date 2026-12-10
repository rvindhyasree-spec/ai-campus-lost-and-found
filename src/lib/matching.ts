import { MATCH_CONFIDENCE_THRESHOLD } from "./constants";
import { isGeminiConfigured, isSupabaseAdminConfigured } from "./env";
import { evaluateMatchCandidates, type MatchCandidateInput } from "./gemini";
import { createAdminClient } from "./supabase/admin";
import type { AiAttributes, ItemType } from "./types";

interface SourceItemRow {
  id: string;
  user_id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  campus_zone: string;
  event_at: string;
  ai_attributes: AiAttributes | null;
  embedding_status: string;
  status: string;
}

interface CandidateRpcRow {
  id: string;
  user_id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  campus_zone: string;
  event_at: string;
  ai_attributes: AiAttributes | null;
  status: string;
  vector_similarity: number;
}

export interface RunMatchingResult {
  matchedCount: number;
  candidatesEvaluated: number;
  createdMatchIds: string[];
  warning?: string;
}

/**
 * Runs vector candidate retrieval (`match_candidate_items` RPC via service_role)
 * followed by Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) evaluation and secure match creation.
 */
export async function runMatchingForItem(
  itemId: string
): Promise<RunMatchingResult> {
  if (!isSupabaseAdminConfigured()) {
    return {
      matchedCount: 0,
      candidatesEvaluated: 0,
      createdMatchIds: [],
      warning: "Supabase admin credentials are not configured.",
    };
  }

  const admin = createAdminClient();

  const { data: sourceItem, error: sourceError } = await admin
    .from("items")
    .select(
      "id, user_id, type, title, category, description, campus_zone, event_at, ai_attributes, embedding_status, status"
    )
    .eq("id", itemId)
    .single<SourceItemRow>();

  if (sourceError || !sourceItem) {
    throw new Error("Target item not found.");
  }

  if (sourceItem.status === "closed") {
    return {
      matchedCount: 0,
      candidatesEvaluated: 0,
      createdMatchIds: [],
      warning: "Closed items are ineligible for matching.",
    };
  }

  if (sourceItem.embedding_status !== "ready") {
    return {
      matchedCount: 0,
      candidatesEvaluated: 0,
      createdMatchIds: [],
      warning:
        "Matching is temporarily unavailable because this item's embedding could not be generated.",
    };
  }

  if (!isGeminiConfigured()) {
    return {
      matchedCount: 0,
      candidatesEvaluated: 0,
      createdMatchIds: [],
      warning: "GEMINI_API_KEY is not configured; AI matching skipped.",
    };
  }

  const { data: rpcCandidates, error: rpcError } = await admin.rpc(
    "match_candidate_items",
    {
      target_item_id: itemId,
      match_count: 8,
    }
  );

  if (rpcError) {
    throw new Error(`Candidate retrieval failed: ${rpcError.message}`);
  }

  const candidates = (rpcCandidates ?? []) as CandidateRpcRow[];
  if (candidates.length === 0) {
    return {
      matchedCount: 0,
      candidatesEvaluated: 0,
      createdMatchIds: [],
    };
  }

  const candidateInputs: MatchCandidateInput[] = candidates
    .filter((c) => c.id !== sourceItem.id && c.type !== sourceItem.type && c.status !== "closed")
    .map((c) => ({
      id: c.id,
      type: c.type,
      title: c.title,
      category: c.category,
      description: c.description,
      campus_zone: c.campus_zone,
      event_at: c.event_at,
      ai_attributes: c.ai_attributes,
      vector_similarity: Number(c.vector_similarity) || 0,
    }));

  if (candidateInputs.length === 0) {
    return {
      matchedCount: 0,
      candidatesEvaluated: 0,
      createdMatchIds: [],
    };
  }

  const { evaluations, error: evalError } = await evaluateMatchCandidates({
    sourceItem: {
      id: sourceItem.id,
      type: sourceItem.type,
      title: sourceItem.title,
      category: sourceItem.category,
      description: sourceItem.description,
      campus_zone: sourceItem.campus_zone,
      event_at: sourceItem.event_at,
      ai_attributes: sourceItem.ai_attributes,
    },
    candidates: candidateInputs,
  });

  if (evalError && evaluations.length === 0) {
    return {
      matchedCount: 0,
      candidatesEvaluated: candidateInputs.length,
      createdMatchIds: [],
      warning: evalError,
    };
  }

  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const createdMatchIds: string[] = [];

  for (const evaluation of evaluations) {
    if (evaluation.score < MATCH_CONFIDENCE_THRESHOLD) {
      continue;
    }

    const candidate = candidateById.get(evaluation.candidateId);
    if (!candidate) continue;
    if (candidate.id === sourceItem.id || candidate.type === sourceItem.type) {
      continue;
    }

    const lostItem = sourceItem.type === "lost" ? sourceItem : candidate;
    const foundItem = sourceItem.type === "found" ? sourceItem : candidate;

    // Prevent duplicate matches for the same lost/found pair
    const { data: existingMatch } = await admin
      .from("matches")
      .select("id")
      .eq("lost_item_id", lostItem.id)
      .eq("found_item_id", foundItem.id)
      .maybeSingle();

    if (existingMatch) {
      continue;
    }

    const scoreRounded = Number(evaluation.score.toFixed(3));
    const { data: insertedMatch, error: insertError } = await admin
      .from("matches")
      .insert({
        lost_item_id: lostItem.id,
        found_item_id: foundItem.id,
        lost_user_id: lostItem.user_id,
        found_user_id: foundItem.user_id,
        similarity_score: scoreRounded,
        match_explanation: evaluation.explanation,
        status: "pending_verification",
      })
      .select("id")
      .single();

    if (insertError || !insertedMatch) {
      // Unique constraint race or DB failure: skip safely
      continue;
    }

    createdMatchIds.push(insertedMatch.id);

    // Mark open items as 'matched' (never downgrade closed items)
    await admin
      .from("items")
      .update({ status: "matched", updated_at: new Date().toISOString() })
      .in("id", [lostItem.id, foundItem.id])
      .eq("status", "open");

    // Notify both users (deduplicate if same user in solo demo, or send distinct role notices)
    const notificationsToInsert = [
      {
        user_id: lostItem.user_id,
        match_id: insertedMatch.id,
        type: "match_found",
        title: "Potential Match Found for Your Lost Item",
        message: `A found item ("${foundItem.title}") matched your lost report "${lostItem.title}" with ${Math.round(scoreRounded * 100)}% confidence. Answer verification questions to claim it.`,
      },
      {
        user_id: foundItem.user_id,
        match_id: insertedMatch.id,
        type: "match_found",
        title: "Potential Match for the Item You Found",
        message: `Your found item ("${foundItem.title}") matched a lost report ("${lostItem.title}"). Waiting for the owner to complete private ownership verification.`,
      },
    ];

    await admin.from("notifications").insert(notificationsToInsert);
  }

  return {
    matchedCount: createdMatchIds.length,
    candidatesEvaluated: candidateInputs.length,
    createdMatchIds,
    warning: evalError,
  };
}
