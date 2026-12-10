import { beforeEach, describe, expect, it, vi } from "vitest";

const mockAuthGetUser = vi.fn();

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => true,
  isSupabaseAdminConfigured: () => true,
  isGeminiConfigured: () => true,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: mockAuthGetUser,
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({}),
  }),
}));

import { POST as postMatch } from "@/app/api/ai/match/route";
import { POST as postProfile } from "@/app/api/auth/profile/route";
import { GET as getItems } from "@/app/api/items/route";
import { POST as postPickupCode } from "@/app/api/matches/[matchId]/pickup-code/route";
import { POST as postNotificationsRead } from "@/app/api/notifications/read/route";

describe("API route input validation and auth guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated on protected routes", async () => {
    mockAuthGetUser.mockResolvedValue({ data: { user: null } });

    const matchRes = await postMatch(
      new Request("http://localhost/api/ai/match", {
        method: "POST",
        body: JSON.stringify({
          itemId: "11111111-1111-4111-8111-111111111111",
        }),
      })
    );
    expect(matchRes.status).toBe(401);

    const profileRes = await postProfile(
      new Request("http://localhost/api/auth/profile", {
        method: "POST",
        body: JSON.stringify({ fullName: "Alex Rivera" }),
      })
    );
    expect(profileRes.status).toBe(401);
  });

  it("returns 400 for invalid UUIDs and malformed payloads", async () => {
    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "user@edu" } },
    });

    const badMatchRes = await postMatch(
      new Request("http://localhost/api/ai/match", {
        method: "POST",
        body: JSON.stringify({ itemId: "not-a-uuid" }),
      })
    );
    expect(badMatchRes.status).toBe(400);

    const badProfileRes = await postProfile(
      new Request("http://localhost/api/auth/profile", {
        method: "POST",
        body: JSON.stringify({ fullName: "A" }),
      })
    );
    expect(badProfileRes.status).toBe(400);

    const badCodeMatchIdRes = await postPickupCode(
      new Request("http://localhost/api/matches/bad-id/pickup-code", {
        method: "POST",
      }),
      { params: Promise.resolve({ matchId: "bad-id" }) }
    );
    expect(badCodeMatchIdRes.status).toBe(400);

    const badItemsQueryRes = await getItems(
      new Request("http://localhost/api/items?type=stolen")
    );
    expect(badItemsQueryRes.status).toBe(400);

    const badNotificationJsonRes = await postNotificationsRead(
      new Request("http://localhost/api/notifications/read", {
        method: "POST",
        body: "{bad-json",
      })
    );
    expect(badNotificationJsonRes.status).toBe(400);
  });
});
