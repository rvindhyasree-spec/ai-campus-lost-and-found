import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJsonBody, requireApiAuth } from "@/lib/api-utils";
import { createAdminClient } from "@/lib/supabase/admin";

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  campusId: z.string().trim().max(40).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth({ requireAdmin: true });
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(
    request,
    profileSchema,
    "Invalid profile data."
  );
  if (parsed.errorResponse) return parsed.errorResponse;

  const admin = createAdminClient();
  const { error } = await admin.from("profiles").upsert(
    {
      id: auth.user.id,
      email: auth.user.email ?? "",
      full_name: parsed.data.fullName,
      campus_id: parsed.data.campusId || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    return jsonError("Failed to save student profile.", 500);
  }

  return NextResponse.json({ ok: true });
}
