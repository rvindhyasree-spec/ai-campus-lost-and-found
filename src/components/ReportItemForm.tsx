"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Lock,
  Sparkles,
} from "lucide-react";
import {
  ALLOWED_IMAGE_TYPES,
  CAMPUS_ZONES,
  ITEM_CATEGORIES,
  MAX_IMAGE_SIZE_BYTES,
} from "@/lib/constants";
import type { AiAttributes, ItemType } from "@/lib/types";

interface ReportItemFormProps {
  type: ItemType;
}

interface SubmissionSuccess {
  item: {
    id: string;
    type: ItemType;
    title: string;
    category: string;
    campus_zone: string;
    ai_attributes: AiAttributes | null;
    embedding_status: string;
  };
  matching: {
    matchedCount: number;
    candidatesEvaluated: number;
    createdMatchIds: string[];
  };
  warnings: string[];
}

function getDefaultDateTimeLocal(): string {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

export function ReportItemForm({ type }: ReportItemFormProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [campusZone, setCampusZone] = useState<string>(CAMPUS_ZONES[0]);
  const [eventAt, setEventAt] = useState<string>(getDefaultDateTimeLocal);
  const [description, setDescription] = useState("");
  const [confidentialDetails, setConfidentialDetails] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionSuccess | null>(null);

  const isLost = type === "lost";

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setImageFile(null);
      setPreviewUrl(null);
      return;
    }

    if (
      !ALLOWED_IMAGE_TYPES.includes(
        file.type as (typeof ALLOWED_IMAGE_TYPES)[number]
      )
    ) {
      setError("Please select a JPEG, PNG, or WebP image.");
      return;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError("Image size must be 5 MB or smaller.");
      return;
    }

    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!imageFile) {
      setError("Please upload a clear photograph of the item.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("type", type);
      formData.append("title", title.trim());
      formData.append("category", category);
      formData.append("campusZone", campusZone);
      formData.append("eventAt", new Date(eventAt).toISOString());
      formData.append("description", description.trim());
      formData.append("confidentialDetails", confidentialDetails.trim());
      formData.append("image", imageFile);

      const res = await fetch("/api/items", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit item report.");
        return;
      }

      setResult(data as SubmissionSuccess);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unexpected submission error."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isLost ? "Lost Item Reported" : "Found Item Reported"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Your report{" "}
              <span className="font-semibold text-slate-900">
                {result.item.title}
              </span>{" "}
              has been saved securely and analyzed.
            </p>
          </div>
        </div>

        {result.item.ai_attributes && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-700">
              <Sparkles className="h-4 w-4" />
              Gemini Visible Attribute Analysis
            </div>
            <p className="text-sm text-slate-700">
              {result.item.ai_attributes.visualSummary}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-200">
                Color: {result.item.ai_attributes.mainColor}
              </span>
              <span className="rounded-full bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-200">
                Object: {result.item.ai_attributes.objectType}
              </span>
              {result.item.ai_attributes.brand && (
                <span className="rounded-full bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-200">
                  Brand: {result.item.ai_attributes.brand}
                </span>
              )}
              {result.item.ai_attributes.material && (
                <span className="rounded-full bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-200">
                  Material: {result.item.ai_attributes.material}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="text-sm font-semibold text-slate-900">
            AI Matching Result
          </div>
          {result.matching.matchedCount > 0 ? (
            <div className="mt-2 space-y-3">
              <p className="text-sm text-emerald-700">
                Found{" "}
                <span className="font-semibold">
                  {result.matching.matchedCount}
                </span>{" "}
                credible match
                {result.matching.matchedCount > 1 ? "es" : ""} out of{" "}
                {result.matching.candidatesEvaluated} candidate
                {result.matching.candidatesEvaluated === 1 ? "" : "s"}!
              </p>
              <div className="flex flex-wrap gap-2">
                {result.matching.createdMatchIds.map((matchId, idx) => (
                  <Link
                    key={matchId}
                    href={`/verification/${matchId}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Open Match #{idx + 1}
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-600">
              No high-confidence matches yet ({result.matching.candidatesEvaluated}{" "}
              candidates checked). We will notify you automatically when a
              matching report is submitted.
            </p>
          )}
        </div>

        {result.warnings.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <div className="font-semibold">Processing Notes:</div>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/matches"
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            View Matches
          </Link>
          <Link
            href="/my-reports"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            My Reports
          </Link>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setTitle("");
              setDescription("");
              setConfidentialDetails("");
              setImageFile(null);
              setPreviewUrl(null);
            }}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Submit Another Report
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div>
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isLost
              ? "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20"
              : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"
          }`}
        >
          {isLost ? "Lost Item Report" : "Found Item Report"}
        </span>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          {isLost ? "Report a Lost Belonging" : "Report a Found Belonging"}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {isLost
            ? "Provide visible details and private ownership proof so Gemini can match and verify your item."
            : "Upload a photo and visible details. Do not expose hidden serial numbers or private identifiers publicly."}
        </p>
      </div>

      {error && (
        <div
          id="report-form-error"
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor="title"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Item Title
          </label>
          <input
            id="title"
            type="text"
            required
            minLength={3}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              isLost
                ? "e.g., Navy Hydro Flask 32oz Water Bottle"
                : "e.g., Blue Insulated Water Bottle"
            }
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label
            htmlFor="category"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Category
          </label>
          <select
            id="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            {ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="campusZone"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Campus Location Zone
          </label>
          <select
            id="campusZone"
            value={campusZone}
            onChange={(e) => setCampusZone(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            {CAMPUS_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="eventAt"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Date &amp; Approximate Time {isLost ? "Lost" : "Found"}
          </label>
          <input
            id="eventAt"
            type="datetime-local"
            required
            value={eventAt}
            onChange={(e) => setEventAt(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="description"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            General Public Description
          </label>
          <textarea
            id="description"
            required
            minLength={10}
            maxLength={1500}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe outward appearance, color, size, and where around the campus zone it was last seen or found."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="item-image"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Item Photograph (JPEG, PNG, or WebP, max 5 MB)
          </label>
          <label
            htmlFor="item-image"
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/30 focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-600/30"
          >
            {previewUrl ? (
              <div className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Uploaded item preview"
                  loading="lazy"
                  decoding="async"
                  className="mx-auto max-h-48 rounded-lg object-contain"
                />
                <p className="text-xs font-medium text-indigo-700">
                  {imageFile?.name} — Press Enter or click to replace photo
                </p>
              </div>
            ) : (
              <>
                <ImagePlus className="mb-2 h-8 w-8 text-slate-500" aria-hidden="true" />
                <span className="text-sm font-medium text-slate-700">
                  Click or press Enter to upload a photograph
                </span>
                <span id="image-upload-help" className="mt-1 text-xs text-slate-600">
                  Stored in a private bucket and analyzed by Gemini Vision
                </span>
              </>
            )}
            <input
              id="item-image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-describedby="image-upload-help"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
        <label
          htmlFor="confidentialDetails"
          className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-950"
        >
          <Lock className="h-4 w-4 text-amber-700" aria-hidden="true" />
          Private / Confidential Ownership Details (Strictly Private)
        </label>
        <p id="confidential-help" className="mb-3 text-xs leading-relaxed text-amber-900">
          Never shown on public item cards, browse feeds, or sent to Gemini
          image analysis.{" "}
          {isLost
            ? "Used only by our server to generate 3 private ownership verification questions and verify your claim."
            : "Record hidden serial numbers, inside pocket contents, or unique marks only the real owner would know."}
        </p>
        <textarea
          id="confidentialDetails"
          required
          minLength={10}
          maxLength={1500}
          rows={3}
          aria-describedby="confidential-help"
          value={confidentialDetails}
          onChange={(e) => setConfidentialDetails(e.target.value)}
          placeholder={
            isLost
              ? "e.g., Engraved initials 'A.R.' on the bottom cap, a green robotics club sticker inside the lid, and a small scratch near the base."
              : "e.g., Has a 4-digit locker tag inside the front zip pocket and a cracked screen protector corner."
          }
          className="w-full rounded-xl border border-amber-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/25"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:opacity-50"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Uploading, Analyzing with Gemini &amp; Searching Matches...
          </>
        ) : isLost ? (
          "Submit Lost Item Report"
        ) : (
          "Submit Found Item Report"
        )}
      </button>
    </form>
  );
}
