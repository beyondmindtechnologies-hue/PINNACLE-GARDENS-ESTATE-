-- Pinnacle Garden Estate — Idempotent Migration 001:
-- 1) Durable server-side persistence table (public.app_state_records)
-- 2) Server-side token revocation table (public.revoked_tokens)
-- 3) Persistent auth rate-limit table (public.auth_rate_limits)
-- 4) Complete Row Level Security (RLS) policies across ALL tables
--
-- SAFE & NON-DESTRUCTIVE:
-- - Does NOT drop tables, truncate data, or overwrite existing rows.
-- - Uses IF NOT EXISTS / DROP POLICY IF EXISTS for safe re-runs.
-- - Run in Supabase SQL Editor ONLY after explicit review and backup.

-- ======================================================
-- 1. Durable server-side application state (service-role only)
-- ======================================================
create table if not exists public.app_state_records (
  collection text not null,
  record_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection, record_id)
);

create index if not exists idx_app_state_records_collection
  on public.app_state_records(collection);

alter table public.app_state_records enable row level security;
-- Intentionally NO anon/authenticated policies: strictly server service-role access only.

-- ======================================================
-- 2. Server-side token revocation (service-role only)
-- ======================================================
create table if not exists public.revoked_tokens (
  jti text primary key,
  user_id text not null,
  reason text not null default 'logout',
  revoked_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_revoked_tokens_expires_at
  on public.revoked_tokens(expires_at);

alter table public.revoked_tokens enable row level security;
-- Intentionally NO anon/authenticated policies: strictly server service-role access only.

-- ======================================================
-- 3. Persistent auth rate limits (service-role only)
-- ======================================================
create table if not exists public.auth_rate_limits (
  bucket_key text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz
);

alter table public.auth_rate_limits enable row level security;
-- Intentionally NO anon/authenticated policies: strictly server service-role access only.

-- ======================================================
-- 4. Complete RLS Policies Across ALL Relational Tables
-- ======================================================

-- Ensure RLS is enabled on every table (including payment_plans)
alter table if exists public.profiles enable row level security;
alter table if exists public.properties enable row level security;
alter table if exists public.property_images enable row level security;
alter table if exists public.customers enable row level security;
alter table if exists public.leads enable row level security;
alter table if exists public.activities enable row level security;
alter table if exists public.tasks enable row level security;
alter table if exists public.inspections enable row level security;
alter table if exists public.assignments enable row level security;
alter table if exists public.payment_plans enable row level security;
alter table if exists public.sales enable row level security;
alter table if exists public.payments enable row level security;
alter table if exists public.investments enable row level security;
alter table if exists public.investment_enquiries enable row level security;
alter table if exists public.consultations enable row level security;
alter table if exists public.notifications enable row level security;
alter table if exists public.audit_events enable row level security;
alter table if exists public.enquiry_consents enable row level security;
alter table if exists public.google_sheets_sync_logs enable row level security;
alter table if exists public.follow_up_reports enable row level security;
alter table if exists public.report_reviews enable row level security;

-- Helper role check (matches active CEO profile)
create or replace function public.is_ceo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'ceo' and status = 'active'
  );
$$;

-- profiles
drop policy if exists "ceo_all_profiles" on public.profiles;
create policy "ceo_all_profiles" on public.profiles
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "users_read_own_profile" on public.profiles;
create policy "users_read_own_profile" on public.profiles
  for select using (id = auth.uid());

-- properties (keep public read of Published only + CEO all)
drop policy if exists "public_read_published_properties" on public.properties;
create policy "public_read_published_properties" on public.properties
  for select using (availability = 'Published');

drop policy if exists "ceo_all_properties" on public.properties;
create policy "ceo_all_properties" on public.properties
  for all using (public.is_ceo()) with check (public.is_ceo());

-- property_images
drop policy if exists "public_read_published_property_images" on public.property_images;
create policy "public_read_published_property_images" on public.property_images
  for select using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and p.availability in ('Published', 'Reserved')
    )
  );

drop policy if exists "ceo_manage_property_images" on public.property_images;
create policy "ceo_manage_property_images" on public.property_images
  for all using (public.is_ceo()) with check (public.is_ceo());

-- customers
drop policy if exists "ceo_all_customers" on public.customers;
create policy "ceo_all_customers" on public.customers
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_own_customers_select" on public.customers;
create policy "staff_own_customers_select" on public.customers
  for select using (created_by = auth.uid() or assigned_staff_id = auth.uid());

drop policy if exists "staff_own_customers_insert" on public.customers;
create policy "staff_own_customers_insert" on public.customers
  for insert with check (created_by = auth.uid());

drop policy if exists "staff_own_customers_update" on public.customers;
create policy "staff_own_customers_update" on public.customers
  for update using (created_by = auth.uid() or assigned_staff_id = auth.uid())
  with check (created_by = auth.uid() or assigned_staff_id = auth.uid());

-- leads
drop policy if exists "ceo_all_leads" on public.leads;
create policy "ceo_all_leads" on public.leads
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_own_leads_select" on public.leads;
create policy "staff_own_leads_select" on public.leads
  for select using (created_by = auth.uid() or assigned_staff_id = auth.uid());

drop policy if exists "staff_own_leads_insert" on public.leads;
create policy "staff_own_leads_insert" on public.leads
  for insert with check (created_by = auth.uid() and assigned_staff_id = auth.uid());

drop policy if exists "staff_own_leads_update" on public.leads;
create policy "staff_own_leads_update" on public.leads
  for update using (created_by = auth.uid() or assigned_staff_id = auth.uid())
  with check (created_by = auth.uid() or assigned_staff_id = auth.uid());

-- activities
drop policy if exists "ceo_all_activities" on public.activities;
create policy "ceo_all_activities" on public.activities
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_own_activities_select" on public.activities;
create policy "staff_own_activities_select" on public.activities
  for select using (
    staff_id = auth.uid()
    or exists (
      select 1 from public.leads l
      where l.id = lead_id and (l.created_by = auth.uid() or l.assigned_staff_id = auth.uid())
    )
  );

drop policy if exists "staff_own_activities_insert" on public.activities;
create policy "staff_own_activities_insert" on public.activities
  for insert with check (
    staff_id = auth.uid()
    and (
      lead_id is null
      or exists (
        select 1 from public.leads l
        where l.id = lead_id and (l.created_by = auth.uid() or l.assigned_staff_id = auth.uid())
      )
    )
  );

-- tasks
drop policy if exists "ceo_all_tasks" on public.tasks;
create policy "ceo_all_tasks" on public.tasks
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_own_tasks_select" on public.tasks;
create policy "staff_own_tasks_select" on public.tasks
  for select using (assigned_staff_id = auth.uid() or created_by = auth.uid());

drop policy if exists "staff_own_tasks_insert" on public.tasks;
create policy "staff_own_tasks_insert" on public.tasks
  for insert with check (created_by = auth.uid());

drop policy if exists "staff_own_tasks_update" on public.tasks;
create policy "staff_own_tasks_update" on public.tasks
  for update using (assigned_staff_id = auth.uid() or created_by = auth.uid())
  with check (assigned_staff_id = auth.uid() or created_by = auth.uid());

-- inspections
drop policy if exists "ceo_all_inspections" on public.inspections;
create policy "ceo_all_inspections" on public.inspections
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_assigned_inspections_select" on public.inspections;
create policy "staff_assigned_inspections_select" on public.inspections
  for select using (assigned_staff_id = auth.uid());

drop policy if exists "staff_assigned_inspections_update" on public.inspections;
create policy "staff_assigned_inspections_update" on public.inspections
  for update using (assigned_staff_id = auth.uid())
  with check (assigned_staff_id = auth.uid());

-- assignments
drop policy if exists "ceo_all_assignments" on public.assignments;
create policy "ceo_all_assignments" on public.assignments
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_read_own_assignments" on public.assignments;
create policy "staff_read_own_assignments" on public.assignments
  for select using (from_staff_id = auth.uid() or to_staff_id = auth.uid());

-- payment_plans
drop policy if exists "public_read_approved_payment_plans" on public.payment_plans;
create policy "public_read_approved_payment_plans" on public.payment_plans
  for select using (approved = true);

drop policy if exists "ceo_all_payment_plans" on public.payment_plans;
create policy "ceo_all_payment_plans" on public.payment_plans
  for all using (public.is_ceo()) with check (public.is_ceo());

-- sales
drop policy if exists "ceo_all_sales" on public.sales;
create policy "ceo_all_sales" on public.sales
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_read_own_sales" on public.sales;
create policy "staff_read_own_sales" on public.sales
  for select using (recorded_by = auth.uid());

-- payments
drop policy if exists "ceo_all_payments" on public.payments;
create policy "ceo_all_payments" on public.payments
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_read_own_payments" on public.payments;
create policy "staff_read_own_payments" on public.payments
  for select using (recorded_by = auth.uid());

drop policy if exists "staff_insert_unverified_payments" on public.payments;
create policy "staff_insert_unverified_payments" on public.payments
  for insert with check (recorded_by = auth.uid() and verification_status = 'unverified');

-- investments
drop policy if exists "public_read_approved_investments" on public.investments;
create policy "public_read_approved_investments" on public.investments
  for select using (approved = true);

drop policy if exists "ceo_all_investments" on public.investments;
create policy "ceo_all_investments" on public.investments
  for all using (public.is_ceo()) with check (public.is_ceo());

-- investment_enquiries
drop policy if exists "ceo_all_investment_enquiries" on public.investment_enquiries;
create policy "ceo_all_investment_enquiries" on public.investment_enquiries
  for all using (public.is_ceo()) with check (public.is_ceo());

-- consultations
drop policy if exists "ceo_all_consultations" on public.consultations;
create policy "ceo_all_consultations" on public.consultations
  for all using (public.is_ceo()) with check (public.is_ceo());

-- notifications
drop policy if exists "ceo_all_notifications" on public.notifications;
create policy "ceo_all_notifications" on public.notifications
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "users_read_own_notifications" on public.notifications;
create policy "users_read_own_notifications" on public.notifications
  for select using (recipient_user_id = auth.uid());

drop policy if exists "users_update_own_notifications" on public.notifications;
create policy "users_update_own_notifications" on public.notifications
  for update using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());

-- audit_events (append-only via service-role; CEO read-only)
drop policy if exists "ceo_read_audit_events" on public.audit_events;
create policy "ceo_read_audit_events" on public.audit_events
  for select using (public.is_ceo());

-- enquiry_consents (immutable legal consent record; CEO read-only)
drop policy if exists "ceo_read_enquiry_consents" on public.enquiry_consents;
create policy "ceo_read_enquiry_consents" on public.enquiry_consents
  for select using (public.is_ceo());

-- google_sheets_sync_logs (CEO read-only; server service-role writes)
drop policy if exists "ceo_read_sheets_sync_logs" on public.google_sheets_sync_logs;
create policy "ceo_read_sheets_sync_logs" on public.google_sheets_sync_logs
  for select using (public.is_ceo());

-- follow_up_reports (idempotent reaffirmation)
drop policy if exists "staff_read_own_reports" on public.follow_up_reports;
create policy "staff_read_own_reports" on public.follow_up_reports
  for select using (staff_user_id = auth.uid() and deleted_at is null);

drop policy if exists "staff_insert_reports" on public.follow_up_reports;
create policy "staff_insert_reports" on public.follow_up_reports
  for insert with check (
    staff_user_id = auth.uid()
    and review_status = 'Pending CEO Review'
    and exists (
      select 1 from public.leads l
      where l.id = lead_id and (l.created_by = auth.uid() or l.assigned_staff_id = auth.uid())
    )
  );

drop policy if exists "staff_update_own_pending_reports" on public.follow_up_reports;
create policy "staff_update_own_pending_reports" on public.follow_up_reports
  for update using (
    staff_user_id = auth.uid()
    and review_status in ('Pending CEO Review', 'Requires Revision')
    and deleted_at is null
  )
  with check (review_status = 'Pending CEO Review');

drop policy if exists "ceo_all_reports" on public.follow_up_reports;
create policy "ceo_all_reports" on public.follow_up_reports
  for all using (public.is_ceo()) with check (public.is_ceo());

-- report_reviews
drop policy if exists "ceo_all_report_reviews" on public.report_reviews;
create policy "ceo_all_report_reviews" on public.report_reviews
  for all using (public.is_ceo()) with check (public.is_ceo());

drop policy if exists "staff_read_own_report_reviews" on public.report_reviews;
create policy "staff_read_own_report_reviews" on public.report_reviews
  for select using (
    exists (
      select 1 from public.follow_up_reports r
      where r.id = report_id and r.staff_user_id = auth.uid()
    )
  );

-- Storage bucket notes (already verified in app):
-- - "property-images": PUBLIC read, 5 MB max, image/jpeg, image/png, image/webp
-- - "report-attachments": PRIVATE, 5 MB max, pdf/jpg/png/docx (served via authenticated backend only)
