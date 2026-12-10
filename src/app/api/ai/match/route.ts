import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJsonBody, requireApiAuth } from "@/lib/api-utils";
import { runMatchingForItem } from "@/lib/matching";
import { createAdminClient } from "@/lib/supabase/admin";

const matchRequestSchema = z.object({
  itemId: z.string().uuid("Invalid item ID."),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth({ requireAdmin: true });
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(
    request,
    matchRequestSchema,
    "Invalid item ID."
  );
  if (parsed.errorResponse) return parsed.errorResponse;

  const admin = createAdminClient();
  const { data: item, error: itemError } = await admin
    .from("items")
    .select("id, user_id")
    .eq("id", parsed.data.itemId)
    .single();

  if (itemError || !item) {
    return jsonError("Item not found.", 404);
  }

  if (item.user_id !== auth.user.id) {
    return jsonError("Forbidden", 403);
  }

  try {
    const result = await runMatchingForItem(item.id);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(
      err instanceof Error ? err.message : "Failed to evaluate matches.",
      500
    );
  }
}
