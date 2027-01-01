# Pinnacle Gardens Estate — Empty Database Setup Review & Runbook

> **Status:** Files prepared for review only. **No SQL has been executed, no data has been imported, no environment variable has been changed, and nothing has been pushed or deployed.**
> All live Supabase execution behavior is **UNVERIFIED** until run by the owner.

---

## 1. Run Order (Owner Checklist)

1. **Confirm backup:** Keep `data/db.json` and `data/db.backup.20261228201334.json` untouched.
2. **Run `supabase/setup/000_bootstrap_empty_database.sql`:**
   - Paste into the Supabase SQL Editor (branch `main`).
   - *Transaction note (**UNVERIFIED** in live SQL Editor):* Step 0 (the `app_role` creation check and `ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'manager';`) sits **outside** `begin; ... commit;`. If your SQL editor wraps a full paste in a single transaction, run the Step 0 block first on its own, then run `begin; ... commit;`.
3. **Run `supabase/setup/999_verify.sql`:**
   - `SELECT` statements only (read-only).
   - Confirm every row reports **`PASS`**, `expected_tables_present = 26`, `expected_tables_total = 26`, and `expected_tables_with_rls = 26`.
4. **Dry-run the data import (read-only):**
   - Run `npx tsx scripts/migrate-to-supabase.ts` (without `--apply`).
   - Confirm the expected local counts listed in Section 4 below and confirm remote `public.app_state_records` is reachable.
5. **Stop and approve before importing (`--apply`):**
   - Do **not** run `--apply` until you have reviewed `999_verify.sql` results and the dry-run output.

---

## 2. Line-by-Line Access-Rule Notes (`000_bootstrap_empty_database.sql`)

Every statement that changes who can read, write, or execute objects is explained below in plain English.

### Functions (`SECURITY DEFINER` & `search_path`)
- **`public.is_ceo()` (`set search_path = public, pg_temp`)**: Checks if the logged-in user (`auth.uid()`) has an active `'ceo'` row in `public.profiles`. Fixing `search_path` prevents a caller from hijacking table/function lookup with a temporary schema.
- **`public.is_manager_or_ceo()` (`set search_path = public, pg_temp`)**: Same pattern, returning true for active `'ceo'` or `'manager'` profiles.
- **`public.generate_next_staff_code()` (`set search_path = public, pg_temp`)**: Pulls the next number from `public.staff_code_seq` and formats `PGE-STAFF-0001`, etc. Fixed `search_path` prevents object spoofing.
- **`public.check_and_increment_rate_limit(...)` (`set search_path = public, pg_temp`)**: Performs a single atomic `INSERT ... ON CONFLICT ... DO UPDATE` on `public.auth_rate_limits` so simultaneous login attempts cannot race past the limit. *Note:* The current Express backend (`server/auth.ts`) still reads/upserts `auth_rate_limits` directly rather than calling this RPC; switching to `.rpc()` is a recommended future improvement (left unchanged here to preserve existing routes/code).

### Enabling Row Level Security (Section 8)
- **`alter table public.<table> enable row level security;` (all 26 tables)**: Turns on row-by-row access filtering on every table in `public` (`app_state_records`, `revoked_tokens`, `auth_rate_limits`, `staff_invitations`, `profiles`, `properties`, `property_images`, `property_videos`, `customers`, `leads`, `activities`, `tasks`, `inspections`, `assignments`, `payment_plans`, `sales`, `payments`, `investments`, `investment_enquiries`, `consultations`, `notifications`, `audit_events`, `enquiry_consents`, `google_sheets_sync_logs`, `follow_up_reports`, `report_reviews`). With RLS enabled and no matching policy, client roles are denied access by default.

### Revokes & Grants (Section 9)
- **`revoke all on all tables in schema public from public, anon, authenticated;`**: Strips default read/write/delete rights on every table from anonymous visitors and logged-in browser tokens so access only flows through the server.
- **`revoke all on all sequences in schema public from public, anon, authenticated;`**: Prevents browser clients from reading or advancing `staff_code_seq` directly.
- **`revoke all on all functions in schema public from public, anon, authenticated;`**: Removes default `EXECUTE` permissions (PostgreSQL normally grants `EXECUTE` to `PUBLIC` automatically on newly created functions).
- **`alter default privileges in schema public revoke all on tables/sequences/functions from public, anon, authenticated;`**: Ensures any table, sequence, or function created later by the same owner role does not accidentally open access to browser clients.
- **`grant usage on schema public to service_role;`**: Lets the Express server's `service_role` key see objects in the `public` schema.
- **`grant select, insert, update, delete on all tables in schema public to service_role;`**: Gives the Express server only the CRUD permissions it needs (no `TRUNCATE`, `REFERENCES`, or `TRIGGER`).
- **`grant usage, select on sequence public.staff_code_seq to service_role;`**: Lets the server advance and read the staff-code sequence.
- **`grant execute on function public.is_ceo() to authenticated, service_role;`**: Allows RLS policies evaluated for authenticated users (and server checks) to call the active-CEO check, while keeping `PUBLIC` and `anon` blocked.
- **`grant execute on function public.is_manager_or_ceo() to authenticated, service_role;`**: Same reasoning for the manager/CEO check.
- **`grant execute on function public.generate_next_staff_code() to service_role;`**: Restricts staff-code generation strictly to the backend server.
- **`grant execute on function public.check_and_increment_rate_limit(text, integer, bigint, bigint) to service_role;`**: Restricts rate-limit mutations strictly to the backend server so clients cannot manipulate or probe lockout counters.

### Defense-in-Depth Table Policies (Section 10)
*(Note: Because table `GRANT`s are revoked from `anon` and `authenticated` in Section 9, these policies act as a second lock — even if grants were ever opened later, browser clients would still be bounded by these rules. The 4 server-only tables `app_state_records`, `revoked_tokens`, `auth_rate_limits`, and `staff_invitations` intentionally have **zero** policies.)*

- **`profiles`**:
  - `ceo_all_profiles`: Active CEO can read/manage all profiles.
  - `users_read_own_profile`: Any logged-in user can read only their own row (`id = auth.uid()`). No self-update policy is created, preventing role/status self-escalation.
  - `manager_read_profiles`: Active manager or CEO can read staff profiles (read-only for managers).
- **`properties`**:
  - `public_read_published_properties`: Only `'Published'` listings are readable if direct reads are ever enabled.
  - `ceo_all_properties`: Active CEO has full access.
- **`property_images` & `property_videos`**:
  - `public_read_published_property_images` / `public_read_published_property_videos`: Readable only when parent property is `'Published'` or `'Reserved'`.
  - `ceo_manage_property_images` / `ceo_manage_property_videos`: Active CEO has full write/manage access.
- **`customers`**:
  - `ceo_all_customers`: Active CEO has full access.
  - `staff_own_customers_select` / `insert` / `update`: Staff can only see/edit customers they created or are assigned to, and can only insert rows where `created_by = auth.uid()`.
- **`leads`**:
  - `ceo_all_leads`: Active CEO has full access.
  - `manager_read_leads`: Active manager or CEO can view all leads.
  - `staff_own_leads_select` / `insert` / `update`: Staff can only read/insert/update leads they own; updates cannot reassign `assigned_staff_id` away from themselves.
- **`activities`**:
  - `ceo_all_activities`: Active CEO has full access.
  - `staff_own_activities_select` / `insert`: Staff see/log activities only for themselves or leads they own.
- **`tasks`**:
  - `ceo_all_tasks`: Active CEO has full access.
  - `staff_own_tasks_select` / `insert` / `update`: Staff see/update only tasks they created or are assigned.
- **`inspections`**:
  - `ceo_all_inspections`: Active CEO has full access.
  - `manager_read_inspections`: Active manager or CEO can view all inspections.
  - `staff_assigned_inspections_select` / `update`: Staff see/update only inspections assigned to them.
- **`assignments`**:
  - `ceo_all_assignments`: Active CEO has full access.
  - `staff_read_own_assignments`: Staff can read assignment history involving them (`from_staff_id` or `to_staff_id`).
- **`payment_plans` & `investments`**:
  - `public_read_approved_payment_plans` / `public_read_approved_investments`: Readable only where `approved = true`.
  - `ceo_all_payment_plans` / `ceo_all_investments`: Active CEO has full access.
- **`sales`**:
  - `ceo_all_sales`: Active CEO has full access.
  - `staff_read_own_sales`: Staff can read only sales they recorded (`recorded_by = auth.uid()`).
- **`payments`**:
  - `ceo_all_payments`: Active CEO has full access.
  - `staff_read_own_payments`: Staff can read only payments they recorded.
  - `staff_insert_unverified_payments`: Staff can only insert payments marked `'unverified'` under their own user ID (cannot self-verify).
- **`investment_enquiries` & `consultations`**:
  - `ceo_all_investment_enquiries` / `ceo_all_consultations`: Active CEO has full access; no staff/public access.
- **`notifications`**:
  - `ceo_all_notifications`: Active CEO has full access.
  - `users_read_own_notifications` / `users_update_own_notifications`: Users can only read/update notifications addressed to them.
- **`audit_events`, `enquiry_consents`, `google_sheets_sync_logs`**:
  - `ceo_read_audit_events` / `ceo_read_enquiry_consents` / `ceo_read_sheets_sync_logs`: Read-only for active CEO; inserts happen only through the backend `service_role` (append-only audit/consent trail).
- **`follow_up_reports`**:
  - `ceo_all_reports`: Active CEO has full review access.
  - `manager_read_follow_up_reports`: Active manager or CEO can read non-deleted reports.
  - `staff_read_own_reports`: Staff can read only their own non-deleted reports.
  - `staff_insert_reports`: Staff can submit reports only for leads they own, forced to start at `'Pending CEO Review'`.
  - `staff_update_own_pending_reports`: Staff can edit only their own non-deleted reports while `'Pending CEO Review'` or `'Requires Revision'`, and cannot mark them confirmed.
- **`report_reviews`**:
  - `ceo_all_report_reviews`: Active CEO has full access.
  - `staff_read_own_report_reviews`: Staff can read review entries only for their own reports.

### Storage Policies on `storage.objects` (Section 11)
*(Guarded so it runs only if the Supabase `storage.objects` table exists. **UNVERIFIED** against live Storage until run.)*
- **`pge_public_read_property_images` / `pge_public_read_property_videos`**: Allows reading objects in `property-images` and `property-videos` buckets (public catalog media).
- **`pge_ceo_write_property_images` / `pge_ceo_delete_property_images`**: Restricts direct upload and delete in `property-images` to active CEO (server `service_role` bypasses RLS).
- **`pge_ceo_write_property_videos` / `pge_ceo_delete_property_videos`**: Same for `property-videos`.
- **`pge_ceo_manage_report_attachments`**: Keeps `report-attachments` private (no public `SELECT` policy); only active CEO or server `service_role` can access files.

---

## 3. Review of Existing Migration Files (`001`, `002`, `003`)

| Existing File | Covered by `000_bootstrap_empty_database.sql`? | What Must Be Left Out / Why |
|---|---|---|
| `supabase/schema.sql` | **Fully covered** (all 21 relational tables + extended `profiles` columns, 5 enums, `staff_code_seq`, `generate_next_staff_code()`, `is_ceo()`, core indexes & policies). | Leave out running separately on an empty DB if using `000`, because `schema.sql` has no `IF NOT EXISTS` guards on enums/tables/policies and originally lacked fixed `search_path` on `is_ceo()` and `generate_next_staff_code()`. |
| `supabase/migrations/001_persistence_and_rls.sql` | **Fully covered** (`app_state_records`, `revoked_tokens`, `auth_rate_limits`, `is_ceo()` with fixed `search_path`, all RLS enablement & policies). | **Do NOT run on an empty DB.** It has no transaction wrapper, assumes all relational tables from `schema.sql` already exist, uses `DROP POLICY IF EXISTS`, and does not revoke default `anon`/`authenticated` table or function privileges. |
| `supabase/migrations/002_property_videos_and_indexes.sql` | **Fully covered** (`property_videos` table, all 13 CRM/operations performance indexes, `property_videos` RLS policies). | **Leave out if using `000`.** It uses `DROP POLICY IF EXISTS` and assumes `properties`, `leads`, `inspections`, `tasks`, `payments`, and `activities` already exist. |
| `supabase/migrations/003_staff_invitations_and_rls.sql` | **Fully covered** (`'manager'` enum value outside transaction, `is_manager_or_ceo()`, `staff_invitations` table + partial unique pending email index, hardened `profiles` & `leads` policies, manager read policies, idempotent `storage.objects` policies). | **Leave out if using `000`.** It uses `DROP POLICY IF EXISTS`, does not revoke default `PUBLIC`/`anon`/`authenticated` `EXECUTE` grants on `is_ceo()` / `is_manager_or_ceo()`, and assumes `public.app_role`, `public.profiles`, `public.leads`, `public.inspections`, and `public.follow_up_reports` already exist. |

---

## 4. Data Import Plan (Dry-Run Only — Do NOT Run `--apply` Yet)

### Script & Command
```bash
# Dry-run ONLY (read-only; prints local counts & checks remote table existence):
npx tsx scripts/migrate-to-supabase.ts
```
*(Required env vars by name only: `SUPABASE_URL` or `VITE_SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.)*

### Expected Counts from `data/db.json` (verified read-only locally)
| Collection in `public.app_state_records` | Expected Rows |
|---|---|
| `properties` | **17** |
| `paymentPlans` | **4** |
| `investments` | **3** |
| `auditEvents` | **13** |
| `__singleton__` (`settings`) | **1** |
| `__singleton__` (`sheetsConfig`) | **1** |
| All other 16 array collections (`profiles`, `customers`, `leads`, `followUpReports`, `reportReviews`, `activities`, `tasks`, `inspections`, `assignments`, `sales`, `payments`, `investmentEnquiries`, `consultations`, `notifications`, `enquiryConsents`, `sheetsSyncLogs`) | **0** |
| **Total rows planned for upsert into `public.app_state_records`** | **39** |

- **Backup confirmation:** `data/db.backup.20261228201334.json` matches the same non-empty counts (`properties=17`, `paymentPlans=4`, `investments=3`, `auditEvents=13`).
- **Minor gap noted:** `scripts/migrate-to-supabase.ts` does not currently list `'staffInvitations'` in its `ARRAY_COLLECTIONS` array. Because `data/db.json` currently has no `staffInvitations` records, this does not affect the initial import (`0` rows affected).
- **Important:** Do **not** run `npx tsx scripts/migrate-to-supabase.ts --apply` until `000` and `999` both succeed and you give written approval.

---

## 5. Items Marked `UNVERIFIED`
- Live PostgreSQL execution of `supabase/setup/000_bootstrap_empty_database.sql` in the Supabase SQL Editor (especially whether the SQL Editor treats Step 0 before `begin;` as auto-committed statements or requires running Step 0 separately first).
- Live execution of `supabase/setup/999_verify.sql` against branch `main`.
- Live existence/state of `storage.objects` and Storage buckets (`property-images`, `property-videos`, `report-attachments`).
- Live connectivity and row count returned by `npx tsx scripts/migrate-to-supabase.ts` dry-run against branch `main`.
