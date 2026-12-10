import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import { runMatchingForItem } from "@/lib/matching";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const matchRequestSchema = z.object({
  itemId: z.string().uuid("Invalid item ID."),
});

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

  const parsed = matchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid item ID." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: item, error: itemError } = await admin
    .from("items")
    .select("id, user_id")
    .eq("id", parsed.data.itemId)
    .single();

  if (itemError || !item) {
    return NextResponse.json({ error: "Item not found." }, { status: 404 });
  }

  if (item.user_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const result = await runMatchingForItem(item.id);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to evaluate matches.",
      },
      { status: 500 }
    );
  }
}
