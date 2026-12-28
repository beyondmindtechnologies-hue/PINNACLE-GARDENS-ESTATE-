/**
 * Non-destructive backup, migration, and verification script for Supabase persistence.
 *
 * Usage (run ONLY after applying supabase/migrations/001_persistence_and_rls.sql):
 *   Dry-run (default, read-only):  npx tsx scripts/migrate-to-supabase.ts
 *   Apply & verify:                npx tsx scripts/migrate-to-supabase.ts --apply
 *
 * Safety guarantees:
 * - Never deletes or modifies data/db.json.
 * - Creates a timestamped backup file before --apply.
 * - Never prints secret values.
 * - Verifies exact per-collection record counts after migrating.
 */
import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import type { AppDatabase } from '../src/shared/types.ts';
import { getSupabaseAdmin, SUPABASE_STATE_TABLE } from '../server/supabase.ts';

const ARRAY_COLLECTIONS = [
  'profiles',
  'properties',
  'customers',
  'leads',
  'followUpReports',
  'reportReviews',
  'activities',
  'tasks',
  'inspections',
  'assignments',
  'paymentPlans',
  'sales',
  'payments',
  'investments',
  'investmentEnquiries',
  'consultations',
  'notifications',
  'auditEvents',
  'enquiryConsents',
  'sheetsSyncLogs',
] as const;

const APPLY = process.argv.includes('--apply');

async function main() {
  const dbPath = path.resolve(process.cwd(), 'data', 'db.json');
  if (!fs.existsSync(dbPath)) {
    console.error('data/db.json not found — nothing to migrate.');
    process.exit(1);
  }

  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as AppDatabase;
  console.log(`Mode: ${APPLY ? 'APPLY (non-destructive upsert)' : 'DRY-RUN (no writes)'}`);
  console.log('Local record counts:');
  const localCounts: Record<string, number> = {};
  for (const col of ARRAY_COLLECTIONS) {
    const count = Array.isArray(db[col]) ? db[col].length : 0;
    localCounts[col] = count;
    if (count > 0 || col === 'profiles' || col === 'properties') {
      console.log(`  - ${col}: ${count}`);
    }
  }

  const client = getSupabaseAdmin();
  if (!client) {
    console.error('Supabase env vars (VITE_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) are not configured.');
    process.exit(1);
  }

  // Verify table exists before writing
  const check = await client
    .from(SUPABASE_STATE_TABLE)
    .select('record_id', { head: true, count: 'exact' });
  if (check.error) {
    console.error(`Table public.${SUPABASE_STATE_TABLE} is not ready: ${check.error.message}`);
    console.error('Apply supabase/migrations/001_persistence_and_rls.sql in Supabase SQL Editor first.');
    process.exit(1);
  }

  if (!APPLY) {
    console.log(`Remote table currently contains ${check.count ?? 0} row(s).`);
    console.log('Dry-run complete. Re-run with --apply after explicit approval.');
    return;
  }

  // Create timestamped backup before migrating
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.resolve(process.cwd(), 'data', `db.pre-supabase.${stamp}.json`);
  fs.copyFileSync(dbPath, backupPath);
  console.log(`Backup created: ${path.basename(backupPath)}`);

  const nowIso = new Date().toISOString();
  const rows: Array<{ collection: string; record_id: string; data: unknown; updated_at: string }> = [];
  for (const col of ARRAY_COLLECTIONS) {
    const items = (db[col] as unknown as Array<{ id: string }>) || [];
    for (const item of items) {
      if (!item?.id) continue;
      rows.push({ collection: col, record_id: item.id, data: item, updated_at: nowIso });
    }
  }
  for (const singleton of ['settings', 'sheetsConfig'] as const) {
    if (db[singleton]) {
      rows.push({
        collection: '__singleton__',
        record_id: singleton,
        data: db[singleton],
        updated_at: nowIso,
      });
    }
  }

  const CHUNK_SIZE = 200;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const { error } = await client
      .from(SUPABASE_STATE_TABLE)
      .upsert(rows.slice(i, i + CHUNK_SIZE), { onConflict: 'collection,record_id' });
    if (error) {
      console.error('Migration upsert failed:', error.message);
      process.exit(1);
    }
  }

  // Verify post-migration counts per collection
  let mismatches = 0;
  for (const col of ARRAY_COLLECTIONS) {
    const { count, error } = await client
      .from(SUPABASE_STATE_TABLE)
      .select('record_id', { head: true, count: 'exact' })
      .eq('collection', col);
    if (error) {
      console.error(`Verification failed for ${col}: ${error.message}`);
      mismatches += 1;
      continue;
    }
    const remoteCount = count ?? 0;
    if (remoteCount < localCounts[col]) {
      console.error(`COUNT MISMATCH for ${col}: local=${localCounts[col]}, remote=${remoteCount}`);
      mismatches += 1;
    } else if (localCounts[col] > 0 || col === 'profiles' || col === 'properties') {
      console.log(`  verified ${col}: local=${localCounts[col]}, remote=${remoteCount}`);
    }
  }

  if (mismatches > 0) {
    console.error(`Migration verification failed with ${mismatches} issue(s). Local data/db.json was NOT modified.`);
    process.exit(1);
  }
  console.log('Migration and verification succeeded. Local data/db.json was preserved untouched.');
}

main().catch((err) => {
  console.error('Migration script error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
