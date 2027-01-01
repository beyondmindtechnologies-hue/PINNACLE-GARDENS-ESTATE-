-- =============================================================================
-- Pinnacle Gardens Estate — 000_bootstrap_empty_database.sql
-- =============================================================================
-- PURPOSE:
--   Single, idempotent, non-destructive bootstrap for an EMPTY Supabase /
--   PostgreSQL database (public schema with 0 tables).
--
-- SAFETY GUARANTEES:
--   - Safe to re-run (uses IF NOT EXISTS and catalog checks before CREATE).
--   - Contains NO destructive statements (no DROP, TRUNCATE, DELETE, or
--     column removal).
--   - No secrets, passwords, keys, or business data rows are included.
--   - Enables Row Level Security (RLS) on all 26 public tables.
--   - Revokes default table, sequence, and function access from PUBLIC, anon,
--     and authenticated; grants only what the server (service_role) requires
--     (plus EXECUTE on RLS helper checks for authenticated only).
--   - Sets a fixed search_path = public, pg_temp on every SECURITY DEFINER
--     function.
--
-- IMPORTANT POSTGRESQL TRANSACTION NOTE:
--   1. The enum bootstrap block and ALTER TYPE ... ADD VALUE IF NOT EXISTS
--      MUST run OUTSIDE an explicit BEGIN ... COMMIT transaction block.
--   2. On a completely empty database, public.app_role does not exist yet,
--      so the guarded DO block immediately before ALTER TYPE creates it
--      first (outside BEGIN), and ALTER TYPE runs next as its own
--      auto-committed statement (safe no-op on empty DB, upgrades older DBs
--      that only had ('ceo', 'staff')).
--   3. UNVERIFIED IN LIVE SUPABASE SQL EDITOR: If your SQL runner wraps an
--      entire multi-statement paste in an implicit transaction, run Step 0
--      (lines before BEGIN;) separately first, then run BEGIN; ... COMMIT;.
-- =============================================================================

-- =============================================================================
-- STEP 0 (OUTSIDE TRANSACTION BLOCK — AUTO-COMMIT)
-- =============================================================================

-- Ensure public.app_role exists before ALTER TYPE runs (safe on empty DB).
do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_type t
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'app_role'
  ) then
    create type public.app_role as enum ('ceo', 'staff', 'manager');
  end if;
end $$;

-- PostgreSQL requires ALTER TYPE ... ADD VALUE outside a transaction block.
alter type public.app_role add value if not exists 'manager';

-- =============================================================================
-- MAIN TRANSACTION (ALL REMAINING SCHEMA, FUNCTIONS, GRANTS, AND RLS)
-- =============================================================================
begin;

-- -----------------------------------------------------------------------------
-- 1. Extensions
-- -----------------------------------------------------------------------------
create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 2. Remaining Enum Types (idempotent catalog checks)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_type t
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'account_status'
  ) then
    create type public.account_status as enum ('active', 'inactive', 'suspended', 'dismissed');
  end if;

  if not exists (
    select 1 from pg_catalog.pg_type t
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'property_status'
  ) then
    create type public.property_status as enum ('Draft', 'Published', 'Reserved', 'Sold', 'Rented', 'Unavailable', 'Archived');
  end if;

  if not exists (
    select 1 from pg_catalog.pg_type t
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'lead_stage'
  ) then
    create type public.lead_stage as enum ('New', 'Contacted', 'Inspection', 'Negotiation', 'Converted', 'Lost');
  end if;

  if not exists (
    select 1 from pg_catalog.pg_type t
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'payment_status'
  ) then
    create type public.payment_status as enum ('Pending', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Server-Only Operational Tables (service_role only)
-- -----------------------------------------------------------------------------

-- 3.1 Durable server-side application state (stores JSONB records & singletons)
create table if not exists public.app_state_records (
  collection text not null,
  record_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection, record_id)
);

create index if not exists idx_app_state_records_collection
  on public.app_state_records(collection);

-- 3.2 Cross-instance session token revocation list
create table if not exists public.revoked_tokens (
  jti text primary key,
  user_id text not null,
  reason text not null default 'logout',
  revoked_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_revoked_tokens_expires_at
  on public.revoked_tokens(expires_at);

-- 3.3 Persistent authentication rate-limit buckets
create table if not exists public.auth_rate_limits (
  bucket_key text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz
);

-- 3.4 CEO-initiated, single-use, expiring staff invitations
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

create unique index if not exists idx_staff_invitations_unique_pending_email
  on public.staff_invitations (lower(email))
  where status = 'pending';

-- -----------------------------------------------------------------------------
-- 4. Relational Domain Tables (22 tables matching schema.sql + migration 002)
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  phone text,
  role public.app_role not null default 'staff',
  department text not null default 'Sales & Advisory',
  status public.account_status not null default 'active',
  must_change_password boolean not null default true,
  staff_id text unique,
  job_position text default 'Sales Officer',
  employment_status text default 'Active',
  date_joined date default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Non-destructive column backfill if profiles pre-existed without metadata columns
alter table public.profiles add column if not exists staff_id text unique;
alter table public.profiles add column if not exists job_position text default 'Sales Officer';
alter table public.profiles add column if not exists employment_status text default 'Active';
alter table public.profiles add column if not exists date_joined date default current_date;

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  title text not null,
  slug text not null unique,
  category text not null,
  property_type text not null,
  listing_type text not null,
  phase text not null check (phase in ('Phase 1', 'Phase 2', 'Phase 3')),
  location text not null,
  price numeric(16, 2) not null check (price >= 0),
  price_period text not null default 'total',
  bedrooms integer,
  bathrooms integer,
  plot_size_sqm numeric(10, 2) not null default 0,
  summary text,
  description text,
  features jsonb not null default '[]'::jsonb,
  availability public.property_status not null default 'Draft',
  featured boolean not null default false,
  is_demo_record boolean not null default false,
  title_document_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.property_images (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  storage_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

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

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  customer_code text not null unique,
  full_name text not null,
  phone text not null,
  whatsapp text,
  email text,
  address text,
  occupation text,
  customer_type text not null default 'Individual',
  lead_source text not null default 'Website',
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  assigned_staff_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  enquiry_ref text not null unique,
  customer_id uuid not null references public.customers(id) on delete cascade,
  enquiry_type text not null,
  property_category text not null,
  property_type text,
  phase text not null default 'Not Sure',
  preferred_location text,
  property_id uuid references public.properties(id) on delete set null,
  plot_size text,
  bedrooms integer,
  min_budget numeric(16, 2),
  max_budget numeric(16, 2),
  payment_preference text,
  instalment_details jsonb,
  purpose text,
  source text not null default 'Website',
  stage public.lead_stage not null default 'New',
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  assigned_staff_id uuid references public.profiles(id) on delete set null,
  follow_up_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  staff_id uuid references public.profiles(id) on delete set null,
  activity_type text not null,
  origin text not null check (origin in ('system', 'manual')),
  summary text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  lead_id uuid references public.leads(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  assigned_staff_id uuid references public.profiles(id) on delete set null,
  due_date date not null,
  due_time text,
  priority text not null default 'Normal',
  status text not null default 'Open' check (status in ('Open', 'Completed')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.inspections (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  property_id uuid references public.properties(id) on delete set null,
  phase text not null default 'Not Sure',
  preferred_date date not null,
  preferred_time text not null,
  status text not null default 'Requested' check (status in ('Requested', 'Scheduled', 'Completed', 'Rescheduled', 'Cancelled')),
  assigned_staff_id uuid references public.profiles(id) on delete set null,
  outcome_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_staff_id uuid references public.profiles(id) on delete set null,
  to_staff_id uuid references public.profiles(id) on delete set null,
  assigned_by uuid references public.profiles(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  applies_to text not null,
  min_initial_deposit_percent numeric(5, 2) not null default 0,
  duration_months integer not null default 0,
  frequency text not null,
  approved boolean not null default false,
  is_demo_plan boolean not null default true,
  notes text
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  sale_ref text not null unique,
  customer_id uuid not null references public.customers(id) on delete restrict,
  property_id uuid not null references public.properties(id) on delete restrict,
  purchase_type text not null,
  property_price numeric(16, 2) not null,
  initial_deposit numeric(16, 2) not null default 0,
  amount_paid numeric(16, 2) not null default 0,
  outstanding_balance numeric(16, 2) not null default 0,
  payment_plan_id uuid references public.payment_plans(id) on delete set null,
  recorded_by uuid references public.profiles(id) on delete set null,
  status text not null default 'Pending Approval',
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_ref text not null unique,
  sale_id uuid references public.sales(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  property_id uuid references public.properties(id) on delete set null,
  property_price numeric(16, 2) not null default 0,
  initial_deposit numeric(16, 2) not null default 0,
  outstanding_balance numeric(16, 2) not null default 0,
  amount_paid numeric(16, 2) not null default 0,
  payment_plan text,
  payment_frequency text,
  due_date date,
  payment_date date not null,
  receipt_ref text,
  status public.payment_status not null default 'Pending',
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'verified', 'rejected')),
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  recorded_by uuid references public.profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.investments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  phase text not null,
  property_id uuid references public.properties(id) on delete set null,
  model text not null check (model in ('compound_annual', 'fixed_return')),
  min_amount numeric(16, 2) not null default 0,
  default_duration_months integer not null default 12,
  illustrative_rate_percent numeric(6, 2) not null default 0,
  summary text,
  terms text,
  approved boolean not null default false,
  is_illustrative_demo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.investment_enquiries (
  id uuid primary key default gen_random_uuid(),
  enquiry_ref text not null unique,
  lead_id uuid not null references public.leads(id) on delete cascade,
  investment_id uuid references public.investments(id) on delete set null,
  amount numeric(16, 2) not null,
  duration_months integer not null,
  payment_preference text,
  objective text,
  projected_value numeric(16, 2),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.consultations (
  id uuid primary key default gen_random_uuid(),
  booking_ref text not null unique,
  lead_id uuid not null references public.leads(id) on delete cascade,
  consultation_type text not null,
  preferred_date date not null,
  preferred_time text not null,
  preferred_contact_method text not null,
  topic text not null,
  message text,
  fee_mode text not null default 'Free',
  fee_amount numeric(12, 2) not null default 0,
  status text not null default 'Pending Review',
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_role public.app_role not null,
  recipient_user_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  category text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details text,
  created_at timestamptz not null default now()
);

create table if not exists public.enquiry_consents (
  id uuid primary key default gen_random_uuid(),
  enquiry_ref text not null,
  lead_id uuid not null references public.leads(id) on delete cascade,
  customer_phone text not null,
  consent_text text not null,
  accepted_at timestamptz not null default now()
);

create table if not exists public.google_sheets_sync_logs (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  record_id text not null,
  idempotency_key text not null unique,
  status text not null check (status in ('pending', 'synced', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  synced_at timestamptz
);

create table if not exists public.follow_up_reports (
  id uuid primary key default gen_random_uuid(),
  report_ref text not null unique,
  lead_id uuid not null references public.leads(id) on delete cascade,
  staff_user_id uuid not null references public.profiles(id) on delete restrict,
  report_type text not null default 'follow_up' check (report_type in ('follow_up', 'additional')),
  contact_status text not null check (contact_status in ('Yes', 'No')),
  contact_method text not null,
  last_contacted_at timestamptz,
  customer_responsiveness text not null,
  customer_interest text not null,
  interest_level text not null,
  decision_stage text not null,
  inspection_requested text not null,
  expected_to_visit text not null,
  expected_visit_date date,
  payment_timeline text not null,
  discussion_summary text not null,
  customer_response text not null,
  next_action text not null,
  next_follow_up_at timestamptz,
  additional_remarks text,
  attachment_path text,
  review_status text not null default 'Pending CEO Review'
    check (review_status in ('Pending CEO Review', 'Confirmed by CEO', 'Requires Revision', 'Retained', 'Deleted')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.report_reviews (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.follow_up_reports(id) on delete cascade,
  reviewer_user_id uuid references public.profiles(id) on delete set null,
  review_action text not null check (review_action in ('confirm', 'request_revision', 'retain', 'delete', 'resubmit', 'staff_delete')),
  review_comment text,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 5. Indexes (idempotent)
-- -----------------------------------------------------------------------------
create index if not exists idx_property_images_property on public.property_images(property_id, sort_order);
create index if not exists idx_property_videos_property on public.property_videos(property_id, sort_order);
create index if not exists idx_properties_availability on public.properties(availability);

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

create index if not exists idx_follow_up_reports_lead on public.follow_up_reports(lead_id);
create index if not exists idx_follow_up_reports_staff on public.follow_up_reports(staff_user_id);
create index if not exists idx_follow_up_reports_status on public.follow_up_reports(review_status);

-- -----------------------------------------------------------------------------
-- 6. Staff-Code Sequence
-- -----------------------------------------------------------------------------
create sequence if not exists public.staff_code_seq start 1;

-- -----------------------------------------------------------------------------
-- 7. Functions (fixed search_path = public, pg_temp)
-- -----------------------------------------------------------------------------

-- 7.1 Active CEO role helper
create or replace function public.is_ceo()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'ceo'
      and status = 'active'
  );
$$;

-- 7.2 Active Manager or CEO role helper
create or replace function public.is_manager_or_ceo()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('ceo', 'manager')
      and status = 'active'
  );
$$;

-- 7.3 Sequential Staff Code generator (PGE-STAFF-0001, PGE-STAFF-0002, ...)
create or replace function public.generate_next_staff_code()
returns text
language sql
security definer
set search_path = public, pg_temp
as $$
  select 'PGE-STAFF-' || lpad(nextval('public.staff_code_seq')::text, 4, '0');
$$;

-- 7.4 Atomic authentication rate-limit check & increment
-- Single-statement INSERT ... ON CONFLICT ... DO UPDATE guarantees atomicity
-- under concurrent login attempts (no read-then-write race condition).
create or replace function public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_max_attempts integer,
  p_window_ms bigint,
  p_lock_duration_ms bigint default null
)
returns table (
  allowed boolean,
  retry_after_sec integer,
  attempts integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_window interval;
  v_lock interval;
  v_row public.auth_rate_limits%rowtype;
begin
  if p_bucket_key is null or length(trim(p_bucket_key)) = 0 then
    raise exception 'p_bucket_key must be non-empty';
  end if;
  if p_max_attempts < 1 then
    raise exception 'p_max_attempts must be >= 1';
  end if;
  if p_window_ms < 1000 then
    raise exception 'p_window_ms must be >= 1000';
  end if;

  v_window := (p_window_ms::double precision / 1000.0) * interval '1 second';
  v_lock := (coalesce(p_lock_duration_ms, p_window_ms)::double precision / 1000.0) * interval '1 second';

  insert into public.auth_rate_limits as rl (
    bucket_key,
    attempts,
    window_started_at,
    blocked_until
  )
  values (
    p_bucket_key,
    1,
    v_now,
    case when 1 > p_max_attempts then v_now + v_lock else null end
  )
  on conflict (bucket_key) do update
  set
    attempts = case
      when rl.blocked_until is not null and rl.blocked_until > v_now then rl.attempts
      when rl.blocked_until is not null and rl.blocked_until <= v_now then 1
      when (v_now - rl.window_started_at) > v_window then 1
      else rl.attempts + 1
    end,
    window_started_at = case
      when rl.blocked_until is not null and rl.blocked_until > v_now then rl.window_started_at
      when rl.blocked_until is not null and rl.blocked_until <= v_now then v_now
      when (v_now - rl.window_started_at) > v_window then v_now
      else rl.window_started_at
    end,
    blocked_until = case
      when rl.blocked_until is not null and rl.blocked_until > v_now then rl.blocked_until
      when (
        case
          when rl.blocked_until is not null and rl.blocked_until <= v_now then 1
          when (v_now - rl.window_started_at) > v_window then 1
          else rl.attempts + 1
        end
      ) > p_max_attempts then v_now + v_lock
      else null
    end
  returning * into v_row;

  if v_row.blocked_until is not null and v_row.blocked_until > v_now then
    return query select
      false,
      greatest(1, ceil(extract(epoch from (v_row.blocked_until - v_now)))::integer),
      v_row.attempts;
  else
    return query select true, 0, v_row.attempts;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Enable Row Level Security on ALL 26 public tables
-- -----------------------------------------------------------------------------
alter table public.app_state_records enable row level security;
alter table public.revoked_tokens enable row level security;
alter table public.auth_rate_limits enable row level security;
alter table public.staff_invitations enable row level security;
alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.property_images enable row level security;
alter table public.property_videos enable row level security;
alter table public.customers enable row level security;
alter table public.leads enable row level security;
alter table public.activities enable row level security;
alter table public.tasks enable row level security;
alter table public.inspections enable row level security;
alter table public.assignments enable row level security;
alter table public.payment_plans enable row level security;
alter table public.sales enable row level security;
alter table public.payments enable row level security;
alter table public.investments enable row level security;
alter table public.investment_enquiries enable row level security;
alter table public.consultations enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_events enable row level security;
alter table public.enquiry_consents enable row level security;
alter table public.google_sheets_sync_logs enable row level security;
alter table public.follow_up_reports enable row level security;
alter table public.report_reviews enable row level security;

-- -----------------------------------------------------------------------------
-- 9. Revoke Default Access & Grant Minimal Server-Side Privileges
-- -----------------------------------------------------------------------------
-- Remove default PUBLIC / anon / authenticated access on every table, sequence,
-- and function in public. The Express backend accesses Supabase exclusively via
-- service_role, keeping all client roles locked down by default.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- Prevent future objects created in public from inheriting anon/authenticated access
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

-- Grant the Express server (service_role) only what it needs
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on sequence public.staff_code_seq to service_role;

-- Helper functions used by RLS policies: allow authenticated & service_role only (NOT public/anon)
grant execute on function public.is_ceo() to authenticated, service_role;
grant execute on function public.is_manager_or_ceo() to authenticated, service_role;

-- Server-only operational functions: strictly service_role only
grant execute on function public.generate_next_staff_code() to service_role;
grant execute on function public.check_and_increment_rate_limit(text, integer, bigint, bigint) to service_role;

-- -----------------------------------------------------------------------------
-- 10. Defense-in-Depth RLS Policies (created idempotently without DROP)
-- -----------------------------------------------------------------------------
-- NOTE: Server-only tables (app_state_records, revoked_tokens, auth_rate_limits,
-- staff_invitations) intentionally have ZERO anon/authenticated policies.
-- Even if table GRANTs were ever loosened later, these policies constrain access.
do $$
declare
  p record;
begin
  for p in
    select * from (values
      -- profiles
      ('profiles', 'ceo_all_profiles', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('profiles', 'users_read_own_profile', 'for select using (id = auth.uid())'),
      ('profiles', 'manager_read_profiles', 'for select using (public.is_manager_or_ceo())'),

      -- properties
      ('properties', 'public_read_published_properties', 'for select using (availability = ''Published'')'),
      ('properties', 'ceo_all_properties', 'for all using (public.is_ceo()) with check (public.is_ceo())'),

      -- property_images
      ('property_images', 'public_read_published_property_images', 'for select using (exists (select 1 from public.properties pr where pr.id = property_id and pr.availability in (''Published'', ''Reserved'')))'),
      ('property_images', 'ceo_manage_property_images', 'for all using (public.is_ceo()) with check (public.is_ceo())'),

      -- property_videos
      ('property_videos', 'public_read_published_property_videos', 'for select using (exists (select 1 from public.properties pr where pr.id = property_id and pr.availability in (''Published'', ''Reserved'')))'),
      ('property_videos', 'ceo_manage_property_videos', 'for all using (public.is_ceo()) with check (public.is_ceo())'),

      -- customers
      ('customers', 'ceo_all_customers', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('customers', 'staff_own_customers_select', 'for select using (created_by = auth.uid() or assigned_staff_id = auth.uid())'),
      ('customers', 'staff_own_customers_insert', 'for insert with check (created_by = auth.uid())'),
      ('customers', 'staff_own_customers_update', 'for update using (created_by = auth.uid() or assigned_staff_id = auth.uid()) with check (created_by = auth.uid() or assigned_staff_id = auth.uid())'),

      -- leads
      ('leads', 'ceo_all_leads', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('leads', 'manager_read_leads', 'for select using (public.is_manager_or_ceo())'),
      ('leads', 'staff_own_leads_select', 'for select using (created_by = auth.uid() or assigned_staff_id = auth.uid())'),
      ('leads', 'staff_own_leads_insert', 'for insert with check (created_by = auth.uid() and assigned_staff_id = auth.uid())'),
      ('leads', 'staff_own_leads_update', 'for update using (created_by = auth.uid() or assigned_staff_id = auth.uid()) with check ((created_by = auth.uid() or assigned_staff_id = auth.uid()) and assigned_staff_id = auth.uid())'),

      -- activities
      ('activities', 'ceo_all_activities', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('activities', 'staff_own_activities_select', 'for select using (staff_id = auth.uid() or exists (select 1 from public.leads l where l.id = lead_id and (l.created_by = auth.uid() or l.assigned_staff_id = auth.uid())))'),
      ('activities', 'staff_own_activities_insert', 'for insert with check (staff_id = auth.uid() and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and (l.created_by = auth.uid() or l.assigned_staff_id = auth.uid()))))'),

      -- tasks
      ('tasks', 'ceo_all_tasks', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('tasks', 'staff_own_tasks_select', 'for select using (assigned_staff_id = auth.uid() or created_by = auth.uid())'),
      ('tasks', 'staff_own_tasks_insert', 'for insert with check (created_by = auth.uid())'),
      ('tasks', 'staff_own_tasks_update', 'for update using (assigned_staff_id = auth.uid() or created_by = auth.uid()) with check (assigned_staff_id = auth.uid() or created_by = auth.uid())'),

      -- inspections
      ('inspections', 'ceo_all_inspections', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('inspections', 'manager_read_inspections', 'for select using (public.is_manager_or_ceo())'),
      ('inspections', 'staff_assigned_inspections_select', 'for select using (assigned_staff_id = auth.uid())'),
      ('inspections', 'staff_assigned_inspections_update', 'for update using (assigned_staff_id = auth.uid()) with check (assigned_staff_id = auth.uid())'),

      -- assignments
      ('assignments', 'ceo_all_assignments', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('assignments', 'staff_read_own_assignments', 'for select using (from_staff_id = auth.uid() or to_staff_id = auth.uid())'),

      -- payment_plans
      ('payment_plans', 'public_read_approved_payment_plans', 'for select using (approved = true)'),
      ('payment_plans', 'ceo_all_payment_plans', 'for all using (public.is_ceo()) with check (public.is_ceo())'),

      -- sales
      ('sales', 'ceo_all_sales', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('sales', 'staff_read_own_sales', 'for select using (recorded_by = auth.uid())'),

      -- payments
      ('payments', 'ceo_all_payments', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('payments', 'staff_read_own_payments', 'for select using (recorded_by = auth.uid())'),
      ('payments', 'staff_insert_unverified_payments', 'for insert with check (recorded_by = auth.uid() and verification_status = ''unverified'')'),

      -- investments
      ('investments', 'public_read_approved_investments', 'for select using (approved = true)'),
      ('investments', 'ceo_all_investments', 'for all using (public.is_ceo()) with check (public.is_ceo())'),

      -- investment_enquiries
      ('investment_enquiries', 'ceo_all_investment_enquiries', 'for all using (public.is_ceo()) with check (public.is_ceo())'),

      -- consultations
      ('consultations', 'ceo_all_consultations', 'for all using (public.is_ceo()) with check (public.is_ceo())'),

      -- notifications
      ('notifications', 'ceo_all_notifications', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('notifications', 'users_read_own_notifications', 'for select using (recipient_user_id = auth.uid())'),
      ('notifications', 'users_update_own_notifications', 'for update using (recipient_user_id = auth.uid()) with check (recipient_user_id = auth.uid())'),

      -- audit_events (append-only via service_role; CEO read-only)
      ('audit_events', 'ceo_read_audit_events', 'for select using (public.is_ceo())'),

      -- enquiry_consents (immutable legal consent record; CEO read-only)
      ('enquiry_consents', 'ceo_read_enquiry_consents', 'for select using (public.is_ceo())'),

      -- google_sheets_sync_logs (service_role writes; CEO read-only)
      ('google_sheets_sync_logs', 'ceo_read_sheets_sync_logs', 'for select using (public.is_ceo())'),

      -- follow_up_reports
      ('follow_up_reports', 'ceo_all_reports', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('follow_up_reports', 'manager_read_follow_up_reports', 'for select using (public.is_manager_or_ceo() and deleted_at is null)'),
      ('follow_up_reports', 'staff_read_own_reports', 'for select using (staff_user_id = auth.uid() and deleted_at is null)'),
      ('follow_up_reports', 'staff_insert_reports', 'for insert with check (staff_user_id = auth.uid() and review_status = ''Pending CEO Review'' and exists (select 1 from public.leads l where l.id = lead_id and (l.created_by = auth.uid() or l.assigned_staff_id = auth.uid())))'),
      ('follow_up_reports', 'staff_update_own_pending_reports', 'for update using (staff_user_id = auth.uid() and review_status in (''Pending CEO Review'', ''Requires Revision'') and deleted_at is null) with check (review_status = ''Pending CEO Review'')'),

      -- report_reviews
      ('report_reviews', 'ceo_all_report_reviews', 'for all using (public.is_ceo()) with check (public.is_ceo())'),
      ('report_reviews', 'staff_read_own_report_reviews', 'for select using (exists (select 1 from public.follow_up_reports r where r.id = report_id and r.staff_user_id = auth.uid()))')
    ) as t(tbl, pol, clause)
  loop
    if not exists (
      select 1
      from pg_catalog.pg_policies
      where schemaname = 'public'
        and tablename = p.tbl
        and policyname = p.pol
    ) then
      execute format('create policy %I on public.%I %s', p.pol, p.tbl, p.clause);
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 11. Storage Bucket Policies (idempotent; runs only if storage.objects exists)
-- -----------------------------------------------------------------------------
do $$
declare
  sp record;
begin
  if exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'storage' and c.relname = 'objects'
  ) then
    for sp in
      select * from (values
        ('pge_public_read_property_images', 'for select using (bucket_id = ''property-images'')'),
        ('pge_ceo_write_property_images', 'for insert with check (bucket_id = ''property-images'' and public.is_ceo())'),
        ('pge_ceo_delete_property_images', 'for delete using (bucket_id = ''property-images'' and public.is_ceo())'),
        ('pge_public_read_property_videos', 'for select using (bucket_id = ''property-videos'')'),
        ('pge_ceo_write_property_videos', 'for insert with check (bucket_id = ''property-videos'' and public.is_ceo())'),
        ('pge_ceo_delete_property_videos', 'for delete using (bucket_id = ''property-videos'' and public.is_ceo())'),
        ('pge_ceo_manage_report_attachments', 'for all using (bucket_id = ''report-attachments'' and public.is_ceo()) with check (bucket_id = ''report-attachments'' and public.is_ceo())')
      ) as t(pol, clause)
    loop
      if not exists (
        select 1
        from pg_catalog.pg_policies
        where schemaname = 'storage'
          and tablename = 'objects'
          and policyname = sp.pol
      ) then
        execute format('create policy %I on storage.objects %s', sp.pol, sp.clause);
      end if;
    end loop;
  end if;
end $$;

commit;

-- End of 000_bootstrap_empty_database.sql
-- Next step: run supabase/setup/999_verify.sql (SELECT-only verification).
