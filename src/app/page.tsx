import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  EyeOff,
  KeyRound,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { getAuthenticatedSession } from "@/lib/auth-helpers";

export default async function HomePage() {
  const { user, unreadCount, configStatus } = await getAuthenticatedSession();

  return (
    <AppShell
      userEmail={user?.email}
      unreadCount={unreadCount}
      configStatus={configStatus}
    >
      <div className="space-y-14 py-6">
        <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12">
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
              <Sparkles className="h-3.5 w-3.5" />
              Powered by Gemini 3.5 Flash-Lite &amp; pgvector Semantic Matching
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
              Recover lost campus belongings with{" "}
              <span className="text-indigo-600">AI-verified ownership</span>.
            </h1>

            <p className="text-base leading-relaxed text-slate-600 sm:text-lg">
              CampusFind AI pairs visual analysis, 1536-dimensional semantic
              search, private Gemini ownership verification, and cryptographic
              pickup codes so belongings return safely to their rightful owners.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {user ? (
                <>
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                  >
                    Go to Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/report-lost"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Report Lost Item
                  </Link>
                  <Link
                    href="/report-found"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Report Found Item
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                  >
                    Get Started as a Student
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Sign In
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Search className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              1. Visual &amp; Vector Matching
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Gemini extracts visible traits from item photos and searches
              opposite-type reports with pgvector similarity.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <EyeOff className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              2. Isolated Secret Details
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Confidential proof-of-ownership details never appear in public
              feeds, image analysis prompts, or finder views.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              3. AI Ownership Quiz
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Only the lost-item owner answers three private verification
              questions evaluated conservatively on the server.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <KeyRound className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              4. Hashed Pickup Handoff
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              A 6-character code is issued to the verified claimant and verified
              by the finder to close both reports securely.
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">
            End-to-End Recovery Workflow
          </h2>
          <div className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
            {[
              "Student A reports a lost item with private proof details",
              "Student B reports a found item with a photo",
              "Gemini analyzes attributes & runs pgvector + AI match scoring",
              "Owner answers 3 private AI verification questions",
              "System issues a hashed, expiring 6-character pickup code",
              "Finder enters the code at handoff to close the case",
            ].map((step) => (
              <div
                key={step}
                className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3.5"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{step}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
