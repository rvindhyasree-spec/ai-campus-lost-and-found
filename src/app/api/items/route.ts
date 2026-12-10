import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { CAMPUS_ZONES, ITEM_CATEGORIES } from "@/lib/constants";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import { analyzeItemImage, generateItemEmbedding } from "@/lib/gemini";
import { runMatchingForItem, type RunMatchingResult } from "@/lib/matching";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createSignedImageUrls } from "@/lib/supabase/storage";
import { reportItemSchema, validateImageFile } from "@/lib/validation";

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const browseQuerySchema = z.object({
  type: z.enum(["lost", "found"]).optional(),
  category: z.enum(["all", ...ITEM_CATEGORIES]).optional(),
  campusZone: z.enum(["all", ...CAMPUS_ZONES]).optional(),
  search: z.string().trim().max(120).optional(),
  mine: z.enum(["true", "false"]).optional(),
});

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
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
  const parsedQuery = browseQuerySchema.safeParse({
    type: searchParams.get("type") || undefined,
    category: searchParams.get("category") || undefined,
    campusZone: searchParams.get("campusZone") || undefined,
    search: searchParams.get("search") || undefined,
    mine: searchParams.get("mine") || undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: parsedQuery.error.issues[0]?.message || "Invalid query parameters." },
      { status: 400 }
    );
  }

  const { type, category, campusZone, search, mine } = parsedQuery.data;
  const mineOnly = mine === "true";

  let query = supabase
    .from("items")
    .select(
      "id, user_id, type, title, category, description, campus_zone, event_at, image_path, ai_attributes, embedding_status, status, created_at, updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(60);

  if (mineOnly) {
    query = query.eq("user_id", user.id);
  } else {
    query = query.neq("status", "closed");
  }

  if (type === "lost" || type === "found") {
    query = query.eq("type", type);
  }
  if (category && category !== "all") {
    query = query.eq("category", category);
  }
  if (campusZone && campusZone !== "all") {
    query = query.eq("campus_zone", campusZone);
  }
  if (search) {
    const escaped = search.replace(/[%_,()]/g, " ");
    query = query.or(
      `title.ilike.%${escaped}%,description.ilike.%${escaped}%`
    );
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: "Failed to load items." },
      { status: 500 }
    );
  }

  const items = data ?? [];
  const signedUrls = await createSignedImageUrls(
    items.map((item) => item.image_path)
  );

  const hydrated = items.map((item) => ({
    ...item,
    signed_image_url: item.image_path
      ? signedUrls.get(item.image_path) ?? null
      : null,
  }));

  return NextResponse.json({ items: hydrated });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured() || !isSupabaseAdminConfigured()) {
    return NextResponse.json(
      {
        error:
          "Supabase credentials are missing. Configure .env.local to submit reports.",
      },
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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data." },
      { status: 400 }
    );
  }

  const rawPayload = {
    type: String(formData.get("type") ?? ""),
    title: String(formData.get("title") ?? ""),
    category: String(formData.get("category") ?? ""),
    description: String(formData.get("description") ?? ""),
    campusZone: String(formData.get("campusZone") ?? ""),
    eventAt: String(formData.get("eventAt") ?? ""),
    confidentialDetails: String(formData.get("confidentialDetails") ?? ""),
  };

  const parsed = reportItemSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || "Invalid item report input.",
      },
      { status: 400 }
    );
  }

  const fileEntry = formData.get("image");
  const imageFile = fileEntry instanceof File ? fileEntry : null;
  const imageError = validateImageFile(imageFile);
  if (imageError || !imageFile) {
    return NextResponse.json(
      { error: imageError || "Valid image file is required." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const itemId = crypto.randomUUID();
  const ext = EXTENSION_BY_MIME[imageFile.type] || "jpg";
  const imagePath = `${user.id}/${itemId}.${ext}`;
  const imageBuffer = Buffer.from(await imageFile.arrayBuffer());

  // 1. Upload photograph to private Supabase Storage bucket
  const { error: uploadError } = await admin.storage
    .from("item-images")
    .upload(imagePath, imageBuffer, {
      contentType: imageFile.type,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Image upload failed: ${uploadError.message}` },
      { status: 500 }
    );
  }

  // 2. Analyze photograph with Gemini using ONLY non-confidential data
  const imageAnalysis = await analyzeItemImage({
    imageBuffer,
    mimeType: imageFile.type,
    title: parsed.data.title,
    category: parsed.data.category,
    description: parsed.data.description,
  });

  // 3. Generate 1536-dim embedding from non-confidential data + AI attributes
  const embeddingResult = await generateItemEmbedding({
    title: parsed.data.title,
    category: parsed.data.category,
    description: parsed.data.description,
    campusZone: parsed.data.campusZone,
    aiAttributes: imageAnalysis.attributes,
  });

  const vectorLiteral = embeddingResult.embedding
    ? `[${embeddingResult.embedding.join(",")}]`
    : null;

  // 4. Insert public/non-confidential item record
  const { error: itemInsertError } = await admin.from("items").insert({
    id: itemId,
    user_id: user.id,
    type: parsed.data.type,
    title: parsed.data.title,
    category: parsed.data.category,
    description: parsed.data.description,
    campus_zone: parsed.data.campusZone,
    event_at: new Date(parsed.data.eventAt).toISOString(),
    image_path: imagePath,
    ai_attributes: imageAnalysis.attributes,
    embedding: vectorLiteral,
    embedding_status: embeddingResult.status,
    status: "open",
  });

  if (itemInsertError) {
    await admin.storage.from("item-images").remove([imagePath]);
    return NextResponse.json(
      { error: `Failed to save item report: ${itemInsertError.message}` },
      { status: 500 }
    );
  }

  // 5. Store confidential ownership details in strictly isolated item_secrets table
  const { error: secretInsertError } = await admin.from("item_secrets").insert({
    item_id: itemId,
    user_id: user.id,
    confidential_details: parsed.data.confidentialDetails,
  });

  if (secretInsertError) {
    await admin.from("items").delete().eq("id", itemId);
    await admin.storage.from("item-images").remove([imagePath]);
    return NextResponse.json(
      { error: "Failed to securely store confidential ownership details." },
      { status: 500 }
    );
  }

  // 6. Trigger AI matching engine automatically
  let matchingSummary: RunMatchingResult = {
    matchedCount: 0,
    candidatesEvaluated: 0,
    createdMatchIds: [],
  };

  try {
    matchingSummary = await runMatchingForItem(itemId);
  } catch (err) {
    matchingSummary.warning =
      err instanceof Error
        ? err.message
        : "Automatic matching could not complete right now.";
  }

  const warnings = [
    imageAnalysis.error,
    embeddingResult.error,
    matchingSummary.warning,
  ].filter(Boolean);

  return NextResponse.json(
    {
      item: {
        id: itemId,
        type: parsed.data.type,
        title: parsed.data.title,
        category: parsed.data.category,
        campus_zone: parsed.data.campusZone,
        ai_attributes: imageAnalysis.attributes,
        embedding_status: embeddingResult.status,
      },
      matching: {
        matchedCount: matchingSummary.matchedCount,
        candidatesEvaluated: matchingSummary.candidatesEvaluated,
        createdMatchIds: matchingSummary.createdMatchIds,
      },
      warnings,
    },
    { status: 201 }
  );
}
