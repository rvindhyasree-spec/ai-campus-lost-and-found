import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPickupCode } from "@/lib/security";

const mockAuthGetUser = vi.fn();
const mockAdminFrom = vi.fn();
const mockEvaluateVerificationAnswers = vi.fn();
const mockGenerateVerificationQuestions = vi.fn();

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
    from: mockAdminFrom,
  }),
}));

vi.mock("@/lib/supabase/storage", () => ({
  createSignedImageUrls: async () => new Map(),
}));

vi.mock("@/lib/gemini", () => ({
  generateVerificationQuestions: (...args: unknown[]) =>
    mockGenerateVerificationQuestions(...args),
  evaluateVerificationAnswers: (...args: unknown[]) =>
    mockEvaluateVerificationAnswers(...args),
}));

import { POST as submitVerification } from "@/app/api/verification/route";
import { POST as submitHandoff } from "@/app/api/matches/[matchId]/handoff/route";

const MATCH_ID = "11111111-1111-4111-8111-111111111111";
const LOST_ITEM_ID = "22222222-2222-4222-8222-222222222222";
const FOUND_ITEM_ID = "33333333-3333-4333-8333-333333333333";

describe("Verification scoring & pickup handoff integration", () => {
  const originalSecret = process.env.PICKUP_CODE_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PICKUP_CODE_SECRET = "vitest-secret-at-least-32-chars-long";
  });

  afterEach(() => {
    process.env.PICKUP_CODE_SECRET = originalSecret;
  });

  it("blocks finder or non-owner from submitting verification answers (403)", async () => {
    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: "user-finder" } },
    });

    mockAdminFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: MATCH_ID,
              lost_item_id: LOST_ITEM_ID,
              found_item_id: FOUND_ITEM_ID,
              lost_user_id: "user-owner",
              found_user_id: "user-finder",
              status: "pending_verification",
              verification_questions: [
                { id: "q1", question: "Q1?" },
                { id: "q2", question: "Q2?" },
                { id: "q3", question: "Q3?" },
              ],
              verification_attempts: 0,
              max_verification_attempts: 3,
            },
            error: null,
          }),
        }),
      }),
    });

    const req = new Request("http://localhost/api/verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        matchId: MATCH_ID,
        answers: [
          { questionId: "q1", answer: "a1" },
          { questionId: "q2", answer: "a2" },
          { questionId: "q3", answer: "a3" },
        ],
      }),
    });

    const res = await submitVerification(req);
    expect(res.status).toBe(403);
  });

  it("rejects low-confidence quiz answers even if verdict is approved (< 0.75 threshold)", async () => {
    const matchUpdates: unknown[] = [];

    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: "user-owner" } },
    });

    mockAdminFrom.mockImplementation((table: string) => {
      if (table === "matches") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: MATCH_ID,
                  lost_item_id: LOST_ITEM_ID,
                  found_item_id: FOUND_ITEM_ID,
                  lost_user_id: "user-owner",
                  found_user_id: "user-finder",
                  status: "pending_verification",
                  verification_questions: [
                    { id: "q1", question: "Q1?" },
                    { id: "q2", question: "Q2?" },
                    { id: "q3", question: "Q3?" },
                  ],
                  verification_attempts: 0,
                  max_verification_attempts: 3,
                },
                error: null,
              }),
            }),
          }),
          update: (payload: unknown) => {
            matchUpdates.push(payload);
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          },
        };
      }
      if (table === "item_secrets") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: { confidential_details: "Initials A.R. inside lid." },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "verification_logs") {
        return {
          insert: async () => ({ error: null }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    mockEvaluateVerificationAnswers.mockResolvedValue({
      evaluation: {
        verdict: "approved",
        confidence: 0.65, // Below conservative 0.75 backend threshold!
        internalExplanation: "Too vague.",
      },
    });

    const req = new Request("http://localhost/api/verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        matchId: MATCH_ID,
        answers: [
          { questionId: "q1", answer: "maybe" },
          { questionId: "q2", answer: "unsure" },
          { questionId: "q3", answer: "blue" },
        ],
      }),
    });

    const res = await submitVerification(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.approved).toBe(false);
    expect(json.status).toBe("pending_verification");
    expect(json.remainingAttempts).toBe(2);
    expect(json.pickupCode).toBeUndefined();
    expect(matchUpdates[0]).toMatchObject({
      status: "pending_verification",
      verification_attempts: 1,
    });
  });

  it("approves high-confidence verification, stores only hashed pickup code, and completes handoff cleanly", async () => {
    let storedHash: string | null = null;
    const closedItems: string[] = [];
    const notificationsSent: unknown[] = [];

    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: "user-owner" } },
    });

    mockAdminFrom.mockImplementation((table: string) => {
      if (table === "matches") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: MATCH_ID,
                  lost_item_id: LOST_ITEM_ID,
                  found_item_id: FOUND_ITEM_ID,
                  lost_user_id: "user-owner",
                  found_user_id: "user-finder",
                  status: "pending_verification",
                  verification_questions: [
                    { id: "q1", question: "Q1?" },
                    { id: "q2", question: "Q2?" },
                    { id: "q3", question: "Q3?" },
                  ],
                  verification_attempts: 0,
                  max_verification_attempts: 3,
                },
                error: null,
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            storedHash = payload.pickup_code_hash as string;
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          },
        };
      }
      if (table === "item_secrets") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: { confidential_details: "Initials A.R. inside lid." },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "verification_logs") {
        return { insert: async () => ({ error: null }) };
      }
      if (table === "notifications") {
        return {
          insert: async (rows: unknown[]) => {
            notificationsSent.push(...rows);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    mockEvaluateVerificationAnswers.mockResolvedValue({
      evaluation: {
        verdict: "approved",
        confidence: 0.94,
        internalExplanation: "Exact match.",
      },
    });

    const verifyReq = new Request("http://localhost/api/verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        matchId: MATCH_ID,
        answers: [
          { questionId: "q1", answer: "A.R." },
          { questionId: "q2", answer: "Robotics sticker" },
          { questionId: "q3", answer: "Base dent" },
        ],
      }),
    });

    const verifyRes = await submitVerification(verifyReq);
    const verifyJson = await verifyRes.json();

    expect(verifyRes.status).toBe(200);
    expect(verifyJson.approved).toBe(true);
    expect(verifyJson.pickupCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(storedHash).toBeTruthy();
    expect(storedHash).not.toBe(verifyJson.pickupCode);
    expect(storedHash).toBe(hashPickupCode(MATCH_ID, verifyJson.pickupCode));

    // Now test handoff by authorized finder with the issued pickup code
    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: "user-finder" } },
    });

    let handoffMatchClosed = false;
    mockAdminFrom.mockImplementation((table: string) => {
      if (table === "matches") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: MATCH_ID,
                  lost_item_id: LOST_ITEM_ID,
                  found_item_id: FOUND_ITEM_ID,
                  lost_user_id: "user-owner",
                  found_user_id: "user-finder",
                  status: "approved",
                  pickup_code_hash: storedHash,
                  pickup_code_expires_at: new Date(
                    Date.now() + 60_000
                  ).toISOString(),
                  pickup_attempts: 0,
                  max_pickup_attempts: 5,
                  pickup_confirmed_at: null,
                },
                error: null,
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            if (payload.status === "closed" && payload.pickup_code_hash === null) {
              handoffMatchClosed = true;
            }
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          },
        };
      }
      if (table === "items") {
        return {
          update: () => ({
            in: async (_col: string, ids: string[]) => {
              closedItems.push(...ids);
              return { error: null };
            },
          }),
        };
      }
      if (table === "notifications") {
        return {
          insert: async (rows: unknown[]) => {
            notificationsSent.push(...rows);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const handoffReq = new Request(
      `http://localhost/api/matches/${MATCH_ID}/handoff`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pickupCode: verifyJson.pickupCode }),
      }
    );

    const handoffRes = await submitHandoff(handoffReq, {
      params: Promise.resolve({ matchId: MATCH_ID }),
    });
    const handoffJson = await handoffRes.json();

    expect(handoffRes.status).toBe(200);
    expect(handoffJson.ok).toBe(true);
    expect(handoffJson.status).toBe("closed");
    expect(handoffMatchClosed).toBe(true);
    expect(closedItems).toEqual([LOST_ITEM_ID, FOUND_ITEM_ID]);
    expect(notificationsSent.length).toBeGreaterThanOrEqual(4);
  });

  it("rejects expired pickup codes with 410 Gone", async () => {
    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: "user-finder" } },
    });

    mockAdminFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: MATCH_ID,
              lost_item_id: LOST_ITEM_ID,
              found_item_id: FOUND_ITEM_ID,
              lost_user_id: "user-owner",
              found_user_id: "user-finder",
              status: "approved",
              pickup_code_hash: hashPickupCode(MATCH_ID, "ABC234"),
              pickup_code_expires_at: new Date(
                Date.now() - 60_000
              ).toISOString(),
              pickup_attempts: 0,
              max_pickup_attempts: 5,
              pickup_confirmed_at: null,
            },
            error: null,
          }),
        }),
      }),
    });

    const req = new Request(
      `http://localhost/api/matches/${MATCH_ID}/handoff`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pickupCode: "ABC234" }),
      }
    );

    const res = await submitHandoff(req, {
      params: Promise.resolve({ matchId: MATCH_ID }),
    });
    expect(res.status).toBe(410);
  });
});
