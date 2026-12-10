import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/env";

const BUCKET_NAME = "item-images";
const SIGNED_URL_TTL_SECONDS = 60 * 15; // 15 minutes

/**
 * Generates short-lived signed URLs for private item images using the server-side admin client.
 * Call ONLY after authenticating/authorizing the requesting user on the server.
 */
export async function createSignedImageUrls(
  paths: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const urlMap = new Map<string, string>();
  const uniquePaths = Array.from(
    new Set(paths.filter((p): p is string => Boolean(p && p.trim())))
  );

  if (uniquePaths.length === 0 || !isSupabaseAdminConfigured()) {
    return urlMap;
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.storage
      .from(BUCKET_NAME)
      .createSignedUrls(uniquePaths, SIGNED_URL_TTL_SECONDS);

    if (error || !data) {
      return urlMap;
    }

    for (const entry of data) {
      if (entry.path && entry.signedUrl) {
        urlMap.set(entry.path, entry.signedUrl);
      }
    }
  } catch {
    // Gracefully return empty map if storage signing fails
  }

  return urlMap;
}

export async function createSignedImageUrl(
  path: string | null | undefined
): Promise<string | null> {
  if (!path) return null;
  const map = await createSignedImageUrls([path]);
  return map.get(path) ?? null;
}
