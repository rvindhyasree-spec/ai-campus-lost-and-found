# CampusFind AI — AI Campus Lost & Found MVP

An end-to-end AI-powered campus lost & found recovery platform built with Next.js App Router, TypeScript, Tailwind CSS, Supabase (Auth, PostgreSQL + `pgvector`, Private Storage), and Google Gemini (`gemini-3.5-flash-lite` & `gemini-embedding-001`).

## Features

1. **Authentication & Protected Routes**
   - Student registration, login, logout, session persistence, and automatic profile creation (`profiles` table + database trigger + `/api/auth/profile`).
   - Strict route protection via Next.js middleware and server-side ownership checks on all private data.
2. **Report Lost & Report Found (`/report-lost`, `/report-found`)**
   - Validates image type (`image/jpeg`, `image/png`, `image/webp`) and size (`<= 5 MB`), uploads to a private `item-images` bucket, and serves images via short-lived signed URLs.
   - Separates public attributes (`items`) from **Confidential Ownership Details** (`item_secrets`), which are never shown on public item cards, browse results, or sent to Gemini image analysis.
3. **Gemini Image Analysis & 1536-dim Embeddings**
   - `gemini-3.5-flash-lite` extracts structured visible attributes (`mainColor`, `objectType`, `brand`, `material`, `shape`, `visibleMarkings`, `visualSummary`).
   - `gemini-embedding-001` generates `1536`-dimensional embeddings from non-confidential item data.
4. **AI Matching Engine (`/api/ai/match`)**
   - Uses secure PostgreSQL RPC `match_candidate_items` (executable only by `service_role`, revoked from `PUBLIC`, `anon`, and `authenticated`) to search opposite-type non-closed items.
   - Evaluates candidates with `gemini-3.5-flash-lite` structured JSON output, storing credible matches (`score >= 0.70`) without duplicates.
5. **Private Ownership Verification (`/verification/[matchId]`, `/api/verification`)**
   - Generates exactly 3 ownership questions strictly from the lost item's confidential details without revealing answers.
   - Accessible only to the lost-item owner; enforces attempt limits and a conservative confidence threshold (`>= 0.75`).
6. **Secure Pickup & Handoff (`/api/matches/[matchId]/handoff`)**
   - Generates a CSPRNG 6-character pickup code and stores only a salted HMAC-SHA256 hash (`pickup_code_hash`) and expiration timestamp.
   - Only the authorized finder can submit the code; constant-time comparison closes the match and both items, preventing reuse and notifying both students.
7. **Dashboard, Browse, My Reports, Matches, Notifications**
   - Full Priority 2 workspace at `/dashboard`, `/browse`, `/my-reports`, `/matches`, and `/notifications`.

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Supabase

1. Create a new Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and execute the full contents of [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql).
   - This enables `pgvector`, creates `profiles`, `items`, `item_secrets`, `matches`, `verification_logs`, and `notifications`, configures RLS policies, creates the `match_candidate_items` RPC restricted to `service_role`, and sets up the private `item-images` storage bucket.
3. In **Authentication -> Providers -> Email**, configure email/password auth (for local hackathon demos, disabling "Confirm email" lets newly registered students sign in immediately).

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Required variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- `PICKUP_CODE_SECRET` (any strong 32+ character random secret)

### 4. Run Locally

```bash
npm run dev
```

Open `http://localhost:3000`.

### 5. Run Tests & Production Build

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

### 6. Deploy to Google Cloud Run

The app is configured with `output: "standalone"` in `next.config.ts` and a multi-stage `Dockerfile` listening on `process.env.PORT || 8080`.

```bash
docker build \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="https://your-project-id.supabase.co" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="your-anon-key" \
  -t campusfind-ai .

gcloud run deploy campusfind-ai \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "NEXT_PUBLIC_SUPABASE_URL=...,NEXT_PUBLIC_SUPABASE_ANON_KEY=...,SUPABASE_SERVICE_ROLE_KEY=...,GEMINI_API_KEY=...,PICKUP_CODE_SECRET=..."
```

### 7. Demo Walkthrough

1. Register **Student A** and submit a **Lost Item** at `/report-lost` with a photo and specific confidential details (e.g., hidden sticker or engraving).
2. Register **Student B** (in an incognito window) and submit a **Found Item** at `/report-found` with a matching photo and description.
3. Automatic matching runs immediately, creates the match, and notifies both students.
4. As **Student A**, open `/matches` -> **Verify Ownership** (`/verification/[matchId]`) and answer the 3 Gemini-generated questions.
5. On approval, Student A receives the 6-character pickup code.
6. As **Student B** (finder), open `/verification/[matchId]`, enter the 6-character pickup code, and confirm handoff to close the match and both reports.
