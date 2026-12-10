import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockEvaluateMatchCandidates = vi.fn();

vi.mock("@/lib/env", () => ({
  isSupabaseAdminConfigured: () => true,
  isGeminiConfigured: () => true,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: mockFrom,
    rpc: mockRpc,
  }),
}));

vi.mock("@/lib/gemini", () => ({
  evaluateMatchCandidates: (...args: unknown[]) =>
    mockEvaluateMatchCandidates(...args),
}));

import { runMatchingForItem } from "@/lib/matching";

describe("runMatchingForItem integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips matching gracefully when embedding is unavailable", async () => {
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: "lost-1",
              user_id: "user-a",
              type: "lost",
              title: "Black Backpack",
              category: "Bags & Backpacks",
              description: "Lost in Union",
              campus_zone: "Student Union",
              event_at: "2026-12-10T08:00:00Z",
              ai_attributes: null,
              embedding_status: "unavailable",
              status: "open",
            },
            error: null,
          }),
        }),
      }),
    });

    const result = await runMatchingForItem("lost-1");
    expect(result.matchedCount).toBe(0);
    expect(result.warning).toMatch(/embedding could not be generated/i);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockEvaluateMatchCandidates).not.toHaveBeenCalled();
  });

  it("creates credible matches (>= 0.70), skips low scores & duplicates, updates items, and notifies both users", async () => {
    const insertedMatches: unknown[] = [];
    const insertedNotifications: unknown[] = [];
    const updatedItemIds: unknown[] = [];

    mockFrom.mockImplementation((table: string) => {
      if (table === "items") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: "lost-1",
                  user_id: "user-lost",
                  type: "lost",
                  title: "Navy Hydro Flask",
                  category: "Water Bottles & Gear",
                  description: "32oz bottle left in library",
                  campus_zone: "Main Library",
                  event_at: "2026-12-10T08:00:00Z",
                  ai_attributes: null,
                  embedding_status: "ready",
                  status: "open",
                },
                error: null,
              }),
            }),
          }),
          update: (payload: unknown) => ({
            in: (_col: string, ids: string[]) => ({
              eq: async () => {
                updatedItemIds.push({ payload, ids });
                return { error: null };
              },
            }),
          }),
        };
      }

      if (table === "matches") {
        return {
          select: () => ({
            eq: (_c1: string, lostId: string) => ({
              eq: (_c2: string, foundId: string) => ({
                maybeSingle: async () => ({
                  data:
                    lostId === "lost-1" && foundId === "found-dup"
                      ? { id: "existing-match" }
                      : null,
                }),
              }),
            }),
          }),
          insert: (row: unknown) => {
            insertedMatches.push(row);
            return {
              select: () => ({
                single: async () => ({
                  data: { id: "new-match-1" },
                  error: null,
                }),
              }),
            };
          },
        };
      }

      if (table === "notifications") {
        return {
          insert: async (rows: unknown[]) => {
            insertedNotifications.push(...rows);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    mockRpc.mockResolvedValue({
      data: [
        // Same-type should be filtered out defensively
        {
          id: "lost-other",
          user_id: "user-x",
          type: "lost",
          title: "Same type bottle",
          category: "Water Bottles & Gear",
          description: "Should not compare lost to lost",
          campus_zone: "Main Library",
          event_at: "2026-12-10T08:00:00Z",
          ai_attributes: null,
          status: "open",
          vector_similarity: 0.99,
        },
        // Valid opposite-type strong candidate
        {
          id: "found-1",
          user_id: "user-found",
          type: "found",
          title: "Blue Insulated Bottle",
          category: "Water Bottles & Gear",
          description: "Found near 2nd floor desks",
          campus_zone: "Main Library",
          event_at: "2026-12-10T09:00:00Z",
          ai_attributes: null,
          status: "open",
          vector_similarity: 0.92,
        },
        // Valid opposite-type weak candidate (< 0.70)
        {
          id: "found-weak",
          user_id: "user-found-2",
          type: "found",
          title: "Red Mug",
          category: "Water Bottles & Gear",
          description: "Found in dining hall",
          campus_zone: "Dining Commons",
          event_at: "2026-12-10T09:00:00Z",
          ai_attributes: null,
          status: "open",
          vector_similarity: 0.6,
        },
        // Duplicate candidate
        {
          id: "found-dup",
          user_id: "user-found-3",
          type: "found",
          title: "Navy Bottle",
          category: "Water Bottles & Gear",
          description: "Already matched earlier",
          campus_zone: "Main Library",
          event_at: "2026-12-10T09:30:00Z",
          ai_attributes: null,
          status: "open",
          vector_similarity: 0.9,
        },
      ],
      error: null,
    });

    mockEvaluateMatchCandidates.mockResolvedValue({
      evaluations: [
        {
          candidateId: "found-1",
          score: 0.89,
          explanation: "Matches color, bottle type, and Main Library location.",
        },
        {
          candidateId: "found-weak",
          score: 0.42,
          explanation: "Different color and campus zone.",
        },
        {
          candidateId: "found-dup",
          score: 0.85,
          explanation: "Duplicate pair should not re-insert.",
        },
      ],
    });

    const result = await runMatchingForItem("lost-1");

    expect(result.candidatesEvaluated).toBe(3);
    expect(result.matchedCount).toBe(1);
    expect(result.createdMatchIds).toEqual(["new-match-1"]);
    expect(insertedMatches).toHaveLength(1);
    expect(insertedMatches[0]).toMatchObject({
      lost_item_id: "lost-1",
      found_item_id: "found-1",
      lost_user_id: "user-lost",
      found_user_id: "user-found",
      similarity_score: 0.89,
      status: "pending_verification",
    });
    expect(updatedItemIds).toHaveLength(1);
    expect(updatedItemIds[0]).toMatchObject({
      ids: ["lost-1", "found-1"],
    });
    expect(insertedNotifications).toHaveLength(2);
  });
});
