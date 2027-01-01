-- =============================================================================
-- Pinnacle Gardens Estate — 999_verify.sql
-- =============================================================================
-- READ-ONLY VERIFICATION (SELECT statements only).
-- Safe to run on an empty OR bootstrapped database; makes zero changes.
-- Reports PASS or FAIL for every expected table, RLS flag, privilege boundary,
-- enum type, sequence, function, search_path, and critical index.
-- =============================================================================

with expected_tables (table_name, table_group) as (
  values
    -- Server-only operational tables (4)
    ('app_state_records', 'server_only'),
    ('revoked_tokens', 'server_only'),
    ('auth_rate_limits', 'server_only'),
    ('staff_invitations', 'server_only'),
    -- Relational domain tables (22)
    ('profiles', 'relational'),
    ('properties', 'relational'),
    ('property_images', 'relational'),
    ('property_videos', 'relational'),
    ('customers', 'relational'),
    ('leads', 'relational'),
    ('activities', 'relational'),
    ('tasks', 'relational'),
    ('inspections', 'relational'),
    ('assignments', 'relational'),
    ('payment_plans', 'relational'),
    ('sales', 'relational'),
    ('payments', 'relational'),
    ('investments', 'relational'),
    ('investment_enquiries', 'relational'),
    ('consultations', 'relational'),
    ('notifications', 'relational'),
    ('audit_events', 'relational'),
    ('enquiry_consents', 'relational'),
    ('google_sheets_sync_logs', 'relational'),
    ('follow_up_reports', 'relational'),
    ('report_reviews', 'relational')
),
expected_enums (enum_name, required_value) as (
  values
    ('app_role', 'ceo'),
    ('app_role', 'staff'),
    ('app_role', 'manager'),
    ('account_status', 'active'),
    ('property_status', 'Published'),
    ('lead_stage', 'New'),
    ('payment_status', 'Pending')
),
expected_functions (fn_signature, fn_name, allow_authenticated_exec) as (
  values
    ('public.is_ceo()', 'is_ceo', true),
    ('public.is_manager_or_ceo()', 'is_manager_or_ceo', true),
    ('public.generate_next_staff_code()', 'generate_next_staff_code', false),
    ('public.check_and_increment_rate_limit(text,integer,bigint,bigint)', 'check_and_increment_rate_limit', false)
),
expected_indexes (index_name) as (
  values
    ('idx_app_state_records_collection'),
    ('idx_revoked_tokens_expires_at'),
    ('idx_staff_invitations_email'),
    ('idx_staff_invitations_status_expires'),
    ('idx_staff_invitations_unique_pending_email'),
    ('idx_property_images_property'),
    ('idx_property_videos_property'),
    ('idx_properties_availability'),
    ('idx_leads_stage'),
    ('idx_leads_assigned_staff'),
    ('idx_leads_property'),
    ('idx_leads_created_at'),
    ('idx_inspections_date'),
    ('idx_inspections_status'),
    ('idx_inspections_assigned_staff'),
    ('idx_tasks_assigned_due'),
    ('idx_tasks_status'),
    ('idx_payments_verification'),
    ('idx_payments_date'),
    ('idx_activities_lead_created'),
    ('idx_follow_up_reports_lead'),
    ('idx_follow_up_reports_staff'),
    ('idx_follow_up_reports_status')
),
checks (category, object_name, status, detail) as (
  -- 1. Tables exist
  select
    'table_exists',
    'public.' || et.table_name,
    case when c.oid is not null then 'PASS' else 'FAIL' end,
    case when c.oid is not null then et.table_group || ' table present' else 'MISSING table' end
  from expected_tables et
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = et.table_name and c.relkind = 'r'

  union all

  -- 2. RLS enabled on every expected table
  select
    'table_rls',
    'public.' || et.table_name,
    case when coalesce(c.relrowsecurity, false) then 'PASS' else 'FAIL' end,
    case
      when c.oid is null then 'MISSING table'
      when c.relrowsecurity then 'RLS enabled'
      else 'RLS DISABLED'
    end
  from expected_tables et
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = et.table_name and c.relkind = 'r'

  union all

  -- 3. Default anon/authenticated table access revoked
  select
    'table_grants_locked',
    'public.' || et.table_name,
    case
      when c.oid is null then 'FAIL'
      when (
        has_table_privilege('anon', c.oid, 'SELECT')
        or has_table_privilege('anon', c.oid, 'INSERT')
        or has_table_privilege('anon', c.oid, 'UPDATE')
        or has_table_privilege('anon', c.oid, 'DELETE')
        or has_table_privilege('authenticated', c.oid, 'SELECT')
        or has_table_privilege('authenticated', c.oid, 'INSERT')
        or has_table_privilege('authenticated', c.oid, 'UPDATE')
        or has_table_privilege('authenticated', c.oid, 'DELETE')
      ) then 'FAIL'
      else 'PASS'
    end,
    case
      when c.oid is null then 'MISSING table'
      when (
        has_table_privilege('anon', c.oid, 'SELECT')
        or has_table_privilege('anon', c.oid, 'INSERT')
        or has_table_privilege('anon', c.oid, 'UPDATE')
        or has_table_privilege('anon', c.oid, 'DELETE')
      ) then 'anon STILL has privileges'
      when (
        has_table_privilege('authenticated', c.oid, 'SELECT')
        or has_table_privilege('authenticated', c.oid, 'INSERT')
        or has_table_privilege('authenticated', c.oid, 'UPDATE')
        or has_table_privilege('authenticated', c.oid, 'DELETE')
      ) then 'authenticated STILL has privileges'
      else 'anon & authenticated revoked'
    end
  from expected_tables et
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = et.table_name and c.relkind = 'r'

  union all

  -- 4. service_role has CRUD grants on every expected table
  select
    'table_service_role_grant',
    'public.' || et.table_name,
    case
      when c.oid is null then 'FAIL'
      when (
        has_table_privilege('service_role', c.oid, 'SELECT')
        and has_table_privilege('service_role', c.oid, 'INSERT')
        and has_table_privilege('service_role', c.oid, 'UPDATE')
        and has_table_privilege('service_role', c.oid, 'DELETE')
      ) then 'PASS'
      else 'FAIL'
    end,
    case
      when c.oid is null then 'MISSING table'
      when (
        has_table_privilege('service_role', c.oid, 'SELECT')
        and has_table_privilege('service_role', c.oid, 'INSERT')
        and has_table_privilege('service_role', c.oid, 'UPDATE')
        and has_table_privilege('service_role', c.oid, 'DELETE')
      ) then 'service_role has SELECT, INSERT, UPDATE, DELETE'
      else 'service_role missing one or more CRUD grants'
    end
  from expected_tables et
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = et.table_name and c.relkind = 'r'

  union all

  -- 5. Server-only tables must have ZERO RLS policies for anon/authenticated
  select
    'server_only_zero_policies',
    'public.' || et.table_name,
    case
      when c.oid is null then 'FAIL'
      when count(pol.policyname) = 0 then 'PASS'
      else 'FAIL'
    end,
    case
      when c.oid is null then 'MISSING table'
      when count(pol.policyname) = 0 then '0 policies (service_role only)'
      else count(pol.policyname)::text || ' unexpected policy(ies) present'
    end
  from expected_tables et
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = et.table_name and c.relkind = 'r'
  left join pg_catalog.pg_policies pol on pol.schemaname = 'public' and pol.tablename = et.table_name
  where et.table_group = 'server_only'
  group by et.table_name, c.oid

  union all

  -- 6. Enum types & required values
  select
    'enum_type',
    'public.' || ee.enum_name || ' (' || ee.required_value || ')',
    case when e.oid is not null then 'PASS' else 'FAIL' end,
    case when e.oid is not null then 'enum value present' else 'MISSING enum or value' end
  from expected_enums ee
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_type t on t.typnamespace = n.oid and t.typname = ee.enum_name
  left join pg_catalog.pg_enum e on e.enumtypid = t.oid and e.enumlabel = ee.required_value

  union all

  -- 7. Staff-code sequence exists and is locked to service_role
  select
    'sequence',
    'public.staff_code_seq',
    case
      when s.oid is not null
        and has_sequence_privilege('service_role', s.oid, 'USAGE')
        and not has_sequence_privilege('anon', s.oid, 'USAGE')
        and not has_sequence_privilege('authenticated', s.oid, 'USAGE')
      then 'PASS'
      else 'FAIL'
    end,
    case
      when s.oid is null then 'MISSING sequence'
      when not has_sequence_privilege('service_role', s.oid, 'USAGE') then 'service_role missing USAGE'
      when has_sequence_privilege('anon', s.oid, 'USAGE') then 'anon has USAGE'
      when has_sequence_privilege('authenticated', s.oid, 'USAGE') then 'authenticated has USAGE'
      else 'present; service_role only'
    end
  from (
    select c.oid
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'staff_code_seq' and c.relkind = 'S'
  ) s
  right join (select 1) dummy on true

  union all

  -- 8. Functions exist, SECURITY DEFINER, fixed search_path, EXECUTE privileges
  select
    'function_security',
    ef.fn_signature,
    case
      when p.oid is not null
        and p.prosecdef
        and exists (
          select 1 from unnest(coalesce(p.proconfig, array[]::text[])) cfg
          where cfg like 'search_path=%'
        )
        and has_function_privilege('service_role', p.oid, 'EXECUTE')
        and not has_function_privilege('anon', p.oid, 'EXECUTE')
        and (ef.allow_authenticated_exec or not has_function_privilege('authenticated', p.oid, 'EXECUTE'))
      then 'PASS'
      else 'FAIL'
    end,
    case
      when p.oid is null then 'MISSING function'
      when not p.prosecdef then 'not SECURITY DEFINER'
      when not exists (
        select 1 from unnest(coalesce(p.proconfig, array[]::text[])) cfg
        where cfg like 'search_path=%'
      ) then 'missing fixed search_path'
      when not has_function_privilege('service_role', p.oid, 'EXECUTE') then 'service_role missing EXECUTE'
      when has_function_privilege('anon', p.oid, 'EXECUTE') then 'anon has EXECUTE'
      when (not ef.allow_authenticated_exec and has_function_privilege('authenticated', p.oid, 'EXECUTE')) then 'authenticated has EXECUTE'
      else 'SECURITY DEFINER, fixed search_path, least-privilege EXECUTE'
    end
  from expected_functions ef
  left join pg_catalog.pg_proc p on p.oid = to_regprocedure(ef.fn_signature)

  union all

  -- 9. Critical indexes exist
  select
    'index',
    'public.' || ei.index_name,
    case when c.oid is not null then 'PASS' else 'FAIL' end,
    case when c.oid is not null then 'index present' else 'MISSING index' end
  from expected_indexes ei
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = ei.index_name and c.relkind = 'i'
)
select
  category,
  object_name,
  status,
  detail
from checks
order by
  case status when 'FAIL' then 0 else 1 end,
  category,
  object_name;

-- Summary rollup (SELECT only)
select
  count(*) filter (where exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.table_name and c.relkind = 'r'
  )) as expected_tables_present,
  26 as expected_tables_total,
  count(*) filter (where exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.table_name and c.relkind = 'r' and c.relrowsecurity
  )) as expected_tables_with_rls
from (
  values
    ('app_state_records'), ('revoked_tokens'), ('auth_rate_limits'), ('staff_invitations'),
    ('profiles'), ('properties'), ('property_images'), ('property_videos'),
    ('customers'), ('leads'), ('activities'), ('tasks'),
    ('inspections'), ('assignments'), ('payment_plans'), ('sales'),
    ('payments'), ('investments'), ('investment_enquiries'), ('consultations'),
    ('notifications'), ('audit_events'), ('enquiry_consents'), ('google_sheets_sync_logs'),
    ('follow_up_reports'), ('report_reviews')
) as t(table_name);

-- Also confirm no unexpected extra profiles column is missing (SELECT only)
select
  column_name,
  data_type,
  case when column_name in ('staff_id', 'job_position', 'employment_status', 'date_joined') then 'PASS' else 'INFO' end as check_status
from information_schema.columns
where table_schema = 'public'
  and table_name = 'profiles'
order by ordinal_position;
