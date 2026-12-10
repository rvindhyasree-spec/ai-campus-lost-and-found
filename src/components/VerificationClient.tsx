"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { SafeMatchView, VerificationQuestion } from "@/lib/types";
import { MatchStatusBadge } from "./StatusBadge";

interface VerificationClientProps {
  matchId: string;
}

export function VerificationClient({ matchId }: VerificationClientProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [match, setMatch] = useState<SafeMatchView | null>(null);
  const [questions, setQuestions] = useState<VerificationQuestion[] | null>(
    null
  );
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const [submittingAnswers, setSubmittingAnswers] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  const [pickupCode, setPickupCode] = useState<string | null>(null);
  const [pickupExpiresAt, setPickupExpiresAt] = useState<string | null>(null);
  const [regeneratingCode, setRegeneratingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [handoffInput, setHandoffInput] = useState("");
  const [submittingHandoff, setSubmittingHandoff] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);

  async function loadMatchState() {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/verification?matchId=${encodeURIComponent(matchId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error || "Unable to load match verification.");
        return;
      }

      setMatch(data.match as SafeMatchView);
      setQuestions((data.questions as VerificationQuestion[] | null) ?? null);
      setQuestionError(data.questionError ?? null);
      setPickupExpiresAt(data.match?.pickup_code_expires_at ?? null);

      if (typeof window !== "undefined") {
        const cached = window.sessionStorage.getItem(`pickup_code_${matchId}`);
        if (cached && data.match?.status === "approved") {
          setPickupCode(cached);
        } else if (data.match?.status !== "approved") {
          window.sessionStorage.removeItem(`pickup_code_${matchId}`);
          setPickupCode(null);
        }
      }
    } catch {
      setLoadError("Network error while loading verification details.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMatchState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  async function handleSubmitVerification(e: React.FormEvent) {
    e.preventDefault();
    if (!questions) return;
    setVerifyFeedback(null);
    setSubmittingAnswers(true);

    try {
      const payload = {
        matchId,
        answers: questions.map((q) => ({
          questionId: q.id,
          answer: (answers[q.id] || "").trim(),
        })),
      };

      const res = await fetch("/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setVerifyFeedback(data.error || "Verification submission failed.");
        return;
      }

      if (data.approved && data.pickupCode) {
        setPickupCode(data.pickupCode);
        setPickupExpiresAt(data.expiresAt);
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(
            `pickup_code_${matchId}`,
            data.pickupCode
          );
        }
        await loadMatchState();
        return;
      }

      setVerifyFeedback(
        data.message || "Verification did not pass. Please try again."
      );
      await loadMatchState();
    } catch {
      setVerifyFeedback("Unexpected error while submitting answers.");
    } finally {
      setSubmittingAnswers(false);
    }
  }

  async function handleRegenerateCode() {
    setRegeneratingCode(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch(`/api/matches/${matchId}/pickup-code`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setVerifyFeedback(data.error || "Could not generate a new code.");
        return;
      }
      setPickupCode(data.pickupCode);
      setPickupExpiresAt(data.expiresAt);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          `pickup_code_${matchId}`,
          data.pickupCode
        );
      }
    } catch {
      setVerifyFeedback("Network error generating pickup code.");
    } finally {
      setRegeneratingCode(false);
    }
  }

  async function handleCopyCode() {
    if (!pickupCode) return;
    await navigator.clipboard.writeText(pickupCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  async function handleConfirmHandoff(e: React.FormEvent) {
    e.preventDefault();
    setHandoffError(null);
    setSubmittingHandoff(true);
    try {
      const res = await fetch(`/api/matches/${matchId}/handoff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pickupCode: handoffInput.trim().toUpperCase(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const rem =
          typeof data.remainingAttempts === "number"
            ? ` (${data.remainingAttempts} attempt${
                data.remainingAttempts === 1 ? "" : "s"
              } left)`
            : "";
        setHandoffError(`${data.error || "Invalid code."}${rem}`);
        await loadMatchState();
        return;
      }

      setHandoffInput("");
      await loadMatchState();
    } catch {
      setHandoffError("Network error while confirming handoff.");
    } finally {
      setSubmittingHandoff(false);
    }
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-600"
      >
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" aria-hidden="true" />
        Loading match verification workspace...
      </div>
    );
  }

  if (loadError || !match) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900"
      >
        <div className="flex items-center gap-2 font-semibold">
          <AlertCircle className="h-5 w-5 text-rose-600" />
          Access Denied or Match Unavailable
        </div>
        <p className="mt-2">{loadError || "Match not found."}</p>
        <Link
          href="/matches"
          className="mt-4 inline-block font-semibold text-indigo-700 hover:underline"
        >
          &larr; Back to Matches
        </Link>
      </div>
    );
  }

  const isClaimant = match.role === "claimant";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              {Math.round(match.similarity_score * 100)}% Similarity Score
            </span>
            <MatchStatusBadge status={match.status} />
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              You are the {isClaimant ? "Lost-Item Owner" : "Finder"}
            </span>
          </div>
          <h1 className="mt-2 text-xl font-bold text-slate-900">
            Ownership Verification &amp; Secure Pickup
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {match.match_explanation}
          </p>
        </div>

        <Link
          href="/matches"
          className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          &larr; All Matches
        </Link>
      </div>

      {/* Matched Item Comparison (Public fields only) */}
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { heading: "Lost Item Report", item: match.lost_item },
          { heading: "Found Item Report", item: match.found_item },
        ].map(({ heading, item }) => (
          <div
            key={heading}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="aspect-[16/9] w-full bg-slate-100">
              {item?.signed_image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.signed_image_url}
                  alt={item.title}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-600">
                  Photo unavailable
                </div>
              )}
            </div>
            <div className="space-y-1.5 p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {heading}
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                {item?.title || "Unavailable"}
              </h2>
              <p className="text-xs text-slate-600">{item?.description}</p>
              <div className="pt-1 text-xs text-slate-500">
                {item?.campus_zone} &middot; {item?.category}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* CLOSED STATE */}
      {match.status === "closed" && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-950">
          <div className="flex items-center gap-2 text-base font-bold">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Pickup Confirmed — Match &amp; Both Item Reports Closed
          </div>
          <p className="mt-2 text-sm text-emerald-900">
            Handoff was completed on{" "}
            {match.pickup_confirmed_at
              ? new Date(match.pickup_confirmed_at).toLocaleString()
              : "record"}
            . No further verification or pickup actions are permitted.
          </p>
        </div>
      )}

      {/* REJECTED STATE */}
      {match.status === "rejected" && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-950">
          <div className="flex items-center gap-2 text-base font-bold">
            <AlertCircle className="h-5 w-5 text-rose-600" />
            Ownership Verification Rejected
          </div>
          <p className="mt-2 text-sm text-rose-900">
            Verification did not meet the required confidence threshold within
            the allowed attempts ({match.verification_attempts}/
            {match.max_verification_attempts}).
          </p>
        </div>
      )}

      {/* CLAIMANT: PENDING VERIFICATION */}
      {isClaimant && match.status === "pending_verification" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Lock className="h-4 w-4 text-indigo-600" />
                Private Ownership Verification
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Answer all three questions based on the private ownership details
                you submitted when reporting this lost item.
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              Attempts: {match.verification_attempts} /{" "}
              {match.max_verification_attempts}
            </span>
          </div>

          {verifyFeedback && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
            >
              {verifyFeedback}
            </div>
          )}

          {questionError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            >
              {questionError}
            </div>
          )}

          {questions && questions.length === 3 && (
            <form onSubmit={handleSubmitVerification} className="space-y-4">
              {questions.map((q, idx) => (
                <div key={q.id}>
                  <label
                    htmlFor={q.id}
                    className="mb-1.5 block text-sm font-semibold text-slate-800"
                  >
                    Question {idx + 1}: {q.question}
                  </label>
                  <input
                    id={q.id}
                    type="text"
                    required
                    value={answers[q.id] || ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [q.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter your specific answer..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              ))}

              <button
                type="submit"
                disabled={submittingAnswers}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                {submittingAnswers ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Evaluating Ownership Answers...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Submit Verification Answers
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      )}

      {/* CLAIMANT: APPROVED -> SHOW PICKUP CODE */}
      {isClaimant && match.status === "approved" && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <KeyRound className="mt-1 h-6 w-6 shrink-0 text-emerald-600" />
            <div className="flex-1 space-y-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Ownership Verified — Your Secure Pickup Code
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Share this 6-character code with the finder when you meet to
                  receive your item. For security, only a cryptographic hash is
                  stored in our database.
                </p>
              </div>

              {pickupCode ? (
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <span className="font-mono-code text-3xl font-bold tracking-[0.25em] text-emerald-950">
                    {pickupCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedCode ? "Copied!" : "Copy Code"}
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  Your previous code is only displayed once per session because
                  only its secure hash is stored on the server. Generate a fresh
                  pickup code below if needed.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500">
                  {pickupExpiresAt
                    ? `Expires: ${new Date(pickupExpiresAt).toLocaleString()}`
                    : ""}
                </span>
                <button
                  type="button"
                  onClick={handleRegenerateCode}
                  disabled={regeneratingCode}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {regeneratingCode ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Generate New Pickup Code
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FINDER: WAITING FOR OWNER VERIFICATION */}
      {!isClaimant && match.status === "pending_verification" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-amber-950">
            <Lock className="h-5 w-5 text-amber-700" />
            Waiting for Owner Verification
          </div>
          <p className="mt-2 text-sm text-amber-900">
            The student who reported the lost item is currently answering
            private AI verification questions. Confidential details and
            verification questions are never shown to finders. Once verified,
            you will be able to enter their 6-character pickup code here to
            complete the handoff.
          </p>
        </div>
      )}

      {/* FINDER: APPROVED -> ENTER PICKUP CODE TO COMPLETE HANDOFF */}
      {!isClaimant && match.status === "approved" && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <KeyRound className="h-5 w-5 text-indigo-600" />
                Confirm Item Handoff
              </div>
              <p className="mt-1 text-sm text-slate-600">
                After handing over the item to the verified owner, ask for their
                6-character pickup code and submit it below to close both
                reports.
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              Attempts: {match.pickup_attempts} / {match.max_pickup_attempts}
            </span>
          </div>

          {handoffError && (
            <div
              id="handoff-error"
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{handoffError}</span>
            </div>
          )}

          <form
            onSubmit={handleConfirmHandoff}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <label htmlFor="pickup-code-input" className="sr-only">
              6-character pickup code
            </label>
            <input
              id="pickup-code-input"
              type="text"
              required
              maxLength={6}
              minLength={6}
              autoComplete="off"
              aria-invalid={Boolean(handoffError)}
              aria-describedby={handoffError ? "handoff-error" : undefined}
              value={handoffInput}
              onChange={(e) =>
                setHandoffInput(
                  e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                )
              }
              placeholder="Enter 6-char code"
              className="font-mono-code w-full rounded-xl border border-slate-300 px-4 py-2.5 text-lg font-semibold uppercase tracking-[0.2em] text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:max-w-xs"
            />
            <button
              type="submit"
              disabled={submittingHandoff || handoffInput.length !== 6}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:opacity-50"
            >
              {submittingHandoff ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Confirming...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirm Pickup &amp; Close Case
                </>
              )}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
