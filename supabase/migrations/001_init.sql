-- AI Campus Lost & Found - Complete Database Schema, pgvector RPC & Security Policies
-- Run this in your Supabase SQL Editor or via Supabase CLI migrations.

-- 1. Extensions
create extension if not exists pgcrypto;
create extension if not exists vector;

-- 2. Profiles Table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  campus_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view their own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, campus_id)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'Student'), '@', 1)),
    nullif(new.raw_user_meta_data ->> 'campus_id', '')
  )
  on conflict (id) do update
  set
    email = excluded.email,
    full_name = coalesce(nullif(excluded.full_name, ''), public.profiles.full_name),
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 3. Items Table (Non-confidential fields only!)
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('lost', 'found')),
  title text not null,
  category text not null,
  description text not null,
  campus_zone text not null,
  event_at timestamptz not null,
  image_path text,
  ai_attributes jsonb,
  embedding vector(1536),
  embedding_status text not null default 'pending' check (embedding_status in ('ready', 'unavailable', 'pending')),
  status text not null default 'open' check (status in ('open', 'matched', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists items_type_status_idx on public.items (type, status);
create index if not exists items_user_id_idx on public.items (user_id);
create index if not exists items_created_at_idx on public.items (created_at desc);

alter table public.items enable row level security;

create policy "Authenticated users can browse non-closed or own items"
  on public.items for select
  to authenticated
  using (status <> 'closed' or auth.uid() = user_id);

create policy "Authenticated users can insert their own items"
  on public.items for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update their own non-closed items"
  on public.items for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Confidential Item Secrets Table (Strictly private, never exposed in browse/matching)
create table if not exists public.item_secrets (
  item_id uuid primary key references public.items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  confidential_details text not null,
  created_at timestamptz not null default now()
);

alter table public.item_secrets enable row level security;

create policy "Only item owner can view their confidential details"
  on public.item_secrets for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Only item owner can insert their confidential details"
  on public.item_secrets for insert
  to authenticated
  with check (auth.uid() = user_id);

-- 5. Matches Table (All status transitions & sensitive hashes managed strictly server-side via service_role)
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  lost_item_id uuid not null references public.items(id) on delete cascade,
  found_item_id uuid not null references public.items(id) on delete cascade,
  lost_user_id uuid not null references auth.users(id) on delete cascade,
  found_user_id uuid not null references auth.users(id) on delete cascade,
  similarity_score numeric(4, 3) not null check (similarity_score >= 0 and similarity_score <= 1),
  match_explanation text not null,
  status text not null default 'pending_verification' check (status in ('pending_verification', 'approved', 'rejected', 'closed')),
  verification_questions jsonb,
  verification_attempts integer not null default 0,
  max_verification_attempts integer not null default 3,
  last_verification_confidence numeric(4, 3),
  last_verification_internal_note text,
  pickup_code_hash text,
  pickup_code_expires_at timestamptz,
  pickup_attempts integer not null default 0,
  max_pickup_attempts integer not null default 5,
  pickup_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matches_distinct_items check (lost_item_id <> found_item_id),
  constraint matches_unique_pair unique (lost_item_id, found_item_id)
);

create index if not exists matches_lost_user_idx on public.matches (lost_user_id);
create index if not exists matches_found_user_idx on public.matches (found_user_id);
create index if not exists matches_status_idx on public.matches (status);

alter table public.matches enable row level security;

-- Only participants can view matches; all writes/updates happen on server via service_role.
create policy "Participants can view their own matches"
  on public.matches for select
  to authenticated
  using (auth.uid() = lost_user_id or auth.uid() = found_user_id);

-- 6. Verification Logs (Audit trail, strictly server-managed)
create table if not exists public.verification_logs (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  answers jsonb not null,
  ai_result text not null check (ai_result in ('approved', 'rejected', 'needs_review')),
  confidence numeric(4, 3) not null,
  internal_explanation text not null,
  created_at timestamptz not null default now()
);

alter table public.verification_logs enable row level security;

-- No direct client access to verification_logs; server reads/writes via service_role.

-- 7. Notifications Table
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  match_id uuid references public.matches(id) on delete cascade,
  type text not null check (type in ('match_found', 'verification_approved', 'verification_rejected', 'pickup_confirmed')),
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

create policy "Users can view their own notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can mark their own notifications as read"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 8. Secure PostgreSQL Vector Candidate Matching Function
-- Searches ONLY the opposite item type, excludes self/closed/already-paired items,
-- NEVER returns confidential details, and is executable ONLY by service_role.
create or replace function public.match_candidate_items(
  target_item_id uuid,
  match_count integer default 8
)
returns table (
  id uuid,
  user_id uuid,
  type text,
  title text,
  category text,
  description text,
  campus_zone text,
  event_at timestamptz,
  ai_attributes jsonb,
  status text,
  vector_similarity double precision
)
language plpgsql
security definer
set search_path = public
as $$
declare
  target_record record;
begin
  select i.id, i.type, i.embedding, i.status
  into target_record
  from public.items i
  where i.id = target_item_id;

  if not found or target_record.status = 'closed' or target_record.embedding is null then
    return;
  end if;

  return query
  select
    cand.id,
    cand.user_id,
    cand.type,
    cand.title,
    cand.category,
    cand.description,
    cand.campus_zone,
    cand.event_at,
    cand.ai_attributes,
    cand.status,
    1 - (cand.embedding <=> target_record.embedding) as vector_similarity
  from public.items cand
  where cand.id <> target_record.id
    and cand.type <> target_record.type
    and cand.status <> 'closed'
    and cand.embedding is not null
    and not exists (
      select 1
      from public.matches m
      where (m.lost_item_id = target_record.id and m.found_item_id = cand.id)
         or (m.found_item_id = target_record.id and m.lost_item_id = cand.id)
    )
  order by cand.embedding <=> target_record.embedding asc
  limit greatest(1, least(coalesce(match_count, 8), 20));
end;
$$;

revoke all on function public.match_candidate_items(uuid, integer) from public, anon, authenticated;
grant execute on function public.match_candidate_items(uuid, integer) to service_role;

-- 9. Private Storage Bucket & Policies for Item Images
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-images',
  'item-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Allow authenticated users to upload only inside their own userId prefix folder
drop policy if exists "Users can upload item images to their own folder" on storage.objects;
create policy "Users can upload item images to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'item-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users can view their own uploaded item images" on storage.objects;
create policy "Users can view their own uploaded item images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'item-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
