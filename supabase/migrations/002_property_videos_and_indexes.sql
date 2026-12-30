-- Pinnacle Gardens Estate — Idempotent Migration 002:
-- 1) Relational public.property_videos table (metadata linked to properties)
-- 2) Safe query indexes for leads, inspections, tasks, payments, and activities
-- 3) Row Level Security matching property_images
--
-- SAFE & NON-DESTRUCTIVE:
-- - Does NOT drop tables, truncate rows, or modify existing business data.
-- - Run in Supabase SQL Editor AFTER schema.sql and 001_persistence_and_rls.sql.

begin;

create table if not exists public.property_videos (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  source text not null check (source in ('upload', 'url')),
  provider text not null check (provider in ('supabase', 'youtube', 'vimeo', 'direct', 'social')),
  storage_path text,
  video_url text not null,
  title text,
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_property_videos_property
  on public.property_videos(property_id, sort_order);

-- Practical performance indexes for CRM, Inspections, Tasks, Payments, Activities
create index if not exists idx_leads_stage on public.leads(stage);
create index if not exists idx_leads_assigned_staff on public.leads(assigned_staff_id);
create index if not exists idx_leads_property on public.leads(property_id);
create index if not exists idx_leads_created_at on public.leads(created_at desc);

create index if not exists idx_inspections_date on public.inspections(preferred_date);
create index if not exists idx_inspections_status on public.inspections(status);
create index if not exists idx_inspections_assigned_staff on public.inspections(assigned_staff_id);

create index if not exists idx_tasks_assigned_due on public.tasks(assigned_staff_id, due_date);
create index if not exists idx_tasks_status on public.tasks(status);

create index if not exists idx_payments_verification on public.payments(verification_status);
create index if not exists idx_payments_date on public.payments(payment_date desc);

create index if not exists idx_activities_lead_created on public.activities(lead_id, created_at desc);
create index if not exists idx_properties_availability on public.properties(availability);

alter table public.property_videos enable row level security;

drop policy if exists "public_read_published_property_videos" on public.property_videos;
create policy "public_read_published_property_videos" on public.property_videos
  for select using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and p.availability in ('Published', 'Reserved')
    )
  );

drop policy if exists "ceo_manage_property_videos" on public.property_videos;
create policy "ceo_manage_property_videos" on public.property_videos
  for all using (public.is_ceo()) with check (public.is_ceo());

commit;

-- Supabase Storage bucket reminder:
-- Bucket: "property-videos" (PUBLIC read, 50 MB max, allowed MIME: video/mp4, video/webm, video/quicktime)
-- Can be created automatically via Admin Settings -> Supabase Database & Storage -> Create Missing Buckets.
