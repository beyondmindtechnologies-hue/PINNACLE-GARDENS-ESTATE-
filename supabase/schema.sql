-- Pinnacle Garden Estate — Reference PostgreSQL / Supabase Schema (with RLS)
-- All 19 relational entities specified for external Supabase deployment.

create extension if not exists "pgcrypto";

create type public.app_role as enum ('ceo', 'staff');
create type public.account_status as enum ('active', 'inactive', 'suspended', 'dismissed');
create type public.property_status as enum ('Draft', 'Published', 'Reserved', 'Sold', 'Rented', 'Unavailable', 'Archived');
create type public.lead_stage as enum ('New', 'Contacted', 'Inspection', 'Negotiation', 'Converted', 'Lost');
create type public.payment_status as enum ('Pending', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  phone text,
  role public.app_role not null default 'staff',
  department text not null default 'Sales & Advisory',
  status public.account_status not null default 'active',
  must_change_password boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.properties (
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

create table public.property_images (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  storage_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.customers (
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

create table public.leads (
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

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  staff_id uuid references public.profiles(id) on delete set null,
  activity_type text not null,
  origin text not null check (origin in ('system', 'manual')),
  summary text not null,
  created_at timestamptz not null default now()
);

create table public.tasks (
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

create table public.inspections (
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

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_staff_id uuid references public.profiles(id) on delete set null,
  to_staff_id uuid references public.profiles(id) on delete set null,
  assigned_by uuid references public.profiles(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create table public.payment_plans (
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

create table public.sales (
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

create table public.payments (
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

create table public.investments (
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

create table public.investment_enquiries (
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

create table public.consultations (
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

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_role public.app_role not null,
  recipient_user_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  category text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details text,
  created_at timestamptz not null default now()
);

create table public.enquiry_consents (
  id uuid primary key default gen_random_uuid(),
  enquiry_ref text not null,
  lead_id uuid not null references public.leads(id) on delete cascade,
  customer_phone text not null,
  consent_text text not null,
  accepted_at timestamptz not null default now()
);

create table public.google_sheets_sync_logs (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  record_id text not null,
  idempotency_key text not null unique,
  status text not null check (status in ('pending', 'synced', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  synced_at timestamptz
);

-- Enable RLS across all internal tables
alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.customers enable row level security;
alter table public.leads enable row level security;
alter table public.activities enable row level security;
alter table public.tasks enable row level security;
alter table public.inspections enable row level security;
alter table public.assignments enable row level security;
alter table public.sales enable row level security;
alter table public.payments enable row level security;
alter table public.investments enable row level security;
alter table public.investment_enquiries enable row level security;
alter table public.consultations enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_events enable row level security;
alter table public.enquiry_consents enable row level security;
alter table public.google_sheets_sync_logs enable row level security;

-- Helper role check
create or replace function public.is_ceo()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'ceo' and status = 'active'
  );
$$;

-- Public read of published properties only
create policy "public_read_published_properties" on public.properties
  for select using (availability = 'Published');

-- CEO full access examples
create policy "ceo_all_properties" on public.properties
  for all using (public.is_ceo()) with check (public.is_ceo());

create policy "ceo_all_leads" on public.leads
  for all using (public.is_ceo()) with check (public.is_ceo());

create policy "staff_own_leads_select" on public.leads
  for select using (created_by = auth.uid() or assigned_staff_id = auth.uid());

create policy "staff_own_leads_insert" on public.leads
  for insert with check (created_by = auth.uid() and assigned_staff_id = auth.uid());

-- Extended staff metadata on profiles
alter table public.profiles add column if not exists staff_id text unique;
alter table public.profiles add column if not exists job_position text default 'Sales Officer';
alter table public.profiles add column if not exists employment_status text default 'Active';
alter table public.profiles add column if not exists date_joined date default current_date;

-- Follow-up & Additional Reports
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

create index if not exists idx_follow_up_reports_lead on public.follow_up_reports(lead_id);
create index if not exists idx_follow_up_reports_staff on public.follow_up_reports(staff_user_id);
create index if not exists idx_follow_up_reports_status on public.follow_up_reports(review_status);

alter table public.follow_up_reports enable row level security;
alter table public.report_reviews enable row level security;

-- Staff: read own active reports, submit reports for accessible leads, edit own pending/revision reports, never confirm
create policy "staff_read_own_reports" on public.follow_up_reports
  for select using (staff_user_id = auth.uid() and deleted_at is null);

create policy "staff_insert_reports" on public.follow_up_reports
  for insert with check (
    staff_user_id = auth.uid()
    and review_status = 'Pending CEO Review'
    and exists (
      select 1 from public.leads l
      where l.id = lead_id and (l.created_by = auth.uid() or l.assigned_staff_id = auth.uid())
    )
  );

create policy "staff_update_own_pending_reports" on public.follow_up_reports
  for update using (
    staff_user_id = auth.uid()
    and review_status in ('Pending CEO Review', 'Requires Revision')
    and deleted_at is null
  )
  with check (review_status = 'Pending CEO Review');

-- CEO: full review access to all reports & review history
create policy "ceo_all_reports" on public.follow_up_reports
  for all using (public.is_ceo()) with check (public.is_ceo());

create policy "ceo_all_report_reviews" on public.report_reviews
  for all using (public.is_ceo()) with check (public.is_ceo());

create policy "staff_read_own_report_reviews" on public.report_reviews
  for select using (
    exists (
      select 1 from public.follow_up_reports r
      where r.id = report_id and r.staff_user_id = auth.uid()
    )
  );

-- Unique sequential Staff Code generator (PGE-STAFF-0001, PGE-STAFF-0002, ...)
create sequence if not exists public.staff_code_seq start 1;

create or replace function public.generate_next_staff_code()
returns text language sql security definer as $$
  select 'PGE-STAFF-' || lpad(nextval('public.staff_code_seq')::text, 4, '0');
$$;

-- Property Images gallery table RLS & indexing
create index if not exists idx_property_images_property on public.property_images(property_id, sort_order);
alter table public.property_images enable row level security;

create policy "public_read_published_property_images" on public.property_images
  for select using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and p.availability in ('Published', 'Reserved')
    )
  );

create policy "ceo_manage_property_images" on public.property_images
  for all using (public.is_ceo()) with check (public.is_ceo());

-- Supabase Storage bucket setup notes (configure in Supabase Dashboard -> Storage):
-- 1) Bucket: "property-images" (PUBLIC read, CEO-only upload/update/delete, allowed MIME: image/jpeg, image/png, image/webp, max 5 MB)
-- 2) Bucket: "report-attachments" (PRIVATE, authenticated owner or CEO read/download only, allowed MIME: pdf/jpg/png/docx, max 5 MB)

-- NOTE: Complete RLS policies for all remaining tables (profiles, customers, leads update,
-- activities, tasks, inspections, assignments, payment_plans, sales, payments, investments,
-- investment_enquiries, consultations, notifications, audit_events, enquiry_consents,
-- google_sheets_sync_logs) plus service-role persistence tables (app_state_records,
-- revoked_tokens, auth_rate_limits) are defined idempotently in:
--   supabase/migrations/001_persistence_and_rls.sql



