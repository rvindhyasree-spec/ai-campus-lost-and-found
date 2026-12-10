import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS, MAX_IMAGE_SIZE_BYTES } from "@/lib/constants";
import {
  aiAttributesSchema,
  aiMatchEvaluationResponseSchema,
  aiVerificationEvaluationSchema,
  aiVerificationQuestionsSchema,
  embeddingVectorSchema,
  pickupHandoffSchema,
  reportItemSchema,
  submitVerificationAnswersSchema,
  validateImageFile,
} from "@/lib/validation";

describe("Input and AI output validation schemas", () => {
  it("validates lost and found item report payloads", () => {
    const valid = reportItemSchema.safeParse({
      type: "lost",
      title: "Space Gray MacBook Air",
      category: "Electronics",
      description: "Left on second floor quiet desk near window.",
      campusZone: "Main Library",
      eventAt: new Date().toISOString(),
      confidentialDetails: "Sticker of a Saturn V rocket on bottom case.",
    });
    expect(valid.success).toBe(true);

    const invalidShortSecret = reportItemSchema.safeParse({
      type: "lost",
      title: "Space Gray MacBook Air",
      category: "Electronics",
      description: "Left on second floor quiet desk near window.",
      campusZone: "Main Library",
      eventAt: new Date().toISOString(),
      confidentialDetails: "tiny",
    });
    expect(invalidShortSecret.success).toBe(false);

    const invalidZone = reportItemSchema.safeParse({
      type: "found",
      title: "Keys on lanyard",
      category: "Keys & Access Badges",
      description: "Found near bike rack by entrance.",
      campusZone: "Off Campus Mall",
      eventAt: new Date().toISOString(),
      confidentialDetails: "Two brass keys and a blue gym fob.",
    });
    expect(invalidZone.success).toBe(false);
  });

  it("validates image file presence, MIME type, and size limit", () => {
    expect(validateImageFile(null)).toMatch(/required/i);

    const badMime = new File(["hello"], "doc.txt", { type: "text/plain" });
    expect(validateImageFile(badMime)).toMatch(/JPEG, PNG, or WebP/i);

    const oversized = new File(
      [new Uint8Array(MAX_IMAGE_SIZE_BYTES + 1)],
      "big.png",
      { type: "image/png" }
    );
    expect(validateImageFile(oversized)).toMatch(/5 MB/i);

    const validImg = new File([new Uint8Array(1024)], "photo.webp", {
      type: "image/webp",
    });
    expect(validateImageFile(validImg)).toBeNull();
  });

  it("validates Gemini structured outputs and 1536-dim embeddings", () => {
    expect(
      aiAttributesSchema.safeParse({
        mainColor: "Navy Blue",
        objectType: "Water Bottle",
        brand: "Hydro Flask",
        material: "Stainless Steel",
        shape: "Cylindrical",
        visibleMarkings: ["White logo"],
        visualSummary: "Navy insulated bottle with black loop cap.",
        otherCharacteristics: ["Dent near base"],
      }).success
    ).toBe(true);

    expect(
      aiMatchEvaluationResponseSchema.safeParse({
        evaluations: [
          {
            candidateId: "11111111-1111-4111-8111-111111111111",
            score: 0.88,
            explanation: "Both items are navy Hydro Flask bottles near Library.",
          },
        ],
      }).success
    ).toBe(true);

    expect(
      aiMatchEvaluationResponseSchema.safeParse({
        evaluations: [
          {
            candidateId: "not-a-uuid",
            score: 1.4,
            explanation: "Bad score and id",
          },
        ],
      }).success
    ).toBe(false);

    expect(
      aiVerificationQuestionsSchema.safeParse({
        questions: [
          { id: "q1", question: "What initials are engraved on the base?" },
          { id: "q2", question: "What sticker is inside the lid?" },
          { id: "q3", question: "What color is the silicone boot?" },
        ],
      }).success
    ).toBe(true);

    expect(
      aiVerificationQuestionsSchema.safeParse({
        questions: [{ id: "q1", question: "Only one question?" }],
      }).success
    ).toBe(false);

    expect(
      aiVerificationEvaluationSchema.safeParse({
        verdict: "approved",
        confidence: 0.92,
        internalExplanation: "Exact match on engraving and sticker.",
      }).success
    ).toBe(true);

    expect(
      embeddingVectorSchema.safeParse(new Array(EMBEDDING_DIMENSIONS).fill(0.1))
        .success
    ).toBe(true);
    expect(
      embeddingVectorSchema.safeParse(new Array(768).fill(0.1)).success
    ).toBe(false);
    expect(
      embeddingVectorSchema.safeParse(
        new Array(EMBEDDING_DIMENSIONS).fill(Number.NaN)
      ).success
    ).toBe(false);
  });

  it("validates verification answer submission and 6-char pickup code", () => {
    expect(
      submitVerificationAnswersSchema.safeParse({
        matchId: "11111111-1111-4111-8111-111111111111",
        answers: [
          { questionId: "q1", answer: "A.R." },
          { questionId: "q2", answer: "Robotics club" },
          { questionId: "q3", answer: "Teal" },
        ],
      }).success
    ).toBe(true);

    expect(
      pickupHandoffSchema.safeParse({ pickupCode: "ab34xy" }).data?.pickupCode
    ).toBe("AB34XY");

    expect(pickupHandoffSchema.safeParse({ pickupCode: "AB-345" }).success).toBe(
      false
    );
  });
});
