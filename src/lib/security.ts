import crypto from "crypto";

// Unambiguous uppercase alphanumeric alphabet (excludes 0/O, 1/I/L to prevent handoff typos)
const PICKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PICKUP_CODE_LENGTH = 6;

/**
 * Resolves the server-side HMAC secret used to hash and verify pickup codes.
 */
function getPickupSecret(): string {
  const configured =
    process.env.PICKUP_CODE_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!configured) {
    throw new Error(
      "PICKUP_CODE_SECRET (or SUPABASE_SERVICE_ROLE_KEY) must be configured on the server."
    );
  }
  return configured;
}

/**
 * Generates a cryptographically secure 6-character pickup code.
 */
export function generatePickupCode(): string {
  let code = "";
  for (let i = 0; i < PICKUP_CODE_LENGTH; i++) {
    const idx = crypto.randomInt(0, PICKUP_ALPHABET.length);
    code += PICKUP_ALPHABET[idx];
  }
  return code;
}

/**
 * Computes a salted HMAC-SHA256 digest bound to the matchId so pickup codes
 * cannot be checked across matches or reversed from the stored hash.
 */
export function hashPickupCode(matchId: string, rawCode: string): string {
  const normalized = rawCode.trim().toUpperCase();
  const secret = getPickupSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(`${matchId}:${normalized}`)
    .digest("hex");
}

/**
 * Constant-time comparison against the stored HMAC hash.
 */
export function verifyPickupCodeHash(
  matchId: string,
  submittedCode: string,
  storedHash: string
): boolean {
  const candidateHash = hashPickupCode(matchId, submittedCode);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
