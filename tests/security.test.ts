import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  generatePickupCode,
  hashPickupCode,
  verifyPickupCodeHash,
} from "@/lib/security";

describe("Pickup code security helpers", () => {
  const originalPickupSecret = process.env.PICKUP_CODE_SECRET;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    process.env.PICKUP_CODE_SECRET = "vitest-pickup-secret-32-characters-long";
  });

  afterEach(() => {
    process.env.PICKUP_CODE_SECRET = originalPickupSecret;
    process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;
  });

  it("generates unique 6-character codes from unambiguous alphabet", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generatePickupCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
      codes.add(code);
    }
    expect(codes.size).toBeGreaterThan(45);
  });

  it("hashes pickup codes securely and never matches plaintext", () => {
    const matchId = "11111111-1111-4111-8111-111111111111";
    const code = generatePickupCode();
    const hash = hashPickupCode(matchId, code);

    expect(hash).not.toBe(code);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyPickupCodeHash(matchId, code, hash)).toBe(true);
    expect(verifyPickupCodeHash(matchId, `  ${code.toLowerCase()} `, hash)).toBe(
      true
    );
  });

  it("rejects tampered codes, cross-match codes, and malformed hashes", () => {
    const matchA = "11111111-1111-4111-8111-111111111111";
    const matchB = "22222222-2222-4222-8222-222222222222";
    const code = "ABC234";
    const hash = hashPickupCode(matchA, code);

    expect(verifyPickupCodeHash(matchA, "ABC235", hash)).toBe(false);
    expect(verifyPickupCodeHash(matchB, code, hash)).toBe(false);
    expect(verifyPickupCodeHash(matchA, code, "deadbeef")).toBe(false);
  });

  it("throws if neither PICKUP_CODE_SECRET nor SUPABASE_SERVICE_ROLE_KEY is set", () => {
    delete process.env.PICKUP_CODE_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    expect(() => hashPickupCode("match-id", "ABC234")).toThrow(
      /PICKUP_CODE_SECRET/
    );
  });
});
