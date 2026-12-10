import { GoogleGenAI, Type } from "@google/genai";
import { EMBEDDING_DIMENSIONS } from "./constants";
import { isGeminiConfigured } from "./env";
import type { AiAttributes, ItemType, VerificationQuestion } from "./types";
import {
  aiAttributesSchema,
  aiMatchEvaluationResponseSchema,
  aiVerificationEvaluationSchema,
  aiVerificationQuestionsSchema,
  embeddingVectorSchema,
} from "./validation";

const FLASH_MODEL = "gemini-3.5-flash-lite";
const EMBEDDING_MODEL = "gemini-embedding-001";

/**
 * Instantiates a GoogleGenAI client when GEMINI_API_KEY is configured.
 */
function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) {
    return null;
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
}

/**
 * Strips optional Markdown code fences and parses a JSON string from Gemini.
 */
function parseJsonSafely(rawText: string | undefined): unknown {
  if (!rawText) {
    throw new Error("Empty response from Gemini.");
  }
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(cleaned);
}

/**
 * Analyzes an item photograph + ONLY non-confidential metadata using Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`).
 * NEVER pass confidential ownership details to this function.
 */
export async function analyzeItemImage(params: {
  imageBuffer: Buffer;
  mimeType: string;
  title: string;
  category: string;
  description: string;
}): Promise<{ attributes: AiAttributes | null; error?: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      attributes: null,
      error: "GEMINI_API_KEY is not configured. Image analysis skipped.",
    };
  }

  try {
    const base64Image = params.imageBuffer.toString("base64");
    const prompt = [
      "You are analyzing a campus lost-and-found item photograph.",
      "Use ONLY the visible image and the provided general public description below.",
      "Do NOT invent unseen details. If brand or material is unclear, return null.",
      `Item Title: ${params.title}`,
      `Category: ${params.category}`,
      `General Description: ${params.description}`,
      "Extract structured visible attributes as JSON.",
    ].join("\n");

    const response = await ai.models.generateContent({
      model: FLASH_MODEL,
      contents: [
        {
          inlineData: {
            data: base64Image,
            mimeType: params.mimeType,
          },
        },
        prompt,
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            mainColor: { type: Type.STRING },
            objectType: { type: Type.STRING },
            brand: { type: Type.STRING, nullable: true },
            material: { type: Type.STRING, nullable: true },
            shape: { type: Type.STRING, nullable: true },
            visibleMarkings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            visualSummary: { type: Type.STRING },
            otherCharacteristics: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            "mainColor",
            "objectType",
            "brand",
            "material",
            "shape",
            "visibleMarkings",
            "visualSummary",
            "otherCharacteristics",
          ],
        },
      },
    });

    const parsed = parseJsonSafely(response.text);
    const validated = aiAttributesSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        attributes: null,
        error: "Gemini returned an invalid image attribute structure.",
      };
    }

    return { attributes: validated.data };
  } catch (err) {
    return {
      attributes: null,
      error:
        err instanceof Error
          ? `Image analysis unavailable: ${err.message}`
          : "Image analysis unavailable.",
    };
  }
}

/**
 * Generates a 1536-dimensional embedding from non-confidential item data using gemini-embedding-001.
 * Never fabricates an embedding on failure.
 */
export async function generateItemEmbedding(params: {
  title: string;
  category: string;
  description: string;
  campusZone: string;
  aiAttributes: AiAttributes | null;
}): Promise<{
  embedding: number[] | null;
  status: "ready" | "unavailable";
  error?: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      embedding: null,
      status: "unavailable",
      error: "GEMINI_API_KEY is not configured; matching is unavailable.",
    };
  }

  const attrLines = params.aiAttributes
    ? [
        `Main color: ${params.aiAttributes.mainColor}`,
        `Object type: ${params.aiAttributes.objectType}`,
        params.aiAttributes.brand ? `Brand: ${params.aiAttributes.brand}` : "",
        params.aiAttributes.material
          ? `Material: ${params.aiAttributes.material}`
          : "",
        params.aiAttributes.shape ? `Shape: ${params.aiAttributes.shape}` : "",
        params.aiAttributes.visibleMarkings.length > 0
          ? `Visible markings: ${params.aiAttributes.visibleMarkings.join(", ")}`
          : "",
        `Visual summary: ${params.aiAttributes.visualSummary}`,
        params.aiAttributes.otherCharacteristics.length > 0
          ? `Other visual traits: ${params.aiAttributes.otherCharacteristics.join(", ")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "Visual attributes: Not available";

  const text = [
    `Title: ${params.title}`,
    `Category: ${params.category}`,
    `Campus Zone: ${params.campusZone}`,
    `Description: ${params.description}`,
    attrLines,
  ].join("\n");

  try {
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: text,
      config: {
        outputDimensionality: EMBEDDING_DIMENSIONS,
      },
    });

    const values = response.embeddings?.[0]?.values;
    const validated = embeddingVectorSchema.safeParse(values);
    if (!validated.success) {
      return {
        embedding: null,
        status: "unavailable",
        error: `Embedding dimension validation failed (expected ${EMBEDDING_DIMENSIONS}).`,
      };
    }

    return {
      embedding: validated.data,
      status: "ready",
    };
  } catch (err) {
    return {
      embedding: null,
      status: "unavailable",
      error:
        err instanceof Error
          ? `Embedding generation failed: ${err.message}`
          : "Embedding generation failed.",
    };
  }
}

export interface MatchCandidateInput {
  id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  campus_zone: string;
  event_at: string;
  ai_attributes: AiAttributes | null;
  vector_similarity: number;
}

/**
 * Evaluates opposite-type candidate items using Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) structured JSON output.
 * Never receives confidential ownership details.
 */
export async function evaluateMatchCandidates(params: {
  sourceItem: {
    id: string;
    type: ItemType;
    title: string;
    category: string;
    description: string;
    campus_zone: string;
    event_at: string;
    ai_attributes: AiAttributes | null;
  };
  candidates: MatchCandidateInput[];
}): Promise<{
  evaluations: { candidateId: string; score: number; explanation: string }[];
  error?: string;
}> {
  if (params.candidates.length === 0) {
    return { evaluations: [] };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      evaluations: [],
      error: "GEMINI_API_KEY is not configured.",
    };
  }

  try {
    const prompt = [
      "You are an AI matching evaluator for a university Campus Lost & Found platform.",
      "Compare the SOURCE item against each CANDIDATE item from the opposite report type (lost vs found).",
      "Consider title, category, description, visible AI attributes (color, brand, object type, markings), campus zone, and event date/time.",
      "Be realistic and conservative: different object types (e.g., keys vs laptop) or clearly incompatible colors/brands must score below 0.35.",
      "Only strong likely matches should score >= 0.70.",
      "Return a score between 0 and 1 and a clear, concise 1-2 sentence explanation for every candidate.",
      "",
      `SOURCE ITEM:\n${JSON.stringify(params.sourceItem)}`,
      "",
      `CANDIDATES:\n${JSON.stringify(params.candidates)}`,
    ].join("\n");

    const response = await ai.models.generateContent({
      model: FLASH_MODEL,
      contents: prompt,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            evaluations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  candidateId: { type: Type.STRING },
                  score: { type: Type.NUMBER },
                  explanation: { type: Type.STRING },
                },
                required: ["candidateId", "score", "explanation"],
              },
            },
          },
          required: ["evaluations"],
        },
      },
    });

    const parsed = parseJsonSafely(response.text);
    const validated = aiMatchEvaluationResponseSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        evaluations: [],
        error: "Gemini returned an invalid match evaluation payload.",
      };
    }

    const allowedIds = new Set(params.candidates.map((c) => c.id));
    return {
      evaluations: validated.data.evaluations.filter((e) =>
        allowedIds.has(e.candidateId)
      ),
    };
  } catch (err) {
    return {
      evaluations: [],
      error:
        err instanceof Error
          ? `Match evaluation failed: ${err.message}`
          : "Match evaluation failed.",
    };
  }
}

/**
 * Generates EXACTLY 3 private ownership verification questions strictly from the lost item's confidential details.
 * Never reveal or hint at the answers in the questions.
 */
export async function generateVerificationQuestions(params: {
  lostItemTitle: string;
  lostItemCategory: string;
  lostItemDescription: string;
  confidentialDetails: string;
}): Promise<{ questions: VerificationQuestion[] | null; error?: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      questions: null,
      error: "GEMINI_API_KEY is not configured.",
    };
  }

  try {
    const prompt = [
      "You are generating private ownership verification questions for a university Lost & Found claim.",
      "Generate EXACTLY 3 specific questions strictly based on the lost item's CONFIDENTIAL DETAILS below.",
      "CRITICAL SECURITY RULES:",
      "1. NEVER reveal, quote, paraphrase, or hint at the correct answers inside the questions.",
      "2. Ask open-ended specific questions (not trivial yes/no questions) that only the real owner would know.",
      "3. Assign question IDs 'q1', 'q2', 'q3'.",
      "",
      `Item Title: ${params.lostItemTitle}`,
      `Category: ${params.lostItemCategory}`,
      `Public Description: ${params.lostItemDescription}`,
      `CONFIDENTIAL DETAILS (SECRET - DO NOT LEAK IN QUESTIONS): ${params.confidentialDetails}`,
    ].join("\n");

    const response = await ai.models.generateContent({
      model: FLASH_MODEL,
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  question: { type: Type.STRING },
                },
                required: ["id", "question"],
              },
            },
          },
          required: ["questions"],
        },
      },
    });

    const parsed = parseJsonSafely(response.text);
    const validated = aiVerificationQuestionsSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        questions: null,
        error: "Gemini failed to generate exactly 3 valid verification questions.",
      };
    }

    return {
      questions: validated.data.questions.map((q, idx) => ({
        id: `q${idx + 1}`,
        question: q.question,
      })),
    };
  } catch (err) {
    return {
      questions: null,
      error:
        err instanceof Error
          ? `Failed to generate questions: ${err.message}`
          : "Failed to generate questions.",
    };
  }
}

/**
 * Evaluates a claimant's verification answers conservatively against the server-side confidential details.
 */
export async function evaluateVerificationAnswers(params: {
  confidentialDetails: string;
  questions: VerificationQuestion[];
  answers: { questionId: string; answer: string }[];
}): Promise<{
  evaluation: {
    verdict: "approved" | "rejected" | "needs_review";
    confidence: number;
    internalExplanation: string;
  } | null;
  error?: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      evaluation: null,
      error: "GEMINI_API_KEY is not configured.",
    };
  }

  try {
    const qaPairs = params.questions.map((q) => {
      const found = params.answers.find((a) => a.questionId === q.id);
      return {
        questionId: q.id,
        question: q.question,
        claimantAnswer: found?.answer ?? "",
      };
    });

    const prompt = [
      "You are evaluating a student's ownership verification answers for a campus Lost & Found claim.",
      "Compare the claimant's answers strictly against the CONFIDENTIAL OWNERSHIP DETAILS.",
      "CONSERVATIVE EVALUATION POLICY:",
      "- Only return verdict 'approved' with confidence >= 0.75 if the answers clearly and specifically match the confidential details.",
      "- If answers are vague, generic, guessed, partially contradicting, or incomplete, return 'rejected' or 'needs_review' with confidence < 0.75.",
      "- Do NOT approve ambiguous or low-confidence responses.",
      "- Provide a brief internal explanation (for audit logs only).",
      "",
      `CONFIDENTIAL OWNERSHIP DETAILS: ${params.confidentialDetails}`,
      "",
      `QUESTIONS AND CLAIMANT ANSWERS:\n${JSON.stringify(qaPairs)}`,
    ].join("\n");

    const response = await ai.models.generateContent({
      model: FLASH_MODEL,
      contents: prompt,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdict: {
              type: Type.STRING,
              enum: ["approved", "rejected", "needs_review"],
            },
            confidence: { type: Type.NUMBER },
            internalExplanation: { type: Type.STRING },
          },
          required: ["verdict", "confidence", "internalExplanation"],
        },
      },
    });

    const parsed = parseJsonSafely(response.text);
    const validated = aiVerificationEvaluationSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        evaluation: null,
        error: "Gemini returned an invalid verification evaluation format.",
      };
    }

    return { evaluation: validated.data };
  } catch (err) {
    return {
      evaluation: null,
      error:
        err instanceof Error
          ? `Answer evaluation failed: ${err.message}`
          : "Answer evaluation failed.",
    };
  }
}
