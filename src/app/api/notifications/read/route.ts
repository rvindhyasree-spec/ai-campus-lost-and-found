import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireApiAuth } from "@/lib/api-utils";

const markReadSchema = z.object({
  notificationId: z.string().uuid().optional(),
  all: z.boolean().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown = { all: true };
  const rawBody = await request.text();
  if (rawBody.trim().length > 0) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonError("Invalid JSON body.", 400);
    }
  }

  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid request.", 400);
  }

  let query = auth.supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", auth.user.id);

  if (parsed.data.notificationId) {
    query = query.eq("id", parsed.data.notificationId);
  }

  const { error } = await query;
  if (error) {
    return jsonError("Failed to update notifications.", 500);
  }

  return NextResponse.json({ ok: true });
}
