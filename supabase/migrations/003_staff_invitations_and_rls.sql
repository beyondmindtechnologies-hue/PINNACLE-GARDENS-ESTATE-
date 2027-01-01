-- Pinnacle Gardens Estate — Idempotent Migration 003:
-- 1) Add 'manager' role to public.app_role enum (non-destructive)
-- 2) Add public.is_manager_or_ceo() helper
-- 3) Create public.staff_invitations table for single-use, expiring, CEO-initiated invitations
-- 4) Harden profiles, manager oversight, and Storage bucket RLS policies
--
-- SAFE & NON-DESTRUCTIVE:
-- - Does NOT drop tables, truncate rows, or overwrite existing business data.
-- - Run in Supabase SQL Editor AFTER schema.sql, 001_persistence_and_rls.sql, and 002_property_videos_and_indexes.sql.

-- Note: ALTER TYPE ... ADD VALUE must execute outside a transaction block in PostgreSQL.
alter type public.app_role add value if not exists 'manager';

begin;

-- ======================================================
-- 1. Helper Role Checks (active accounts only)
-- ======================================================
create or replace function public.is_ceo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'ceo' and status = 'active'
  );
$$;

create or replace function public.is_manager_or_ceo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('ceo', 'manager') and status = 'active'
  );
$$;

-- ======================================================
-- 2. Staff Invitations (service-role only — no public signup)
-- ======================================================
create table if not exists public.staff_invitations (
  id text primary key,
  email text not null,
  full_name text not null,
  phone text not null default '',
  staff_id text not null,
  department text not null default 'Sales & Advisory',
  job_position text not null default 'Sales Officer',
  role public.app_role not null default 'staff',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired', 'revoked')),
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts > 0),
  used_at timestamptz,
  invited_by_id text not null,
  invited_by_name text not null,
  supabase_user_id uuid references auth.users(id) on delete set null,
  last_sent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_staff_invitations_email
  on public.staff_invitations (lower(email));

create index if not exists idx_staff_invitations_status_expires
  on public.staff_invitations (status, expires_at);

-- Enforce at most one active pending invitation per email address
create unique index if not exists idx_staff_invitations_unique_pending_email
  on public.staff_invitations (lower(email))
  where status = 'pending';

alter table public.staff_invitations enable row level security;
-- Intentionally NO anon/authenticated policies: strictly server service-role access only.

-- ======================================================
-- 3. Harden Profiles & Manager Oversight RLS Policies
-- ======================================================
alter table if exists public.profiles enable row level security;

drop policy if exists "users_read_own_profile" on public.profiles;
create policy "users_read_own_profile" on public.profiles
  for select using (id = auth.uid());

drop policy if exists "manager_read_profiles" on public.profiles;
create policy "manager_read_profiles" on public.profiles
  for select using (public.is_manager_or_ceo());

-- Explicitly block direct client role/status self-escalation; only CEO/service-role writes profiles
drop policy if exists "ceo_all_profiles" on public.profiles;
create policy "ceo_all_profiles" on public.profiles
  for all using (public.is_ceo()) with check (public.is_ceo());

-- Manager read/oversight policies (cannot change CEO settings or dismiss staff)
drop policy if exists "manager_read_leads" on public.leads;
create policy "manager_read_leads" on public.leads
  for select using (public.is_manager_or_ceo());

drop policy if exists "manager_read_inspections" on public.inspections;
create policy "manager_read_inspections" on public.inspections
  for select using (public.is_manager_or_ceo());

drop policy if exists "manager_read_follow_up_reports" on public.follow_up_reports;
create policy "manager_read_follow_up_reports" on public.follow_up_reports
  for select using (public.is_manager_or_ceo() and deleted_at is null);

-- Prevent staff from self-editing sensitive lead ownership fields
drop policy if exists "staff_own_leads_update" on public.leads;
create policy "staff_own_leads_update" on public.leads
  for update using (created_by = auth.uid() or assigned_staff_id = auth.uid())
  with check (
    (created_by = auth.uid() or assigned_staff_id = auth.uid())
    and assigned_staff_id = auth.uid()
  );

-- ======================================================
-- 4. Supabase Storage Bucket Policies (safe idempotent)
-- ======================================================
-- Public read for property-images and property-videos; writes restricted to CEO / server service-role
drop policy if exists "pge_public_read_property_images" on storage.objects;
create policy "pge_public_read_property_images" on storage.objects
  for select using (bucket_id = 'property-images');

drop policy if exists "pge_ceo_write_property_images" on storage.objects;
create policy "pge_ceo_write_property_images" on storage.objects
  for insert with check (bucket_id = 'property-images' and public.is_ceo());

drop policy if exists "pge_ceo_delete_property_images" on storage.objects;
create policy "pge_ceo_delete_property_images" on storage.objects
  for delete using (bucket_id = 'property-images' and public.is_ceo());

drop policy if exists "pge_public_read_property_videos" on storage.objects;
create policy "pge_public_read_property_videos" on storage.objects
  for select using (bucket_id = 'property-videos');

drop policy if exists "pge_ceo_write_property_videos" on storage.objects;
create policy "pge_ceo_write_property_videos" on storage.objects
  for insert with check (bucket_id = 'property-videos' and public.is_ceo());

drop policy if exists "pge_ceo_delete_property_videos" on storage.objects;
create policy "pge_ceo_delete_property_videos" on storage.objects
  for delete using (bucket_id = 'property-videos' and public.is_ceo());

-- report-attachments is PRIVATE: no public SELECT policy; server proxies authenticated downloads.
drop policy if exists "pge_ceo_manage_report_attachments" on storage.objects;
create policy "pge_ceo_manage_report_attachments" on storage.objects
  for all using (bucket_id = 'report-attachments' and public.is_ceo())
  with check (bucket_id = 'report-attachments' and public.is_ceo());

commit;
