import { z } from "zod";
import {
  ALLOWED_IMAGE_TYPES,
  CAMPUS_ZONES,
  EMBEDDING_DIMENSIONS,
  ITEM_CATEGORIES,
  MAX_IMAGE_SIZE_BYTES,
} from "./constants";

export const reportItemSchema = z.object({
  type: z.enum(["lost", "found"]),
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters.")
    .max(120, "Title must be 120 characters or fewer."),
  category: z.enum(ITEM_CATEGORIES, {
    errorMap: () => ({ message: "Please select a valid category." }),
  }),
  description: z
    .string()
    .trim()
    .min(10, "General description must be at least 10 characters.")
    .max(1500, "Description must be 1500 characters or fewer."),
  campusZone: z.enum(CAMPUS_ZONES, {
    errorMap: () => ({ message: "Please select a valid campus zone." }),
  }),
  eventAt: z
    .string()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: "Please provide a valid date and time.",
    }),
  confidentialDetails: z
    .string()
    .trim()
    .min(
      10,
      "Confidential ownership details must be at least 10 characters so verification questions can be generated."
    )
    .max(1500, "Confidential details must be 1500 characters or fewer."),
});

export function validateImageFile(file: File | null): string | null {
  if (!file || file.size === 0) {
    return "An item photograph is required.";
  }
  if (
    !ALLOWED_IMAGE_TYPES.includes(
      file.type as (typeof ALLOWED_IMAGE_TYPES)[number]
    )
  ) {
    return "Image must be a JPEG, PNG, or WebP file.";
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return "Image file size must be 5 MB or smaller.";
  }
  return null;
}

export const aiAttributesSchema = z.object({
  mainColor: z.string().trim().min(1).max(80),
  objectType: z.string().trim().min(1).max(100),
  brand: z.string().trim().max(80).nullable(),
  material: z.string().trim().max(80).nullable(),
  shape: z.string().trim().max(80).nullable(),
  visibleMarkings: z.array(z.string().trim().max(120)).max(10),
  visualSummary: z.string().trim().min(1).max(500),
  otherCharacteristics: z.array(z.string().trim().max(120)).max(10),
});

export const aiMatchEvaluationResponseSchema = z.object({
  evaluations: z.array(
    z.object({
      candidateId: z.string().uuid(),
      score: z.number().min(0).max(1),
      explanation: z.string().trim().min(5).max(400),
    })
  ),
});

export const aiVerificationQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(20),
        question: z.string().trim().min(8).max(300),
      })
    )
    .length(3),
});

export const aiVerificationEvaluationSchema = z.object({
  verdict: z.enum(["approved", "rejected", "needs_review"]),
  confidence: z.number().min(0).max(1),
  internalExplanation: z.string().trim().min(5).max(500),
});

export const submitVerificationAnswersSchema = z.object({
  matchId: z.string().uuid("Invalid match ID."),
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(20),
        answer: z
          .string()
          .trim()
          .min(1, "Please answer all three verification questions.")
          .max(600, "Answer is too long."),
      })
    )
    .length(3, "Exactly three answers are required."),
});

export const pickupHandoffSchema = z.object({
  pickupCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, "Pickup code must be exactly 6 characters."),
});

export const embeddingVectorSchema = z
  .array(z.number().finite())
  .length(EMBEDDING_DIMENSIONS);
