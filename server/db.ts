import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AppDatabase, AuditEventRecord, NotificationRecord } from '../src/shared/types.ts';
import { createInitialDatabase } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

let memoryDb: AppDatabase | null = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getDb(): AppDatabase {
  if (memoryDb) return memoryDb;
  ensureDir();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as AppDatabase;
      memoryDb = {
        ...createInitialDatabase(),
        ...parsed,
      };
      return memoryDb;
    } catch {
      // Fallback to fresh seed if JSON file was corrupted
    }
  }
  memoryDb = createInitialDatabase();
  saveDb();
  return memoryDb;
}

export function saveDb(): void {
  if (!memoryDb) return;
  ensureDir();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(memoryDb, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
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
