import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

type AuthSuccess = {
  user: User;
  supabase: ServerSupabaseClient;
  errorResponse: null;
};

type AuthFailure = {
  user: null;
  supabase: null;
  errorResponse: NextResponse;
};

/**
 * Builds a consistent JSON error response for API route handlers.
 */
export function jsonError(
  message: string,
  status: number,
  extra?: Record<string, unknown>
): NextResponse {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/**
 * Verifies required Supabase configuration and authenticates the current user.
 * Returns a ready-to-return NextResponse when unconfigured or unauthorized.
 */
export async function requireApiAuth(options?: {
  requireAdmin?: boolean;
}): Promise<AuthSuccess | AuthFailure> {
  const configured = options?.requireAdmin
    ? isSupabaseConfigured() && isSupabaseAdminConfigured()
    : isSupabaseConfigured();

  if (!configured) {
    return {
      user: null,
      supabase: null,
      errorResponse: jsonError("Supabase is not configured.", 503),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      user: null,
      supabase: null,
      errorResponse: jsonError("Unauthorized", 401),
    };
  }

  return { user, supabase, errorResponse: null };
}

/**
 * Parses a JSON request body and validates it against a Zod schema.
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  invalidInputMessage = "Invalid request body."
): Promise<
  { data: T; errorResponse: null } | { data: null; errorResponse: NextResponse }
> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      data: null,
      errorResponse: jsonError("Invalid JSON body.", 400),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      data: null,
      errorResponse: jsonError(
        parsed.error.issues[0]?.message || invalidInputMessage,
        400
      ),
    };
  }

  return { data: parsed.data, errorResponse: null };
}
