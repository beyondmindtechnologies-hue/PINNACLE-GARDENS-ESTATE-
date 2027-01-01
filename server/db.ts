import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AppDatabase, AuditEventRecord, NotificationRecord } from '../src/shared/types.ts';
import { createInitialDatabase } from './seedData.ts';
import { getSupabaseAdmin, SUPABASE_STATE_TABLE } from './supabase.ts';

const IS_VERCEL = Boolean(process.env.VERCEL);
const BUNDLED_DB_PATH = path.resolve(process.cwd(), 'data', 'db.json');
const DATA_DIR = IS_VERCEL
  ? path.join('/tmp', 'pinnacle-data')
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const ARRAY_COLLECTIONS = [
  'profiles',
  'staffInvitations',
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

const SINGLETON_KEYS = ['settings', 'sheetsConfig'] as const;

type ArrayCollectionKey = (typeof ARRAY_COLLECTIONS)[number];
type SingletonKey = (typeof SINGLETON_KEYS)[number];

let memoryDb: AppDatabase | null = null;
let persistenceMode: 'supabase' | 'local_json' | 'supabase_unavailable' = 'local_json';
let supabaseTableReady = false;
let lastSyncedAt: string | null = null;
let lastDbError: string | null = null;
let lastHydratedAtMs = 0;
let dirtyPending = false;
let hydratingPromise: Promise<void> | null = null;

export function isSupabaseAuthoritative(): boolean {
  if (IS_VERCEL) return true;
  if (process.env.REQUIRE_SUPABASE === 'true') return true;
  return Boolean(
    (process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim()) &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

// Tracks serialized JSON per "collection::record_id" so flushes only write/delete changed rows
const syncedSnapshot = new Map<string, string>();

const HYDRATE_CACHE_MS = IS_VERCEL ? 2000 : 5000;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadFromLocalFile(): AppDatabase {
  const candidatePaths = IS_VERCEL ? [DB_PATH, BUNDLED_DB_PATH] : [DB_PATH];
  for (const filePath of candidatePaths) {
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as AppDatabase;
        return {
          ...createInitialDatabase(),
          ...parsed,
        };
      } catch {
        // Fallback to next candidate or fresh seed
      }
    }
  }
  return createInitialDatabase();
}

function writeLocalBackupFile(db: AppDatabase): void {
  try {
    ensureDir();
    const tmpPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    console.error('Unable to write runtime JSON file:', err instanceof Error ? err.message : err);
  }
}

function rowKey(collection: string, recordId: string): string {
  return `${collection}::${recordId}`;
}

function serializeDbEntries(db: AppDatabase): Map<string, { collection: string; record_id: string; json: string; data: unknown }> {
  const entries = new Map<string, { collection: string; record_id: string; json: string; data: unknown }>();
  for (const col of ARRAY_COLLECTIONS) {
    const arr = db[col] as unknown as Array<{ id: string }>;
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item || typeof item.id !== 'string') continue;
      const key = rowKey(col, item.id);
      entries.set(key, {
        collection: col,
        record_id: item.id,
        json: JSON.stringify(item),
        data: item,
      });
    }
  }
  for (const singleton of SINGLETON_KEYS) {
    const value = db[singleton];
    if (value === undefined || value === null) continue;
    const key = rowKey('__singleton__', singleton);
    entries.set(key, {
      collection: '__singleton__',
      record_id: singleton,
      json: JSON.stringify(value),
      data: value,
    });
  }
  return entries;
}

function buildDbFromRows(rows: Array<{ collection: string; record_id: string; data: unknown }>): AppDatabase {
  const base = createInitialDatabase();
  const buckets = new Map<string, Array<unknown>>();

  for (const row of rows) {
    if (row.collection === '__singleton__') {
      if (row.record_id === 'settings' && row.data && typeof row.data === 'object') {
        base.settings = { ...base.settings, ...(row.data as Partial<AppDatabase['settings']>) };
      } else if (row.record_id === 'sheetsConfig' && row.data && typeof row.data === 'object') {
        base.sheetsConfig = { ...base.sheetsConfig, ...(row.data as Partial<AppDatabase['sheetsConfig']>) };
      }
      continue;
    }
    if (!buckets.has(row.collection)) {
      buckets.set(row.collection, []);
    }
    buckets.get(row.collection)!.push(row.data);
  }

  for (const col of ARRAY_COLLECTIONS) {
    if (buckets.has(col)) {
      (base as unknown as Record<string, unknown>)[col] = buckets.get(col)!;
    } else if (rows.length > 0) {
      // Table is populated; preserve empty collections as [] instead of re-seeding deleted items
      if (col !== 'properties' && col !== 'paymentPlans' && col !== 'investments') {
        (base as unknown as Record<string, unknown>)[col] = [];
      }
    }
  }

  return base;
}

async function fetchAllSupabaseStateRows(): Promise<
  | { ok: true; rows: Array<{ collection: string; record_id: string; data: unknown }> }
  | { ok: false; missingTable: boolean; error: string }
> {
  const client = getSupabaseAdmin();
  if (!client) {
    return { ok: false, missingTable: false, error: 'Supabase is not configured.' };
  }

  const allRows: Array<{ collection: string; record_id: string; data: unknown }> = [];
  const PAGE_SIZE = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await client
      .from(SUPABASE_STATE_TABLE)
      .select('collection, record_id, data')
      .order('collection', { ascending: true })
      .order('record_id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      const missingTable = /does not exist|schema cache|Could not find the table/i.test(error.message);
      return { ok: false, missingTable, error: error.message };
    }

    const batch = (data || []) as Array<{ collection: string; record_id: string; data: unknown }>;
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return { ok: true, rows: allRows };
}

function recordSnapshot(db: AppDatabase) {
  syncedSnapshot.clear();
  const entries = serializeDbEntries(db);
  for (const [k, v] of entries.entries()) {
    syncedSnapshot.set(k, v.json);
  }
}

export async function ensureDbReady(options: { forceRefresh?: boolean } = {}): Promise<void> {
  const client = getSupabaseAdmin();
  const authoritative = isSupabaseAuthoritative();

  if (!client) {
    if (authoritative) {
      persistenceMode = 'supabase_unavailable';
      supabaseTableReady = false;
      lastDbError = 'The database is not set up yet. Please contact the administrator.';
      if (!memoryDb) memoryDb = createInitialDatabase();
      return;
    }
    if (!memoryDb) memoryDb = loadFromLocalFile();
    persistenceMode = 'local_json';
    supabaseTableReady = false;
    lastDbError = null;
    return;
  }

  const now = Date.now();
  const isFresh = memoryDb && lastHydratedAtMs > 0 && now - lastHydratedAtMs < HYDRATE_CACHE_MS;
  if (!options.forceRefresh && isFresh && supabaseTableReady && !dirtyPending) {
    return;
  }

  // If there are unflushed local edits, flush them before re-hydrating so writes aren't overwritten
  if (dirtyPending) {
    await flushPendingDbWrites();
  }

  if (hydratingPromise) {
    await hydratingPromise;
    return;
  }

  hydratingPromise = (async () => {
    const res = await fetchAllSupabaseStateRows();
    if (!res.ok) {
      lastDbError = res.missingTable
        ? 'The database is not set up yet. Please contact the administrator.'
        : 'Could not connect to the database right now. Please try again in a moment.';
      supabaseTableReady = false;
      if (authoritative) {
        persistenceMode = 'supabase_unavailable';
        if (!memoryDb) memoryDb = createInitialDatabase();
      } else {
        persistenceMode = 'local_json';
        if (!memoryDb) memoryDb = loadFromLocalFile();
      }
      return;
    }

    supabaseTableReady = true;
    persistenceMode = 'supabase';
    lastDbError = null;
    lastHydratedAtMs = Date.now();

    if (res.rows.length > 0) {
      const hydrated = buildDbFromRows(res.rows);
      // Sort time-ordered collections newest-first so UI order matches local JSON behavior
      hydrated.leads.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.followUpReports.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.reportReviews.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.activities.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.auditEvents.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.notifications.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.properties.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.customers.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.payments.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.sales.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.inspections.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.consultations.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      hydrated.investmentEnquiries.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      memoryDb = hydrated;
      recordSnapshot(memoryDb);
      lastSyncedAt = new Date().toISOString();
    } else if (!memoryDb) {
      // Supabase table exists but is empty — load existing local seed/data non-destructively into memory.
      // Do NOT auto-overwrite remote DB silently; explicit migration script handles initial copy.
      memoryDb = loadFromLocalFile();
      syncedSnapshot.clear();
    }
  })().finally(() => {
    hydratingPromise = null;
  });

  await hydratingPromise;
}

export function getDb(): AppDatabase {
  if (memoryDb) return memoryDb;
  memoryDb = loadFromLocalFile();
  return memoryDb;
}

export function saveDb(): void {
  if (!memoryDb) return;
  dirtyPending = true;
  // Never write runtime JSON to /tmp on Vercel or when Supabase is authoritative.
  if (!isSupabaseAuthoritative()) {
    writeLocalBackupFile(memoryDb);
  }
}

export function hasPendingDbWrites(): boolean {
  return dirtyPending;
}

export async function flushPendingDbWrites(): Promise<{ ok: boolean; error?: string }> {
  if (!dirtyPending || !memoryDb) return { ok: true };

  const client = getSupabaseAdmin();
  if (!client || !supabaseTableReady) {
    if (isSupabaseAuthoritative()) {
      const reason =
        lastDbError ||
        'Could not save your changes right now because the database is not available. Please try again in a moment.';
      console.error('Blocked non-durable write in authoritative mode:', reason);
      return { ok: false, error: reason };
    }
    dirtyPending = false;
    return { ok: true };
  }

  const currentEntries = serializeDbEntries(memoryDb);
  const upserts: Array<{ collection: string; record_id: string; data: unknown; updated_at: string }> = [];
  const deletes: Array<{ collection: string; record_id: string }> = [];
  const nowIso = new Date().toISOString();

  for (const [key, entry] of currentEntries.entries()) {
    if (syncedSnapshot.get(key) !== entry.json) {
      upserts.push({
        collection: entry.collection,
        record_id: entry.record_id,
        data: entry.data,
        updated_at: nowIso,
      });
    }
  }

  for (const prevKey of syncedSnapshot.keys()) {
    if (!currentEntries.has(prevKey)) {
      const sepIdx = prevKey.indexOf('::');
      if (sepIdx > 0) {
        deletes.push({
          collection: prevKey.slice(0, sepIdx),
          record_id: prevKey.slice(sepIdx + 2),
        });
      }
    }
  }

  if (upserts.length === 0 && deletes.length === 0) {
    dirtyPending = false;
    return { ok: true };
  }

  try {
    // Chunk upserts to stay comfortably within PostgREST payload limits
    const CHUNK_SIZE = 200;
    for (let i = 0; i < upserts.length; i += CHUNK_SIZE) {
      const chunk = upserts.slice(i, i + CHUNK_SIZE);
      const { error } = await client
        .from(SUPABASE_STATE_TABLE)
        .upsert(chunk, { onConflict: 'collection,record_id' });
      if (error) {
        console.error('Supabase state upsert failed:', error.message);
        return { ok: false, error: 'Could not save your changes right now. Please try again in a moment.' };
      }
    }

    for (const del of deletes) {
      const { error } = await client
        .from(SUPABASE_STATE_TABLE)
        .delete()
        .eq('collection', del.collection)
        .eq('record_id', del.record_id);
      if (error) {
        console.error('Supabase state delete failed:', error.message);
        return { ok: false, error: 'Could not save your changes right now. Please try again in a moment.' };
      }
    }

    recordSnapshot(memoryDb);
    dirtyPending = false;
    lastSyncedAt = nowIso;
    lastHydratedAtMs = Date.now();
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database sync failed.';
    console.error('Supabase write failed:', msg);
    return { ok: false, error: 'Could not save your changes right now. Please try again in a moment.' };
  }
}

export function getPersistenceStatus(): {
  mode: 'supabase' | 'local_json' | 'supabase_unavailable';
  tableReady: boolean;
  lastSyncedAt: string | null;
  authoritative: boolean;
  lastError: string | null;
} {
  return {
    mode: persistenceMode,
    tableReady: supabaseTableReady,
    lastSyncedAt,
    authoritative: isSupabaseAuthoritative(),
    lastError: lastDbError,
  };
}

export async function seedSupabaseFromCurrentDb(): Promise<{
  ok: boolean;
  counts: Record<string, number>;
  error?: string;
}> {
  const client = getSupabaseAdmin();
  if (!client) return { ok: false, counts: {}, error: 'Supabase is not configured.' };
  const db = getDb();
  const entries = serializeDbEntries(db);
  const nowIso = new Date().toISOString();
  const rows = Array.from(entries.values()).map((e) => ({
    collection: e.collection,
    record_id: e.record_id,
    data: e.data,
    updated_at: nowIso,
  }));

  const CHUNK_SIZE = 200;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const { error } = await client
      .from(SUPABASE_STATE_TABLE)
      .upsert(rows.slice(i, i + CHUNK_SIZE), { onConflict: 'collection,record_id' });
    if (error) return { ok: false, counts: {}, error: error.message };
  }

  const counts: Record<string, number> = {};
  for (const col of ARRAY_COLLECTIONS) {
    counts[col] = Array.isArray(db[col]) ? db[col].length : 0;
  }
  supabaseTableReady = true;
  persistenceMode = 'supabase';
  recordSnapshot(db);
  dirtyPending = false;
  lastSyncedAt = nowIso;
  lastHydratedAtMs = Date.now();
  return { ok: true, counts };
}

export function genId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

export function genRef(prefix: string): string {
  const num = crypto.randomInt(100000, 999999);
  const year = new Date().getFullYear().toString().slice(-2);
  return `${prefix}-${year}-${num}`;
}

export function logAudit(
  entry: Omit<AuditEventRecord, 'id' | 'createdAt'>
): AuditEventRecord {
  const db = getDb();
  const record: AuditEventRecord = {
    id: genId('aud'),
    ...entry,
    createdAt: new Date().toISOString(),
  };
  db.auditEvents.unshift(record);
  if (db.auditEvents.length > 500) {
    db.auditEvents = db.auditEvents.slice(0, 500);
  }
  return record;
}

export function pushNotification(
  entry: Omit<NotificationRecord, 'id' | 'createdAt' | 'readByUserIds'>
): NotificationRecord {
  const db = getDb();
  const record: NotificationRecord = {
    id: genId('ntf'),
    ...entry,
    readByUserIds: [],
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(record);
  if (db.notifications.length > 300) {
    db.notifications = db.notifications.slice(0, 300);
  }
  return record;
}

export type { ArrayCollectionKey, SingletonKey };
