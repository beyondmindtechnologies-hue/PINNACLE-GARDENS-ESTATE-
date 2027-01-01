import dotenv from 'dotenv';
dotenv.config();

import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  buildRateKey,
  checkAndIncrementRateLimit,
  clearRateLimit,
  clearSessionCookie,
  computeEnvPasscodeFingerprint,
  extractTokenCandidates,
  getClientIp,
  getEnvCeoCredentials,
  getRateLimitStatus,
  hashPassword,
  isSessionSecretConfigured,
  isTokenRevoked,
  revokeSessionToken,
  safeEqualString,
  setSessionCookie,
  signSessionToken,
  toSafeUser,
  verifyCookieCsrf,
  verifyPassword,
  verifySessionToken,
  type TokenPayload,
} from './server/auth.ts';
import {
  ensureDbReady,
  flushPendingDbWrites,
  genId,
  genRef,
  getDb,
  getPersistenceStatus,
  hasPendingDbWrites,
  isSupabaseAuthoritative,
  logAudit,
  pushNotification,
  saveDb,
} from './server/db.ts';
import {
  checkSupabaseHealth,
  createPropertyVideoSignedUpload,
  deletePropertyImageFromSupabase,
  deletePropertyVideoFromSupabase,
  deleteReportAttachmentFromSupabase,
  deleteUnactivatedSupabaseUser,
  downloadReportAttachmentFromSupabase,
  ensureSupabaseBuckets,
  findSupabasePropertyImageUrl,
  getSupabaseAdmin,
  getSupabaseUserByAccessToken,
  isSupabaseEmailOtpConfigured,
  listSupabaseBucketFiles,
  sendSupabaseInviteLink,
  setSupabaseInvitedUserPassword,
  SUPABASE_PROPERTY_BUCKET,
  SUPABASE_PROPERTY_VIDEOS_BUCKET,
  SUPABASE_REPORTS_BUCKET,
  updateSupabaseAuthUserPassword,
  uploadPropertyImageToSupabase,
  uploadReportAttachmentToSupabase,
  upsertSupabaseAuthUser,
  verifySupabasePassword,
} from './server/supabase.ts';
import {
  ALLOWED_VIDEO_MIME_BY_EXT,
  MAX_PROPERTY_VIDEO_BYTES,
  parseAndNormalizeVideoUrl,
  validatePropertyImageUrl,
} from './src/shared/propertyMedia.ts';
import type {
  ActivityRecord,
  CustomerRecord,
  FollowUpReportRecord,
  InspectionRecord,
  LeadRecord,
  PropertyRecord,
  PropertyVideoItem,
  ReportAttachmentMeta,
  ReportReviewStatus,
  SafeUser,
  StaffInvitationRecord,
  UserRole,
} from './src/shared/types.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: SafeUser;
      authTokenPayload?: TokenPayload;
    }
  }
}

const app = express();
const defaultJsonParser = express.json({ limit: '1mb' });
const reportJsonParser = express.json({ limit: '8mb' });
app.use((req, res, next) => {
  if (
    (req.path.startsWith('/api/reports') && (req.method === 'POST' || req.method === 'PATCH')) ||
    (req.path === '/api/admin/properties/upload-image' && req.method === 'POST')
  ) {
    reportJsonParser(req, res, next);
    return;
  }
  defaultJsonParser(req, res, next);
});

// Security headers (no X-Frame-Options so AI Studio preview iframe works cleanly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Ensure durable state is hydrated from Supabase (when configured) and flushed before
// mutating serverless responses finish so Vercel never drops writes on freeze/cold start.
app.use(async (req, res, next) => {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const isMutation =
    req.method === 'POST' ||
    req.method === 'PUT' ||
    req.method === 'PATCH' ||
    req.method === 'DELETE';
  try {
    await ensureDbReady({ forceRefresh: isMutation });
  } catch (err) {
    console.error('Database hydration failed:', err instanceof Error ? err.message : err);
  }
  if (isMutation) {
    const origJson = res.json.bind(res);
    let sending = false;
    res.json = ((body: unknown) => {
      if (sending) return res;
      sending = true;
      if (res.statusCode >= 400) {
        if (hasPendingDbWrites()) {
          void flushPendingDbWrites()
            .catch(() => {
              // Preserve original error response even if auxiliary log flush fails
            })
            .finally(() => {
              origJson(body);
            });
          return res;
        }
        return origJson(body);
      }
      const isAuthSessionRoute =
        req.path === '/api/auth/login' ||
        req.path === '/api/auth/staff-login' ||
        req.path === '/api/auth/logout';
      void flushPendingDbWrites().then((flushed) => {
        if (!flushed.ok) {
          if (isAuthSessionRoute) {
            // Do not lock the CEO out of Settings / Supabase diagnostics when only the login audit log failed to flush.
            origJson(body);
            return;
          }
          res.status(503);
          const baseErr =
            flushed.error || 'Could not save your changes right now. Please try again in a moment.';
          const isCeo = req.authUser?.role === 'ceo';
          const needsSetup = /not set up yet/i.test(baseErr);
          origJson({
            error:
              isCeo && needsSetup
                ? `${baseErr} Setup steps are in Settings & Storage.`
                : baseErr,
          });
          return;
        }
        origJson(body);
      });
      return res;
    }) as typeof res.json;
  }
  next();
});

const IS_VERCEL = Boolean(process.env.VERCEL);
const UPLOADS_DIR = IS_VERCEL
  ? path.join('/tmp', 'pinnacle-uploads')
  : path.resolve(process.cwd(), 'data', 'uploads');
const PROP_IMAGES_DIR = path.join(UPLOADS_DIR, 'properties');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};
const ALLOWED_PROPERTY_IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function getAppOrigin(req: Request): string | undefined {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed APP_URL and fall back to request headers
    }
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol || 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!rawHost || !/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
    return undefined;
  }
  return `${proto}://${rawHost}`;
}

function getActivateUrl(req: Request): string | undefined {
  const origin = getAppOrigin(req);
  return origin ? `${origin}/staff/activate` : undefined;
}

function validateFileSignature(ext: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (ext === '.pdf') return buf.slice(0, 4).toString('ascii') === '%PDF';
  if (ext === '.png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === '.jpg' || ext === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === '.webp') {
    return (
      buf.length >= 12 &&
      buf.slice(0, 4).toString('ascii') === 'RIFF' &&
      buf.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.docx') return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  return false;
}

async function savePropertyImage(payload: {
  originalName: string;
  mimeType: string;
  base64Data: string;
}): Promise<
  | {
      ok: true;
      url: string;
      filename: string;
      bucket: string;
      storagePath: string;
      storage: 'supabase';
    }
  | { ok: false; status: 400 | 503; error: string }
> {
  const cleanOriginal = path.basename(payload.originalName).replace(/[\r\n"]/g, '_').slice(0, 140);
  const ext = path.extname(cleanOriginal).toLowerCase();
  const expectedMime = ALLOWED_PROPERTY_IMAGE_TYPES[ext];
  if (!expectedMime || payload.mimeType !== expectedMime) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported image format. Please upload JPG, JPEG, PNG, or WebP.',
    };
  }
  const rawBase64 = payload.base64Data.includes(',')
    ? payload.base64Data.slice(payload.base64Data.indexOf(',') + 1)
    : payload.base64Data;
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, status: 400, error: 'Each property image must be 5 MB or smaller.' };
  }
  if (!validateFileSignature(ext, buffer)) {
    return {
      ok: false,
      status: 400,
      error: 'Image file contents do not match the selected image type.',
    };
  }
  if (!getSupabaseAdmin()) {
    return {
      ok: false,
      status: 503,
      error: `Supabase Storage is unavailable. Configure SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY, and create the public "${SUPABASE_PROPERTY_BUCKET}" bucket before uploading images.`,
    };
  }
  const storedFilename = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  const uploaded = await uploadPropertyImageToSupabase(storedFilename, buffer, expectedMime);
  if (!uploaded.ok) {
    return {
      ok: false,
      status: 503,
      error: `Supabase Storage upload failed: ${uploaded.error}`,
    };
  }
  return {
    ok: true,
    filename: storedFilename,
    url: uploaded.publicUrl,
    bucket: uploaded.bucket,
    storagePath: uploaded.path,
    storage: 'supabase',
  };
}

function generateNextStaffCode(db: ReturnType<typeof getDb>): string {
  let maxNum = 0;
  for (const p of db.profiles) {
    if (!p.staffId) continue;
    const match = /^PGE-STAFF-(\d+)$/i.exec(p.staffId.trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  let candidateNum = maxNum + 1;
  while (true) {
    const code = `PGE-STAFF-${String(candidateNum).padStart(4, '0')}`;
    const taken = db.profiles.some((p) => (p.staffId || '').toUpperCase() === code);
    if (!taken) return code;
    candidateNum += 1;
  }
}

async function saveReportAttachment(payload: {
  originalName: string;
  mimeType: string;
  base64Data: string;
}): Promise<{ ok: true; meta: ReportAttachmentMeta } | { ok: false; status: 400 | 503; error: string }> {
  const cleanOriginal = path.basename(payload.originalName).replace(/[\r\n"]/g, '_').slice(0, 140);
  const ext = path.extname(cleanOriginal).toLowerCase();
  const allowedMimes = ALLOWED_UPLOAD_TYPES[ext];
  if (!allowedMimes || !allowedMimes.includes(payload.mimeType)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported file type. Allowed formats: PDF, JPG, PNG, or DOCX.',
    };
  }
  const rawBase64 = payload.base64Data.includes(',')
    ? payload.base64Data.slice(payload.base64Data.indexOf(',') + 1)
    : payload.base64Data;
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, status: 400, error: 'Attachment must be between 1 byte and 5 MB.' };
  }
  if (!validateFileSignature(ext, buffer)) {
    return { ok: false, status: 400, error: 'File contents do not match the declared file type.' };
  }
  if (!getSupabaseAdmin()) {
    return {
      ok: false,
      status: 503,
      error: `Supabase Storage is unavailable. Configure SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY, and create the private "${SUPABASE_REPORTS_BUCKET}" bucket before uploading report attachments.`,
    };
  }
  const storedFilename = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  const uploaded = await uploadReportAttachmentToSupabase(storedFilename, buffer, payload.mimeType);
  if (!uploaded.ok) {
    return {
      ok: false,
      status: 503,
      error: `Secure attachment upload failed: ${uploaded.error}`,
    };
  }
  return {
    ok: true,
    meta: {
      originalName: cleanOriginal,
      mimeType: payload.mimeType,
      sizeBytes: buffer.length,
      storedFilename,
      storage: 'supabase',
      bucket: uploaded.bucket,
    },
  };
}

async function deleteStoredAttachmentFile(meta?: ReportAttachmentMeta | null) {
  if (!meta?.storedFilename) return;
  const safeName = path.basename(meta.storedFilename);
  if (meta.storage === 'supabase' && getSupabaseAdmin()) {
    await deleteReportAttachmentFromSupabase(safeName);
  }
  const fullPath = path.resolve(UPLOADS_DIR, safeName);
  if (fullPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup failures
    }
  }
}

const envCeoVirtualUser = (email: string): SafeUser => ({
  id: 'ceo-env-primary',
  staffId: 'CEO-001',
  fullName: 'Chief Executive Officer',
  email,
  phone: '',
  role: 'ceo',
  department: 'Executive Management',
  jobPosition: 'Chief Executive Officer',
  status: 'active',
  employmentStatus: 'Active',
  dateJoined: new Date(0).toISOString().slice(0, 10),
  mustChangePassword: false,
  createdAt: new Date(0).toISOString(),
});

function hasDbCeo(): boolean {
  const db = getDb();
  return db.profiles.some((p) => p.role === 'ceo');
}

async function getBearerAuth(
  req: Request
): Promise<
  | { ok: true; user: SafeUser; payload: TokenPayload }
  | { ok: false; reason: 'missing' | 'invalid' | 'csrf'; clearCookie: boolean }
> {
  const candidates = extractTokenCandidates(req);
  if (candidates.length === 0) return { ok: false, reason: 'missing', clearCookie: false };

  let lastReason: 'missing' | 'invalid' | 'csrf' = 'invalid';
  let shouldClearCookie = false;

  for (const extracted of candidates) {
    if (extracted.source === 'cookie' && !verifyCookieCsrf(req)) {
      lastReason = 'csrf';
      continue;
    }

    const payload = verifySessionToken(extracted.token);
    if (!payload) {
      if (extracted.source === 'cookie') shouldClearCookie = true;
      lastReason = 'invalid';
      continue;
    }

    if (await isTokenRevoked(payload.jti)) {
      if (extracted.source === 'cookie') shouldClearCookie = true;
      lastReason = 'invalid';
      continue;
    }

    if (payload.envOverride) {
      const envCeo = getEnvCeoCredentials();
      if (!envCeo) {
        if (extracted.source === 'cookie') shouldClearCookie = true;
        continue;
      }
      const expectedFp = computeEnvPasscodeFingerprint(envCeo.passcode);
      if (!payload.envFp || !safeEqualString(payload.envFp, expectedFp)) {
        if (extracted.source === 'cookie') shouldClearCookie = true;
        continue;
      }
      return { ok: true, user: envCeoVirtualUser(envCeo.email), payload };
    }

    const db = getDb();
    const profile = db.profiles.find((p) => p.id === payload.sub);
    if (!profile || profile.status !== 'active') {
      if (extracted.source === 'cookie') shouldClearCookie = true;
      continue;
    }
    if ((payload.ver ?? 1) !== (profile.tokenVersion ?? 1)) {
      if (extracted.source === 'cookie') shouldClearCookie = true;
      continue;
    }
    return { ok: true, user: toSafeUser(profile), payload };
  }

  return { ok: false, reason: lastReason, clearCookie: shouldClearCookie };
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const resolved = await getBearerAuth(req);
    if (!resolved.ok) {
      if (resolved.clearCookie) clearSessionCookie(res, req);
      res.status(resolved.reason === 'csrf' ? 403 : 401).json({
        error:
          resolved.reason === 'csrf'
            ? 'This request was blocked for safety. Please refresh the page and try again.'
            : 'Your session has ended. Please sign in again.',
      });
      return;
    }
    req.authUser = resolved.user;
    req.authTokenPayload = resolved.payload;
    next();
  } catch {
    res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
  }
}

async function requireCeo(req: Request, res: Response, next: NextFunction) {
  try {
    const resolved = await getBearerAuth(req);
    if (!resolved.ok) {
      if (resolved.clearCookie) clearSessionCookie(res, req);
      res.status(resolved.reason === 'csrf' ? 403 : 401).json({
        error:
          resolved.reason === 'csrf'
            ? 'This request was blocked for safety. Please refresh the page and try again.'
            : 'Your session has ended. Please sign in again.',
      });
      return;
    }
    if (resolved.user.role !== 'ceo') {
      res.status(403).json({ error: 'Only the CEO can do this. Please sign in with the CEO account.' });
      return;
    }
    req.authUser = resolved.user;
    req.authTokenPayload = resolved.payload;
    next();
  } catch {
    res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
  }
}

async function requireManagerOrCeo(req: Request, res: Response, next: NextFunction) {
  try {
    const resolved = await getBearerAuth(req);
    if (!resolved.ok) {
      if (resolved.clearCookie) clearSessionCookie(res, req);
      res.status(resolved.reason === 'csrf' ? 403 : 401).json({
        error:
          resolved.reason === 'csrf'
            ? 'This request was blocked for safety. Please refresh the page and try again.'
            : 'Your session has ended. Please sign in again.',
      });
      return;
    }
    if (resolved.user.role !== 'ceo' && resolved.user.role !== 'manager') {
      res.status(403).json({ error: 'Only a manager or the CEO can do this.' });
      return;
    }
    req.authUser = resolved.user;
    req.authTokenPayload = resolved.payload;
    next();
  } catch {
    res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
  }
}

function recordSheetsPendingIfEnabled(entityType: keyof ReturnType<typeof getDb>['sheetsConfig']['syncEntities'], recordId: string) {
  const db = getDb();
  if (!db.sheetsConfig.enabled || !db.sheetsConfig.syncEntities[entityType]) return;
  const key = `${entityType}:${recordId}`;
  if (db.sheetsSyncLogs.some((l) => l.idempotencyKey === key)) return;
  const configured = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() && db.sheetsConfig.spreadsheetId.trim());
  db.sheetsSyncLogs.unshift({
    id: genId('sync'),
    entityType,
    recordId,
    idempotencyKey: key,
    status: configured ? 'pending' : 'failed',
    errorMessage: configured
      ? 'Queued for manual or scheduled Google Sheets sync.'
      : 'Google Sheets service account credentials are not configured on the server.',
    createdAt: new Date().toISOString(),
  });
}

function neutralizeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  const trimmed = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${trimmed.replace(/"/g, '""')}"`;
}

// ---------- Helpers for public validation ----------
const phoneSchema = z.string().trim().min(7, 'Please enter a valid phone number.').max(25);

const publicEnquirySchema = z.object({
  enquiryType: z.enum(['Purchase', 'Land', 'Rental', 'General']).default('Purchase'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: phoneSchema,
  whatsapp: z.string().trim().max(25).optional().default(''),
  email: z.string().trim().email('Enter a valid email address.').or(z.literal('')).optional().default(''),
  preferredContactMethod: z.enum(['Phone', 'WhatsApp', 'Email', 'In-Person']).default('Phone'),
  address: z.string().trim().max(250).optional().default(''),
  occupation: z.string().trim().max(120).optional().default(''),
  customerType: z.enum(['Individual', 'Company', 'Investor']).default('Individual'),
  propertyCategory: z.string().trim().max(60).default('House'),
  propertyType: z.string().trim().max(80).default(''),
  phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3', 'Other', 'Not Sure']).default('Not Sure'),
  preferredLocation: z.string().trim().max(160).optional().default('Ikeja, Lagos'),
  propertyId: z.string().trim().max(60).nullable().optional().default(null),
  propertyRef: z.string().trim().max(60).optional().default(''),
  plotSize: z.string().trim().max(60).optional().default(''),
  bedrooms: z.number().int().min(0).max(20).nullable().optional().default(null),
  minBudget: z.number().min(0).nullable().optional().default(null),
  maxBudget: z.number().min(0).nullable().optional().default(null),
  paymentPreference: z.string().trim().max(80).optional().default('Not Sure'),
  instalmentDetails: z
    .object({
      initialDeposit: z.number().min(0).optional(),
      durationMonths: z.number().int().min(1).max(120).optional(),
      frequency: z.enum(['Monthly', 'Quarterly', 'Other']).optional(),
      additionalInfo: z.string().trim().max(400).optional(),
    })
    .optional(),
  rentalMoveInDate: z.string().trim().max(40).optional(),
  rentalDuration: z.string().trim().max(40).optional(),
  occupants: z.number().int().min(1).max(30).nullable().optional().default(null),
  purpose: z.string().trim().max(160).optional().default(''),
  preferredInspectionDate: z.string().trim().max(40).optional().default(''),
  preferredInspectionTime: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(1500).optional().default(''),
  source: z
    .enum(['Website', 'Facebook', 'Instagram', 'Google', 'Referral', 'WhatsApp', 'Walk-in', 'Other'])
    .default('Website'),
  consentAccepted: z.literal(true, {
    message: 'Consent to be contacted is required before submission.',
  }),
});

function upsertCustomerFromEnquiry(params: {
  fullName: string;
  phone: string;
  whatsapp?: string;
  email: string;
  address?: string;
  occupation?: string;
  customerType: 'Individual' | 'Company' | 'Investor';
  source: CustomerRecord['leadSource'];
  propertyId?: string | null;
  createdById: string;
  assignedStaffId: string | null;
  notes?: string;
}): CustomerRecord {
  const db = getDb();
  const normalizedPhone = params.phone.replace(/\s+/g, '');
  let existing = db.customers.find(
    (c) => c.phone.replace(/\s+/g, '') === normalizedPhone
  );
  const now = new Date().toISOString();
  if (existing) {
    if (params.propertyId && !existing.interestedPropertyIds.includes(params.propertyId)) {
      existing.interestedPropertyIds.push(params.propertyId);
    }
    if (params.email && !existing.email) existing.email = params.email;
    if (params.whatsapp && !existing.whatsapp) existing.whatsapp = params.whatsapp;
    if (params.address && !existing.address) existing.address = params.address;
    existing.updatedAt = now;
    return existing;
  }

  const created: CustomerRecord = {
    id: genId('cus'),
    customerCode: genRef('CUST'),
    fullName: params.fullName,
    phone: params.phone,
    whatsapp: params.whatsapp || params.phone,
    email: params.email,
    address: params.address || '',
    occupation: params.occupation || '',
    customerType: params.customerType,
    leadSource: params.source,
    interestedPropertyIds: params.propertyId ? [params.propertyId] : [],
    notes: params.notes || '',
    createdById: params.createdById,
    assignedStaffId: params.assignedStaffId,
    createdAt: now,
    updatedAt: now,
  };
  db.customers.unshift(created);
  return created;
}

// ======================================================
// PUBLIC ENDPOINTS (NO LOGIN REQUIRED)
// ======================================================

app.get('/api/public/config', (_req, res) => {
  const db = getDb();
  res.json({
    settings: db.settings,
    paymentPlans: db.paymentPlans,
    investments: db.investments,
    demoDataNotice: db.settings.noticeBanner,
  });
});

app.get('/api/public/properties', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const listingType = String(req.query.listingType || '').trim();
  const phase = String(req.query.phase || '').trim();
  const propertyType = String(req.query.propertyType || '').trim();
  const minPrice = Number(req.query.minPrice || 0);
  const maxPrice = Number(req.query.maxPrice || 0);
  const minBeds = Number(req.query.minBeds || 0);
  const minPlot = Number(req.query.minPlot || 0);
  const paymentPlanId = String(req.query.paymentPlanId || '').trim();
  const availability = String(req.query.availability || '').trim();

  // Only published (and reserved if explicitly filtered) properties appear publicly
  let list = db.properties.filter((p) => {
    if (availability === 'Reserved') return p.availability === 'Reserved';
    if (availability === 'All') return p.availability === 'Published' || p.availability === 'Reserved';
    return p.availability === 'Published';
  });

  if (q) {
    list = list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.propertyType.toLowerCase().includes(q) ||
        p.referenceCode.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q)
    );
  }
  if (category && category !== 'All') {
    list = list.filter((p) => p.category === category);
  }
  if (listingType && listingType !== 'All') {
    list = list.filter((p) => p.listingType === listingType);
  }
  if (phase && phase !== 'All') {
    list = list.filter((p) => p.phase === phase);
  }
  if (propertyType && propertyType !== 'All') {
    list = list.filter((p) => p.propertyType === propertyType);
  }
  if (Number.isFinite(minPrice) && minPrice > 0) {
    list = list.filter((p) => p.price >= minPrice);
  }
  if (Number.isFinite(maxPrice) && maxPrice > 0) {
    list = list.filter((p) => p.price <= maxPrice);
  }
  if (Number.isFinite(minBeds) && minBeds > 0) {
    list = list.filter((p) => (p.bedrooms ?? 0) >= minBeds);
  }
  if (Number.isFinite(minPlot) && minPlot > 0) {
    list = list.filter((p) => p.plotSizeSqm >= minPlot);
  }
  if (paymentPlanId && paymentPlanId !== 'All') {
    list = list.filter((p) => p.paymentOptionIds.includes(paymentPlanId));
  }

  res.json({ properties: list, total: list.length });
});

app.get('/api/public/properties/:id', (req, res) => {
  const db = getDb();
  const prop = db.properties.find((p) => p.id === req.params.id || p.slug === req.params.id);
  if (!prop || !['Published', 'Reserved'].includes(prop.availability)) {
    res.status(404).json({ error: 'Property listing not found or unavailable.' });
    return;
  }
  res.json({ property: prop });
});

app.get('/api/public/property-images/:filename', async (req, res) => {
  const safeName = path.basename(req.params.filename);
  const ext = path.extname(safeName).toLowerCase();
  const mime = ALLOWED_PROPERTY_IMAGE_TYPES[ext];
  if (!mime || safeName !== req.params.filename) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  const fullPath = path.resolve(PROP_IMAGES_DIR, safeName);
  if (fullPath.startsWith(PROP_IMAGES_DIR + path.sep) && fs.existsSync(fullPath)) {
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(fullPath);
    return;
  }
  // If migrated to Supabase Storage property-images bucket, redirect cleanly to its permanent URL
  if (getSupabaseAdmin()) {
    const publicUrl = await findSupabasePropertyImageUrl(safeName);
    if (publicUrl) {
      res.redirect(302, publicUrl);
      return;
    }
  }
  res.status(404).json({ error: 'Image not found.' });
});

app.post('/api/public/enquiries', (req, res) => {
  const parsed = publicEnquirySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please check form fields.' });
    return;
  }

  const data = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();
  const enquiryRef = genRef('PGE');

  const customer = upsertCustomerFromEnquiry({
    fullName: data.fullName,
    phone: data.phone,
    whatsapp: data.whatsapp,
    email: data.email || '',
    address: data.address,
    occupation: data.occupation,
    customerType: data.customerType,
    source: data.source,
    propertyId: data.propertyId,
    createdById: 'public-portal',
    assignedStaffId: null,
    notes: data.notes,
  });

  const lead: LeadRecord = {
    id: genId('lead'),
    enquiryRef,
    customerId: customer.id,
    customerName: data.fullName,
    customerPhone: data.phone,
    customerEmail: data.email || '',
    enquiryType: data.enquiryType,
    propertyCategory: data.propertyCategory,
    propertyType: data.propertyType || data.propertyCategory,
    phase: data.phase,
    preferredLocation: data.preferredLocation || 'Ikeja, Lagos',
    propertyId: data.propertyId || null,
    propertyRef: data.propertyRef || '',
    plotSize: data.plotSize || '',
    bedrooms: data.bedrooms ?? null,
    minBudget: data.minBudget ?? null,
    maxBudget: data.maxBudget ?? null,
    paymentPreference: data.paymentPreference || 'Not Sure',
    instalmentDetails: data.instalmentDetails,
    rentalMoveInDate: data.rentalMoveInDate,
    rentalDuration: data.rentalDuration,
    occupants: data.occupants ?? null,
    purpose: data.purpose || '',
    source: data.source,
    stage: 'New',
    notes: data.notes || '',
    createdById: 'public-portal',
    assignedStaffId: null,
    consentRecordedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  db.leads.unshift(lead);

  db.enquiryConsents.unshift({
    id: genId('cns'),
    enquiryRef,
    leadId: lead.id,
    customerPhone: data.phone,
    consentText: 'Customer consented to be contacted by Pinnacle Garden Estate regarding this enquiry.',
    acceptedAt: now,
  });

  db.activities.unshift({
    id: genId('act'),
    leadId: lead.id,
    customerId: customer.id,
    staffId: null,
    staffName: 'Public Website Portal',
    type: 'Lead Created',
    origin: 'system',
    summary: `New ${data.enquiryType} enquiry (${enquiryRef}) submitted via ${data.source}.`,
    createdAt: now,
  });

  if (data.preferredInspectionDate) {
    const property = data.propertyId ? db.properties.find((p) => p.id === data.propertyId) : null;
    const insp: InspectionRecord = {
      id: genId('ins'),
      leadId: lead.id,
      customerId: customer.id,
      customerName: data.fullName,
      customerPhone: data.phone,
      propertyId: property?.id ?? null,
      propertyTitle: property?.title || data.propertyRef || `${data.propertyCategory} Enquiry`,
      phase: data.phase,
      preferredDate: data.preferredInspectionDate,
      preferredTime: data.preferredInspectionTime || '10:00',
      status: 'Requested',
      assignedStaffId: null,
      outcomeNotes: '',
      createdAt: now,
      updatedAt: now,
    };
    db.inspections.unshift(insp);
    pushNotification({
      recipientRole: 'ceo',
      recipientUserId: null,
      title: 'Inspection Request Received',
      message: `${data.fullName} requested an inspection for ${insp.preferredDate} (pending confirmation).`,
      category: 'Inspection',
    });
    recordSheetsPendingIfEnabled('inspections', insp.id);
  }

  pushNotification({
    recipientRole: 'ceo',
    recipientUserId: null,
    title: `New ${data.enquiryType} Enquiry`,
    message: `${data.fullName} (${data.phone}) submitted ref ${enquiryRef}.`,
    category: 'Enquiry',
  });

  recordSheetsPendingIfEnabled(data.enquiryType === 'Purchase' || data.enquiryType === 'Land' ? 'propertyEnquiries' : 'customerEnquiries', lead.id);
  saveDb();

  res.status(201).json({
    ok: true,
    enquiryRef,
    leadId: lead.id,
    message: 'Your enquiry has been recorded and assigned a reference number.',
  });
});

const inspectionRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  propertyId: z.string().trim().max(60).nullable().optional().default(null),
  propertyTitle: z.string().trim().min(2).max(160),
  phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3', 'Other', 'Not Sure']).default('Not Sure'),
  preferredDate: z.string().trim().min(6).max(40),
  preferredTime: z.string().trim().min(2).max(40),
  notes: z.string().trim().max(800).optional().default(''),
});

app.post('/api/public/inspections', (req, res) => {
  const parsed = inspectionRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inspection request.' });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();
  const customer = upsertCustomerFromEnquiry({
    fullName: d.fullName,
    phone: d.phone,
    email: d.email || '',
    customerType: 'Individual',
    source: 'Website',
    propertyId: d.propertyId,
    createdById: 'public-portal',
    assignedStaffId: null,
  });

  const leadRef = genRef('INS');
  const lead: LeadRecord = {
    id: genId('lead'),
    enquiryRef: leadRef,
    customerId: customer.id,
    customerName: d.fullName,
    customerPhone: d.phone,
    customerEmail: d.email || '',
    enquiryType: 'General',
    propertyCategory: 'Inspection',
    propertyType: d.propertyTitle,
    phase: d.phase,
    preferredLocation: 'Ikeja, Lagos',
    propertyId: d.propertyId,
    propertyRef: '',
    purpose: 'Site Inspection',
    source: 'Website',
    stage: 'New',
    notes: d.notes || '',
    createdById: 'public-portal',
    assignedStaffId: null,
    createdAt: now,
    updatedAt: now,
  };
  db.leads.unshift(lead);

  const insp: InspectionRecord = {
    id: genId('ins'),
    leadId: lead.id,
    customerId: customer.id,
    customerName: d.fullName,
    customerPhone: d.phone,
    propertyId: d.propertyId,
    propertyTitle: d.propertyTitle,
    phase: d.phase,
    preferredDate: d.preferredDate,
    preferredTime: d.preferredTime,
    status: 'Requested', // Never auto-confirmed
    assignedStaffId: null,
    outcomeNotes: d.notes ? `Customer note: ${d.notes}` : '',
    createdAt: now,
    updatedAt: now,
  };
  db.inspections.unshift(insp);

  pushNotification({
    recipientRole: 'ceo',
    recipientUserId: null,
    title: 'New Inspection Request',
    message: `${d.fullName} requested inspection for ${d.propertyTitle} on ${d.preferredDate}. Pending review.`,
    category: 'Inspection',
  });
  recordSheetsPendingIfEnabled('inspections', insp.id);
  saveDb();

  res.status(201).json({
    ok: true,
    reference: leadRef,
    status: 'Requested',
    inspection: insp,
    message: 'Inspection request submitted. A team member will confirm your slot.',
  });
});

const investmentEnquirySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  email: z.string().trim().email('Valid email required.'),
  investmentId: z.string().trim().max(60).nullable().optional().default(null),
  investmentTitle: z.string().trim().min(2).max(160),
  amount: z.number().min(100000, 'Minimum amount is ₦100,000.').max(50000000000),
  durationMonths: z.number().int().min(3).max(120),
  ratePercent: z.number().min(0).max(100),
  model: z.enum(['compound_annual', 'fixed_return']).default('compound_annual'),
  paymentPreference: z.string().trim().max(80),
  objective: z.string().trim().max(180),
  notes: z.string().trim().max(1200).optional().default(''),
});

app.post('/api/public/investment-enquiries', (req, res) => {
  const parsed = investmentEnquirySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid investment enquiry.' });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();
  const enquiryRef = genRef('INV');

  // Recompute illustrative projection server-side using exact formulas
  const years = d.durationMonths / 12;
  const rate = d.ratePercent / 100;
  const projectedValue =
    d.model === 'compound_annual'
      ? Math.round(d.amount * Math.pow(1 + rate, years))
      : Math.round(d.amount + d.amount * rate);

  const customer = upsertCustomerFromEnquiry({
    fullName: d.fullName,
    phone: d.phone,
    email: d.email,
    customerType: 'Investor',
    source: 'Website',
    createdById: 'public-portal',
    assignedStaffId: null,
    notes: d.notes,
  });

  const lead: LeadRecord = {
    id: genId('lead'),
    enquiryRef,
    customerId: customer.id,
    customerName: d.fullName,
    customerPhone: d.phone,
    customerEmail: d.email,
    enquiryType: 'Investment',
    propertyCategory: 'Investment',
    propertyType: d.investmentTitle,
    phase: 'Not Sure',
    preferredLocation: 'Ikeja, Lagos',
    propertyId: null,
    propertyRef: '',
    minBudget: d.amount,
    maxBudget: d.amount,
    paymentPreference: d.paymentPreference,
    purpose: d.objective,
    source: 'Website',
    stage: 'New',
    notes: `${d.notes}\nIllustrative planning amount: ₦${d.amount.toLocaleString('en-NG')} over ${d.durationMonths} months.`.trim(),
    createdById: 'public-portal',
    assignedStaffId: null,
    consentRecordedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  db.leads.unshift(lead);

  const rec = {
    id: genId('ive'),
    enquiryRef,
    leadId: lead.id,
    fullName: d.fullName,
    phone: d.phone,
    email: d.email,
    investmentId: d.investmentId,
    investmentTitle: d.investmentTitle,
    amount: d.amount,
    durationMonths: d.durationMonths,
    paymentPreference: d.paymentPreference,
    objective: d.objective,
    notes: d.notes || '',
    projectedValue,
    createdAt: now,
  };
  db.investmentEnquiries.unshift(rec);

  db.activities.unshift({
    id: genId('act'),
    leadId: lead.id,
    customerId: customer.id,
    staffId: null,
    staffName: 'Public Investment Portal',
    type: 'Lead Created',
    origin: 'system',
    summary: `Investment enquiry (${enquiryRef}) submitted for ${d.investmentTitle}.`,
    createdAt: now,
  });

  pushNotification({
    recipientRole: 'ceo',
    recipientUserId: null,
    title: 'New Investment Enquiry',
    message: `${d.fullName} enquired about ${d.investmentTitle} (${enquiryRef}).`,
    category: 'Enquiry',
  });
  recordSheetsPendingIfEnabled('investmentEnquiries', rec.id);
  saveDb();

  res.status(201).json({
    ok: true,
    enquiryRef,
    projectedValue,
    message: 'Investment enquiry saved. Our advisory team will contact you.',
  });
});

const consultationSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  email: z.string().trim().email('Valid email required.'),
  consultationType: z.enum([
    'Property Purchase',
    'Land Acquisition',
    'Investment',
    'Rental',
    'Property Information',
    'General Enquiry',
  ]),
  preferredDate: z.string().trim().min(6).max(40),
  preferredTime: z.string().trim().min(2).max(40),
  preferredContactMethod: z.enum(['Phone', 'WhatsApp', 'Email', 'In-Person']),
  topic: z.string().trim().min(2).max(160),
  message: z.string().trim().max(1200).optional().default(''),
});

app.post('/api/public/consultations', (req, res) => {
  const parsed = consultationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid consultation booking.' });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();
  const bookingRef = genRef('CON');

  const customer = upsertCustomerFromEnquiry({
    fullName: d.fullName,
    phone: d.phone,
    email: d.email,
    customerType: d.consultationType === 'Investment' ? 'Investor' : 'Individual',
    source: 'Website',
    createdById: 'public-portal',
    assignedStaffId: null,
  });

  const lead: LeadRecord = {
    id: genId('lead'),
    enquiryRef: bookingRef,
    customerId: customer.id,
    customerName: d.fullName,
    customerPhone: d.phone,
    customerEmail: d.email,
    enquiryType: 'Consultation',
    propertyCategory: d.consultationType,
    propertyType: d.topic,
    phase: 'Not Sure',
    preferredLocation: 'Ikeja, Lagos',
    propertyId: null,
    propertyRef: '',
    purpose: d.topic,
    source: 'Website',
    stage: 'New',
    notes: `Preferred slot: ${d.preferredDate} at ${d.preferredTime} (${d.preferredContactMethod}). ${d.message || ''}`.trim(),
    createdById: 'public-portal',
    assignedStaffId: null,
    createdAt: now,
    updatedAt: now,
  };
  db.leads.unshift(lead);

  const rec = {
    id: genId('con'),
    bookingRef,
    leadId: lead.id,
    fullName: d.fullName,
    phone: d.phone,
    email: d.email,
    consultationType: d.consultationType,
    preferredDate: d.preferredDate,
    preferredTime: d.preferredTime,
    preferredContactMethod: d.preferredContactMethod,
    topic: d.topic,
    message: d.message || '',
    feeMode: db.settings.consultationMode,
    feeAmount: db.settings.consultationMode === 'Paid' ? db.settings.consultationFee : 0,
    status: 'Pending Review' as const,
    createdAt: now,
  };
  db.consultations.unshift(rec);

  pushNotification({
    recipientRole: 'ceo',
    recipientUserId: null,
    title: 'New Consultation Booking',
    message: `${d.fullName} requested a ${d.consultationType} consultation (${bookingRef}).`,
    category: 'Enquiry',
  });
  recordSheetsPendingIfEnabled('consultations', rec.id);
  saveDb();

  res.status(201).json({
    ok: true,
    bookingRef,
    consultation: rec,
    message: 'Consultation request received. Status is pending review.',
  });
});

// ======================================================
// AUTHENTICATION ENDPOINTS
// ======================================================

const AUTH_WINDOW_MS = 15 * 60 * 1000;

app.get('/api/auth/bootstrap-status', (_req, res) => {
  const envConfigured = Boolean(getEnvCeoCredentials());
  const claimed = hasDbCeo();
  const persistence = getPersistenceStatus();
  res.json({
    envPasscodeConfigured: envConfigured,
    sessionSecretConfigured: isSessionSecretConfigured(),
    needsInitialCeoSetup: !envConfigured && !claimed && persistence.mode !== 'supabase_unavailable',
    emailOtpReady: isSupabaseEmailOtpConfigured(),
    persistence,
  });
});

const bootstrapSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(25).optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

app.post('/api/auth/bootstrap-ceo', async (req, res) => {
  const ipLimit = await checkAndIncrementRateLimit(
    buildRateKey('bootstrap_ip', getClientIp(req)),
    5,
    AUTH_WINDOW_MS
  );
  if (!ipLimit.allowed) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
    res.status(429).json({ error: 'Too many setup attempts. Please wait and try again.' });
    return;
  }
  if (getEnvCeoCredentials() || hasDbCeo()) {
    res.status(409).json({ error: 'CEO account is already configured. Please log in normally.' });
    return;
  }
  const parsed = bootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid details.' });
    return;
  }
  const db = getDb();
  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(parsed.data.password);
  const ceo = {
    id: genId('usr'),
    staffId: 'CEO-001',
    fullName: parsed.data.fullName,
    email: parsed.data.email.toLowerCase(),
    phone: parsed.data.phone || '',
    role: 'ceo' as const,
    department: 'Executive Management',
    jobPosition: 'Chief Executive Officer',
    status: 'active' as const,
    employmentStatus: 'Active' as const,
    dateJoined: now.slice(0, 10),
    mustChangePassword: false,
    passwordHash: hash,
    passwordSalt: salt,
    tokenVersion: 1,
    createdBy: 'first-run-setup',
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };
  db.profiles.push(ceo);
  logAudit({
    actorId: ceo.id,
    actorName: ceo.fullName,
    actorRole: 'ceo',
    action: 'Initial CEO Account Claimed',
    targetType: 'profile',
    targetId: ceo.id,
    details: 'One-time bootstrap route locked permanently after claiming CEO account.',
  });
  saveDb();

  const token = signSessionToken({ sub: ceo.id, role: ceo.role, email: ceo.email, ver: ceo.tokenVersion });
  setSessionCookie(res, req, token);
  res.status(201).json({ token, user: toSafeUser(ceo) });
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

const LOGIN_LOCK_MESSAGE = 'Too many failed attempts. Please wait 30 seconds before trying again.';
const LOGIN_MAX_FAILED_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 30_000;

app.post('/api/auth/login', async (req, res) => {
  const ip = getClientIp(req);
  const ipFailKey = buildRateKey('login_ip_fail', ip);

  // Pre-check IP-wide failure lock without extending the timer
  const ipStatus = await getRateLimitStatus(ipFailKey);
  if (!ipStatus.allowed) {
    res.setHeader('Retry-After', String(ipStatus.retryAfterSec));
    res.status(429).json({
      error: LOGIN_LOCK_MESSAGE,
      retryAfterSec: ipStatus.retryAfterSec,
      locked: true,
    });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;

  const failKey = buildRateKey('login_email_fail', email);

  // Pre-check account-specific failure lock without incrementing or extending the lockout
  const accountStatus = await getRateLimitStatus(failKey);
  if (!accountStatus.allowed) {
    res.setHeader('Retry-After', String(accountStatus.retryAfterSec));
    res.status(429).json({
      error: LOGIN_LOCK_MESSAGE,
      retryAfterSec: accountStatus.retryAfterSec,
      locked: true,
    });
    return;
  }

  const recordFailedAttempt = async (message: string) => {
    const [accountLimit] = await Promise.all([
      checkAndIncrementRateLimit(
        failKey,
        LOGIN_MAX_FAILED_ATTEMPTS - 1,
        AUTH_WINDOW_MS,
        LOGIN_LOCKOUT_MS
      ),
      checkAndIncrementRateLimit(ipFailKey, 25, AUTH_WINDOW_MS, 60_000),
    ]);
    if (!accountLimit.allowed) {
      const retryAfterSec = accountLimit.retryAfterSec || 30;
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: LOGIN_LOCK_MESSAGE,
        retryAfterSec,
        remainingAttempts: 0,
        locked: true,
      });
      return;
    }
    res.status(401).json({
      error: message,
      remainingAttempts: Math.max(0, LOGIN_MAX_FAILED_ATTEMPTS - accountLimit.attempts),
      locked: false,
    });
  };

  // Check env override first (configured secret always overrides fallback)
  const envCeo = getEnvCeoCredentials();
  if (envCeo && email === envCeo.email && safeEqualString(password, envCeo.passcode)) {
    await clearRateLimit(failKey);
    const user = envCeoVirtualUser(envCeo.email);
    const token = signSessionToken({
      sub: user.id,
      role: 'ceo',
      email: user.email,
      envOverride: true,
      envFp: computeEnvPasscodeFingerprint(envCeo.passcode),
      ver: 1,
    });
    setSessionCookie(res, req, token);
    logAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'ceo',
      action: 'CEO Login (Env Credential)',
      targetType: 'session',
      targetId: user.id,
      details: 'Authenticated via server environment passcode.',
    });
    saveDb();
    res.json({ token, user });
    return;
  }

  const db = getDb();
  const profile = db.profiles.find((p) => p.email.toLowerCase() === email);
  let authenticated = Boolean(profile && verifyPassword(password, profile.passwordSalt, profile.passwordHash));
  if (!authenticated && profile && isSupabaseEmailOtpConfigured()) {
    const sbCheck = await verifySupabasePassword(email, password);
    if (sbCheck.ok) {
      authenticated = true;
    }
  }
  if (!profile || !authenticated) {
    await recordFailedAttempt('Invalid email or password.');
    return;
  }

  if (profile.status !== 'active') {
    const label =
      profile.status === 'suspended'
        ? 'suspended'
        : profile.status === 'dismissed'
          ? 'dismissed and deactivated'
          : 'inactive';
    res.status(403).json({
      error: `Your account is currently ${label}. Please contact the CEO administrator for assistance.`,
    });
    return;
  }

  await clearRateLimit(failKey);
  profile.lastLoginAt = new Date().toISOString();
  logAudit({
    actorId: profile.id,
    actorName: profile.fullName,
    actorRole: profile.role,
    action: 'User Login',
    targetType: 'session',
    targetId: profile.id,
    details: `${profile.role.toUpperCase()} portal session started.`,
  });
  saveDb();

  const token = signSessionToken({
    sub: profile.id,
    role: profile.role,
    email: profile.email,
    ver: profile.tokenVersion ?? 1,
  });
  setSessionCookie(res, req, token);
  res.json({ token, user: toSafeUser(profile) });
});

const staffLoginSchema = z
  .object({
    identifier: z.string().trim().min(3).max(160).optional(),
    staffCode: z.string().trim().min(3).max(160).optional(),
    password: z.string().min(1, 'Password is required.').max(128),
  })
  .refine((data) => Boolean((data.identifier || data.staffCode || '').trim()), {
    message: 'Enter your work email or Staff Code (e.g. PGE-STAFF-0001).',
    path: ['identifier'],
  });

app.post('/api/auth/staff-login', async (req, res) => {
  const ip = getClientIp(req);
  const ipFailKey = buildRateKey('staff_ip_fail', ip);

  // Pre-check IP-wide failure lock without extending the timer
  const ipStatus = await getRateLimitStatus(ipFailKey);
  if (!ipStatus.allowed) {
    res.setHeader('Retry-After', String(ipStatus.retryAfterSec));
    res.status(429).json({
      error: LOGIN_LOCK_MESSAGE,
      retryAfterSec: ipStatus.retryAfterSec,
      locked: true,
    });
    return;
  }

  const parsed = staffLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    return;
  }
  const rawIdentifier = (parsed.data.identifier || parsed.data.staffCode || '').trim();
  const isEmailLogin = rawIdentifier.includes('@');
  const normalizedIdentifier = isEmailLogin ? rawIdentifier.toLowerCase() : rawIdentifier.toUpperCase();
  const password = parsed.data.password;

  const failKey = buildRateKey(isEmailLogin ? 'staff_email_fail' : 'staff_code_fail', normalizedIdentifier);

  // Pre-check account failure lock without extending the lockout
  const accountStatus = await getRateLimitStatus(failKey);
  if (!accountStatus.allowed) {
    res.setHeader('Retry-After', String(accountStatus.retryAfterSec));
    res.status(429).json({
      error: LOGIN_LOCK_MESSAGE,
      retryAfterSec: accountStatus.retryAfterSec,
      locked: true,
    });
    return;
  }

  const db = getDb();
  const profile = db.profiles.find((p) =>
    isEmailLogin
      ? p.email.trim().toLowerCase() === normalizedIdentifier
      : (p.staffId || '').trim().toUpperCase() === normalizedIdentifier
  );
  let staffAuthenticated = Boolean(profile && verifyPassword(password, profile.passwordSalt, profile.passwordHash));
  if (!staffAuthenticated && profile && isSupabaseEmailOtpConfigured()) {
    const sbCheck = await verifySupabasePassword(profile.email, password);
    if (sbCheck.ok) {
      staffAuthenticated = true;
    }
  }
  if (!profile || !staffAuthenticated) {
    const [accountLimit] = await Promise.all([
      checkAndIncrementRateLimit(
        failKey,
        LOGIN_MAX_FAILED_ATTEMPTS - 1,
        AUTH_WINDOW_MS,
        LOGIN_LOCKOUT_MS
      ),
      checkAndIncrementRateLimit(ipFailKey, 25, AUTH_WINDOW_MS, 60_000),
    ]);
    if (!accountLimit.allowed) {
      const retryAfterSec = accountLimit.retryAfterSec || 30;
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: LOGIN_LOCK_MESSAGE,
        retryAfterSec,
        remainingAttempts: 0,
        locked: true,
      });
      return;
    }
    res.status(401).json({
      error: 'Invalid email, Staff Code, or password.',
      remainingAttempts: Math.max(0, LOGIN_MAX_FAILED_ATTEMPTS - accountLimit.attempts),
      locked: false,
    });
    return;
  }

  if (profile.status !== 'active') {
    const label =
      profile.status === 'suspended'
        ? 'suspended'
        : profile.status === 'dismissed'
          ? 'dismissed and deactivated'
          : 'inactive';
    res.status(403).json({
      error: `Your account is currently ${label}. Please contact the CEO administrator for assistance.`,
    });
    return;
  }

  await clearRateLimit(failKey);
  profile.lastLoginAt = new Date().toISOString();
  logAudit({
    actorId: profile.id,
    actorName: profile.fullName,
    actorRole: profile.role,
    action: isEmailLogin ? 'Staff Email Login' : 'Staff Code Login',
    targetType: 'session',
    targetId: profile.id,
    details: isEmailLogin
      ? `Signed in via work email ${profile.email}.`
      : `Signed in via Staff Code ${profile.staffId || normalizedIdentifier}.`,
  });
  saveDb();

  const token = signSessionToken({
    sub: profile.id,
    role: profile.role,
    email: profile.email,
    ver: profile.tokenVersion ?? 1,
  });
  setSessionCookie(res, req, token);
  res.json({ token, user: toSafeUser(profile) });
});

app.post('/api/auth/logout', async (req, res) => {
  const auth = await getBearerAuth(req);
  if (auth.ok) {
    const { payload, user } = auth;
    if (payload?.jti) {
      await revokeSessionToken(payload.jti, user.id, payload.exp, 'logout');
    }
    logAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'User Logout',
      targetType: 'session',
      targetId: user.id,
      details: `${user.role.toUpperCase()} session revoked server-side.`,
    });
    saveDb();
  }
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password-request', async (req, res) => {
  const ipLimit = await checkAndIncrementRateLimit(
    buildRateKey('forgot_ip', getClientIp(req)),
    5,
    AUTH_WINDOW_MS
  );
  if (!ipLimit.allowed) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
    res.status(429).json({ error: 'Too many reset requests. Please try again later.' });
    return;
  }
  const schema = z.object({
    email: z.string().trim().max(160).optional(),
    identifier: z.string().trim().max(160).optional(),
    note: z.string().trim().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your work email or Staff Code.' });
    return;
  }
  const raw = (parsed.data.identifier || parsed.data.email || '').trim();
  if (raw.length < 3) {
    res.status(400).json({ error: 'Enter your registered email or Staff Code.' });
    return;
  }
  const lower = raw.toLowerCase();
  const upper = raw.toUpperCase();
  const db = getDb();
  const matched = db.profiles.find(
    (p) => p.email.toLowerCase() === lower || (p.staffId || '').toUpperCase() === upper
  );
  if (matched) {
    pushNotification({
      recipientRole: 'ceo',
      recipientUserId: null,
      title: 'Password Reset Request',
      message: `${matched.fullName} (${matched.staffId || matched.role.toUpperCase()}) requested a password reset for ${matched.email}.${parsed.data.note ? ` Note: ${parsed.data.note}` : ''}`,
      category: 'System',
    });
    logAudit({
      actorId: matched.id,
      actorName: matched.fullName,
      actorRole: matched.role,
      action: 'Password Reset Requested',
      targetType: 'profile',
      targetId: matched.id,
      details: `Internal reset request logged for CEO administrator review (no external email sent).`,
    });
    saveDb();
  }
  // Never reveal whether an account exists and never claim an email was sent
  res.json({
    ok: true,
    message:
      'If an account matches that email or Staff Code, your password reset request has been logged internally for the CEO administrator to issue temporary credentials.',
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
    return;
  }
  const user = req.authUser!;
  if (user.id === 'ceo-env-primary') {
    res.status(400).json({ error: 'Update CEO_ADMIN_PASSCODE in environment secrets to change this passcode.' });
    return;
  }
  const db = getDb();
  const profile = db.profiles.find((p) => p.id === user.id);
  if (!profile || !verifyPassword(parsed.data.currentPassword, profile.passwordSalt, profile.passwordHash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  const { hash, salt } = hashPassword(parsed.data.newPassword);
  profile.passwordHash = hash;
  profile.passwordSalt = salt;
  profile.mustChangePassword = false;
  profile.tokenVersion = (profile.tokenVersion ?? 1) + 1;
  profile.updatedAt = new Date().toISOString();

  // Revoke the previous token immediately while returning a fresh token for this tab
  if (req.authTokenPayload?.jti) {
    await revokeSessionToken(req.authTokenPayload.jti, profile.id, req.authTokenPayload.exp, 'password_change');
  }
  const nextToken = signSessionToken({
    sub: profile.id,
    role: profile.role,
    email: profile.email,
    ver: profile.tokenVersion,
  });

  // Keep Supabase Auth password in sync when configured
  if (getSupabaseAdmin()) {
    const { data: usersData } = await getSupabaseAdmin()!.auth.admin.listUsers({ perPage: 200 });
    const match = usersData?.users?.find((u) => (u.email || '').toLowerCase() === profile.email.toLowerCase());
    if (match) {
      await updateSupabaseAuthUserPassword(match.id, parsed.data.newPassword);
    }
  }

  logAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'Password Changed',
    targetType: 'profile',
    targetId: user.id,
    details: 'User updated account password; all prior session tokens invalidated.',
  });
  saveDb();
  setSessionCookie(res, req, nextToken);
  res.json({ ok: true, token: nextToken, user: toSafeUser(profile) });
});

const EXPIRED_LINK_MESSAGE = 'This link has expired. Please ask the CEO to send a new invitation.';

// Public endpoint: Invited staff open the link from Supabase Auth, send their session token, and set their password
app.post('/api/auth/staff-activate', async (req, res) => {
  const ip = getClientIp(req);
  const ipLimit = await checkAndIncrementRateLimit(
    buildRateKey('invite_activate_ip', ip),
    10,
    AUTH_WINDOW_MS,
    5 * 60_000
  );
  if (!ipLimit.allowed) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
    res.status(429).json({
      error: 'Too many tries. Please wait about one minute, then try again.',
      retryAfterSec: ipLimit.retryAfterSec,
    });
    return;
  }

  const schema = z.object({
    accessToken: z.string().trim().min(20, EXPIRED_LINK_MESSAGE).max(4096),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check your details and try again.' });
    return;
  }

  if (!isSupabaseEmailOtpConfigured()) {
    res.status(503).json({
      error: 'Account setup is not available right now. Please contact the CEO for help.',
    });
    return;
  }

  if (getPersistenceStatus().mode === 'supabase_unavailable') {
    res.status(503).json({
      error: 'The database is not set up yet, so your account was not activated. Please contact the CEO and try again later.',
    });
    return;
  }

  const authRes = await getSupabaseUserByAccessToken(parsed.data.accessToken);
  if (!authRes.ok) {
    res.status(410).json({ error: EXPIRED_LINK_MESSAGE });
    return;
  }

  const authUser = authRes.user;
  const email = authUser.email.toLowerCase();

  const db = getDb();
  const matchingInvites = (db.staffInvitations || [])
    .filter((inv) => inv.email.toLowerCase() === email)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (matchingInvites.length === 0) {
    res.status(410).json({ error: EXPIRED_LINK_MESSAGE });
    return;
  }

  const invite = matchingInvites.find((inv) => inv.status === 'pending');
  if (!invite) {
    res.status(410).json({ error: EXPIRED_LINK_MESSAGE });
    return;
  }

  if (Date.parse(invite.expiresAt) <= Date.now()) {
    invite.status = 'expired';
    invite.updatedAt = new Date().toISOString();
    saveDb();
    res.status(410).json({ error: EXPIRED_LINK_MESSAGE });
    return;
  }

  if (invite.supabaseUserId && invite.supabaseUserId !== authUser.id) {
    res.status(410).json({ error: EXPIRED_LINK_MESSAGE });
    return;
  }

  if (db.profiles.some((p) => p.email.toLowerCase() === email)) {
    invite.status = 'revoked';
    invite.updatedAt = new Date().toISOString();
    saveDb();
    res.status(409).json({ error: EXPIRED_LINK_MESSAGE });
    return;
  }

  const pwRes = await setSupabaseInvitedUserPassword({
    supabaseUserId: authUser.id,
    password: parsed.data.password,
    metadata: {
      invited_by_pinnacle: true,
      full_name: invite.fullName,
      role: invite.role,
      staff_id: invite.staffId,
      department: invite.department,
    },
  });
  if (!pwRes.ok) {
    res.status(400).json({ error: pwRes.error });
    return;
  }

  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(parsed.data.password);
  const profile = {
    id: authUser.id,
    staffId: invite.staffId,
    fullName: invite.fullName,
    email,
    phone: invite.phone,
    role: invite.role, // Strictly from CEO invitation record — never client input!
    department: invite.department,
    jobPosition: invite.jobPosition,
    status: 'active' as const,
    employmentStatus: 'Active' as const,
    dateJoined: now.slice(0, 10),
    mustChangePassword: false,
    passwordHash: hash,
    passwordSalt: salt,
    tokenVersion: 1,
    createdBy: invite.invitedById,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };
  db.profiles.push(profile);

  invite.status = 'accepted';
  invite.usedAt = now;
  invite.supabaseUserId = authUser.id;
  invite.updatedAt = now;

  // Also ensure relational public.profiles table stays in sync when Supabase schema is ready
  const sbAdmin = getSupabaseAdmin();
  if (sbAdmin) {
    try {
      await sbAdmin.from('profiles').upsert(
        {
          id: authUser.id,
          full_name: profile.fullName,
          email: profile.email,
          phone: profile.phone,
          role: profile.role,
          department: profile.department,
          job_position: profile.jobPosition,
          staff_id: profile.staffId,
          status: 'active',
          employment_status: 'Active',
          must_change_password: false,
          date_joined: profile.dateJoined,
          updated_at: now,
        },
        { onConflict: 'id' }
      );
    } catch (err) {
      console.error('Relational profiles sync warning:', err instanceof Error ? err.message : err);
    }
  }

  logAudit({
    actorId: profile.id,
    actorName: profile.fullName,
    actorRole: profile.role,
    action: 'Staff Invitation Activated',
    targetType: 'profile',
    targetId: profile.id,
    details: `${profile.fullName} (${profile.staffId}) activated ${profile.role} account via invitation link.`,
  });
  saveDb();

  const token = signSessionToken({
    sub: profile.id,
    role: profile.role,
    email: profile.email,
    ver: profile.tokenVersion,
  });
  setSessionCookie(res, req, token);
  res.status(201).json({ ok: true, token, user: toSafeUser(profile) });
});

// ======================================================
// WORKSPACE BOOTSTRAP (ROLE-SCOPED SERVER-SIDE ACCESS)
// ======================================================

app.get('/api/workspace/bootstrap', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.authUser!;

  if (user.role === 'ceo' || user.role === 'manager') {
    const isCeo = user.role === 'ceo';
    res.json({
      user,
      properties: db.properties,
      leads: db.leads,
      followUpReports: db.followUpReports,
      reportReviews: db.reportReviews,
      customers: db.customers,
      activities: db.activities,
      tasks: db.tasks,
      inspections: db.inspections,
      assignments: db.assignments,
      paymentPlans: db.paymentPlans,
      sales: db.sales,
      payments: db.payments,
      investments: db.investments,
      investmentEnquiries: db.investmentEnquiries,
      consultations: db.consultations,
      notifications: db.notifications.filter(
        (n) => (isCeo && n.recipientRole === 'ceo') || n.recipientUserId === user.id
      ),
      staff: db.profiles.map(toSafeUser),
      staffInvitations: isCeo ? db.staffInvitations || [] : [],
      emailOtpReady: isSupabaseEmailOtpConfigured(),
      auditEvents: isCeo ? db.auditEvents : [],
      settings: db.settings,
      sheetsConfig: isCeo ? db.sheetsConfig : undefined,
      sheetsSyncLogs: isCeo ? db.sheetsSyncLogs : [],
      sheetsEnvConfigured: Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()),
    });
    return;
  }

  // Staff strict scoping: only records they created or are assigned to
  const myLeads = db.leads.filter((l) => l.createdById === user.id || l.assignedStaffId === user.id);
  const myLeadIds = new Set(myLeads.map((l) => l.id));
  const myCustomerIds = new Set(myLeads.map((l) => l.customerId));
  const myCustomers = db.customers.filter(
    (c) => c.createdById === user.id || c.assignedStaffId === user.id || myCustomerIds.has(c.id)
  );
  const myReports = db.followUpReports.filter((r) => r.staffUserId === user.id && !r.deletedAt);
  const myReportIds = new Set(myReports.map((r) => r.id));
  const myReportReviews = db.reportReviews.filter((rv) => myReportIds.has(rv.reportId));
  const myTasks = db.tasks.filter((t) => t.assignedStaffId === user.id || t.createdById === user.id);
  const myInspections = db.inspections.filter(
    (i) => i.assignedStaffId === user.id || (i.leadId && myLeadIds.has(i.leadId))
  );
  const myActivities = db.activities.filter(
    (a) => a.staffId === user.id || (a.leadId && myLeadIds.has(a.leadId))
  );
  const myPayments = db.payments.filter((p) => p.recordedById === user.id);
  const myNotifications = db.notifications.filter((n) => n.recipientUserId === user.id);

  res.json({
    user,
    properties: db.properties.filter((p) => p.availability !== 'Archived' && p.availability !== 'Draft'),
    leads: myLeads,
    followUpReports: myReports,
    reportReviews: myReportReviews,
    customers: myCustomers,
    activities: myActivities,
    tasks: myTasks,
    inspections: myInspections,
    assignments: db.assignments.filter((a) => myLeadIds.has(a.leadId)),
    paymentPlans: db.paymentPlans,
    sales: db.sales.filter((s) => s.recordedById === user.id),
    payments: myPayments,
    investments: db.investments,
    investmentEnquiries: [],
    consultations: [],
    notifications: myNotifications,
    staff: [user],
    auditEvents: [],
    settings: db.settings,
  });
});

// ======================================================
// STAFF & CEO CRM ENDPOINTS
// ======================================================

const createLeadSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  address: z.string().trim().max(240).optional().default(''),
  customerType: z.enum(['Individual', 'Company', 'Investor']).default('Individual'),
  enquiryType: z.enum(['Purchase', 'Land', 'Rental', 'Investment', 'Consultation', 'General']).default('Land'),
  propertyCategory: z.string().trim().max(60),
  propertyType: z.string().trim().max(80).optional().default(''),
  phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3', 'Other', 'Not Sure']).default('Not Sure'),
  preferredLocation: z.string().trim().max(160).optional().default('Ikeja, Lagos'),
  propertyId: z.string().trim().max(60).nullable().optional().default(null),
  propertyRef: z.string().trim().max(60).optional().default(''),
  plotSize: z.string().trim().max(60).optional().default(''),
  minBudget: z.number().min(0).nullable().optional().default(null),
  maxBudget: z.number().min(0).nullable().optional().default(null),
  paymentPreference: z.string().trim().max(80).optional().default('Not Sure'),
  instalmentDetails: z
    .object({
      initialDeposit: z.number().min(0).optional(),
      durationMonths: z.number().int().min(1).max(120).optional(),
      frequency: z.enum(['Monthly', 'Quarterly', 'Other']).optional(),
      additionalInfo: z.string().trim().max(400).optional(),
    })
    .optional(),
  purpose: z.string().trim().max(160).optional().default(''),
  source: z
    .enum(['Website', 'Facebook', 'Instagram', 'Google', 'Referral', 'WhatsApp', 'Walk-in', 'Other'])
    .default('Walk-in'),
  followUpDate: z.string().trim().max(40).optional().default(''),
  assignedStaffId: z.string().trim().max(60).nullable().optional().default(null),
  notes: z.string().trim().max(1500).optional().default(''),
});

app.post('/api/leads', requireAuth, (req, res) => {
  const parsed = createLeadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lead input.' });
    return;
  }
  const user = req.authUser!;
  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();

  // Only CEO can assign a lead to another staff member on creation
  const assignee = user.role === 'ceo' ? (d.assignedStaffId || null) : user.id;

  const customer = upsertCustomerFromEnquiry({
    fullName: d.fullName,
    phone: d.phone,
    email: d.email || '',
    address: d.address,
    customerType: d.customerType,
    source: d.source,
    propertyId: d.propertyId,
    createdById: user.id,
    assignedStaffId: assignee,
    notes: d.notes,
  });

  const lead: LeadRecord = {
    id: genId('lead'),
    enquiryRef: genRef('CRM'),
    customerId: customer.id,
    customerName: d.fullName,
    customerPhone: d.phone,
    customerEmail: d.email || '',
    enquiryType: d.enquiryType,
    propertyCategory: d.propertyCategory,
    propertyType: d.propertyType || d.propertyCategory,
    phase: d.phase,
    preferredLocation: d.preferredLocation || 'Ikeja, Lagos',
    propertyId: d.propertyId,
    propertyRef: d.propertyRef || '',
    plotSize: d.plotSize || '',
    minBudget: d.minBudget,
    maxBudget: d.maxBudget,
    paymentPreference: d.paymentPreference,
    instalmentDetails: d.instalmentDetails,
    purpose: d.purpose || '',
    source: d.source,
    stage: 'New',
    notes: d.notes || '',
    createdById: user.id,
    assignedStaffId: assignee,
    followUpDate: d.followUpDate || '',
    createdAt: now,
    updatedAt: now,
  };
  db.leads.unshift(lead);

  db.activities.unshift({
    id: genId('act'),
    leadId: lead.id,
    customerId: customer.id,
    staffId: user.id,
    staffName: user.fullName,
    type: 'Lead Created',
    origin: 'system',
    summary: `Lead ${lead.enquiryRef} created by ${user.fullName} (${user.role}).`,
    createdAt: now,
  });

  if (d.followUpDate) {
    db.tasks.unshift({
      id: genId('tsk'),
      title: `Follow up with ${d.fullName}`,
      leadId: lead.id,
      customerId: customer.id,
      assignedStaffId: assignee,
      dueDate: d.followUpDate,
      dueTime: '10:00',
      priority: 'Normal',
      status: 'Open',
      notes: d.notes || '',
      createdById: user.id,
      createdAt: now,
    });
  }

  pushNotification({
    recipientRole: 'ceo',
    recipientUserId: null,
    title: user.role === 'staff' ? 'New Staff-Created Lead' : 'New Lead Created',
    message: `${user.fullName} logged ${d.fullName} (${lead.enquiryRef}).`,
    category: 'Lead',
  });
  if (assignee && assignee !== user.id) {
    pushNotification({
      recipientRole: 'staff',
      recipientUserId: assignee,
      title: 'Lead Assigned to You',
      message: `${d.fullName} (${lead.enquiryRef}) was assigned to you.`,
      category: 'Assignment',
    });
  }
  recordSheetsPendingIfEnabled('staffLeads', lead.id);
  saveDb();

  res.status(201).json({ lead, customer });
});

app.patch('/api/leads/:id', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const lead = db.leads.find((l) => l.id === req.params.id);
  if (!lead) {
    res.status(404).json({ error: 'Lead not found.' });
    return;
  }
  if (user.role === 'staff' && lead.createdById !== user.id && lead.assignedStaffId !== user.id) {
    res.status(403).json({ error: 'You do not have access to modify this lead.' });
    return;
  }

  const schema = z.object({
    stage: z.enum(['New', 'Contacted', 'Inspection', 'Negotiation', 'Converted', 'Lost']).optional(),
    notes: z.string().trim().max(2000).optional(),
    followUpDate: z.string().trim().max(40).optional(),
    paymentPreference: z.string().trim().max(80).optional(),
    phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3', 'Other', 'Not Sure']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lead update.' });
    return;
  }

  const previousStage = lead.stage;
  if (parsed.data.stage) lead.stage = parsed.data.stage;
  if (parsed.data.notes !== undefined) lead.notes = parsed.data.notes;
  if (parsed.data.followUpDate !== undefined) lead.followUpDate = parsed.data.followUpDate;
  if (parsed.data.paymentPreference !== undefined) lead.paymentPreference = parsed.data.paymentPreference;
  if (parsed.data.phase !== undefined) lead.phase = parsed.data.phase;
  lead.updatedAt = new Date().toISOString();

  if (parsed.data.stage && parsed.data.stage !== previousStage) {
    db.activities.unshift({
      id: genId('act'),
      leadId: lead.id,
      customerId: lead.customerId,
      staffId: user.id,
      staffName: user.fullName,
      type: 'Lead Status Updated',
      origin: 'system',
      summary: `Stage changed from ${previousStage} to ${parsed.data.stage}.`,
      createdAt: lead.updatedAt,
    });
  }
  saveDb();
  res.json({ lead });
});

app.post('/api/leads/:id/activities', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const lead = db.leads.find((l) => l.id === req.params.id);
  if (!lead) {
    res.status(404).json({ error: 'Lead not found.' });
    return;
  }
  if (user.role === 'staff' && lead.createdById !== user.id && lead.assignedStaffId !== user.id) {
    res.status(403).json({ error: 'Access denied to this lead.' });
    return;
  }
  const schema = z.object({
    type: z.enum([
      'Customer Called — Manually Recorded',
      'Meeting Recorded',
      'Follow-up Created',
      'Note Added',
    ]),
    summary: z.string().trim().min(2).max(1000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid activity.' });
    return;
  }

  const activity: ActivityRecord = {
    id: genId('act'),
    leadId: lead.id,
    customerId: lead.customerId,
    staffId: user.id,
    staffName: user.fullName,
    type: parsed.data.type,
    origin: 'manual', // Explicitly flagged manual entry — never misrepresented as system-verified
    summary: parsed.data.summary,
    createdAt: new Date().toISOString(),
  };
  db.activities.unshift(activity);
  saveDb();
  res.status(201).json({ activity });
});

app.post('/api/tasks', requireAuth, (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(2).max(160),
    leadId: z.string().trim().max(60).nullable().optional().default(null),
    dueDate: z.string().trim().min(6).max(40),
    dueTime: z.string().trim().max(20).optional().default('10:00'),
    priority: z.enum(['Low', 'Normal', 'High']).default('Normal'),
    notes: z.string().trim().max(800).optional().default(''),
    assignedStaffId: z.string().trim().max(60).nullable().optional().default(null),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task.' });
    return;
  }
  const user = req.authUser!;
  const db = getDb();
  const lead = parsed.data.leadId ? db.leads.find((l) => l.id === parsed.data.leadId) : null;
  if (lead && user.role === 'staff' && lead.createdById !== user.id && lead.assignedStaffId !== user.id) {
    res.status(403).json({ error: 'Cannot create task on unrelated lead.' });
    return;
  }

  const task = {
    id: genId('tsk'),
    title: parsed.data.title,
    leadId: parsed.data.leadId,
    customerId: lead?.customerId ?? null,
    assignedStaffId: user.role === 'ceo' ? (parsed.data.assignedStaffId || user.id) : user.id,
    dueDate: parsed.data.dueDate,
    dueTime: parsed.data.dueTime,
    priority: parsed.data.priority,
    status: 'Open' as const,
    notes: parsed.data.notes,
    createdById: user.id,
    createdAt: new Date().toISOString(),
  };
  db.tasks.unshift(task);
  db.activities.unshift({
    id: genId('act'),
    leadId: task.leadId,
    customerId: task.customerId,
    staffId: user.id,
    staffName: user.fullName,
    type: 'Follow-up Created',
    origin: 'system',
    summary: `Task scheduled: "${task.title}" due ${task.dueDate}.`,
    createdAt: task.createdAt,
  });
  saveDb();
  res.status(201).json({ task });
});

app.patch('/api/tasks/:id', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const task = db.tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  if (user.role === 'staff' && task.assignedStaffId !== user.id && task.createdById !== user.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const status = req.body.status === 'Completed' ? 'Completed' : 'Open';
  task.status = status;
  task.completedAt = status === 'Completed' ? new Date().toISOString() : undefined;

  if (status === 'Completed') {
    db.activities.unshift({
      id: genId('act'),
      leadId: task.leadId,
      customerId: task.customerId,
      staffId: user.id,
      staffName: user.fullName,
      type: 'Follow-up Completed',
      origin: 'system',
      summary: `Completed task: "${task.title}".`,
      createdAt: new Date().toISOString(),
    });
  }
  saveDb();
  res.json({ task });
});

app.patch('/api/inspections/:id', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const insp = db.inspections.find((i) => i.id === req.params.id);
  if (!insp) {
    res.status(404).json({ error: 'Inspection not found.' });
    return;
  }
  if (user.role === 'staff' && insp.assignedStaffId !== user.id) {
    res.status(403).json({ error: 'Only assigned staff or CEO can update this inspection.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['Requested', 'Scheduled', 'Completed', 'Rescheduled', 'Cancelled']).optional(),
    outcomeNotes: z.string().trim().max(1000).optional(),
    assignedStaffId: z.string().trim().max(60).nullable().optional(),
    preferredDate: z.string().trim().max(40).optional(),
    preferredTime: z.string().trim().max(40).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid inspection update.' });
    return;
  }
  if (parsed.data.status) insp.status = parsed.data.status;
  if (parsed.data.outcomeNotes !== undefined) insp.outcomeNotes = parsed.data.outcomeNotes;
  if (parsed.data.preferredDate) insp.preferredDate = parsed.data.preferredDate;
  if (parsed.data.preferredTime) insp.preferredTime = parsed.data.preferredTime;
  if (user.role === 'ceo' && parsed.data.assignedStaffId !== undefined) {
    insp.assignedStaffId = parsed.data.assignedStaffId;
    if (insp.assignedStaffId) {
      pushNotification({
        recipientRole: 'staff',
        recipientUserId: insp.assignedStaffId,
        title: 'Inspection Assigned',
        message: `You were assigned inspection for ${insp.customerName} (${insp.preferredDate}).`,
        category: 'Inspection',
      });
    }
  }
  insp.updatedAt = new Date().toISOString();

  if (parsed.data.status === 'Scheduled' || parsed.data.status === 'Completed') {
    db.activities.unshift({
      id: genId('act'),
      leadId: insp.leadId,
      customerId: insp.customerId,
      staffId: user.id,
      staffName: user.fullName,
      type: parsed.data.status === 'Completed' ? 'Inspection Completed' : 'Inspection Scheduled',
      origin: 'system',
      summary: `Inspection for ${insp.customerName} (${insp.propertyTitle}) marked ${parsed.data.status}.`,
      createdAt: insp.updatedAt,
    });
  }
  saveDb();
  res.json({ inspection: insp });
});

app.post('/api/payments', requireAuth, (req, res) => {
  const schema = z.object({
    customerName: z.string().trim().min(2).max(120),
    customerId: z.string().trim().max(60).optional().default(''),
    propertyId: z.string().trim().max(60).nullable().optional().default(null),
    propertyTitle: z.string().trim().min(2).max(160),
    propertyRef: z.string().trim().max(60).optional().default(''),
    phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3', 'Other', 'Not Sure']).default('Phase 1'),
    purchaseType: z.string().trim().max(60).default('Instalment'),
    propertyPrice: z.number().min(0),
    initialDeposit: z.number().min(0),
    amountPaid: z.number().min(0),
    paymentPlan: z.string().trim().max(80).default('Manual Record'),
    paymentFrequency: z.string().trim().max(40).default('Monthly'),
    dueDate: z.string().trim().max(40).optional().default(''),
    paymentDate: z.string().trim().max(40),
    receiptRef: z.string().trim().max(80).optional().default(''),
    notes: z.string().trim().max(800).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment record.' });
    return;
  }
  const d = parsed.data;
  const user = req.authUser!;
  const db = getDb();
  const now = new Date().toISOString();
  const outstandingBalance = Math.max(0, d.propertyPrice - d.amountPaid);

  const payment = {
    id: genId('pay'),
    paymentRef: genRef('PAY'),
    saleId: null,
    customerId: d.customerId || genId('cus'),
    customerName: d.customerName,
    propertyId: d.propertyId,
    propertyTitle: d.propertyTitle,
    propertyRef: d.propertyRef,
    phase: d.phase,
    purchaseType: d.purchaseType,
    propertyPrice: d.propertyPrice,
    initialDeposit: d.initialDeposit,
    outstandingBalance,
    paymentPlan: d.paymentPlan,
    paymentFrequency: d.paymentFrequency,
    dueDate: d.dueDate || d.paymentDate,
    amountPaid: d.amountPaid,
    status: outstandingBalance === 0 && d.amountPaid > 0 ? ('Paid' as const) : d.amountPaid > 0 ? ('Partially Paid' as const) : ('Pending' as const),
    verificationStatus: 'unverified' as const, // Never auto-verified!
    recordedById: user.id,
    paymentDate: d.paymentDate,
    receiptRef: d.receiptRef,
    notes: d.notes,
    createdAt: now,
  };
  db.payments.unshift(payment);

  db.activities.unshift({
    id: genId('act'),
    leadId: null,
    customerId: payment.customerId,
    staffId: user.id,
    staffName: user.fullName,
    type: 'Payment Recorded',
    origin: 'manual',
    summary: `Payment ${payment.paymentRef} (₦${d.amountPaid.toLocaleString('en-NG')}) recorded for ${d.customerName} — pending CEO verification.`,
    createdAt: now,
  });

  pushNotification({
    recipientRole: 'ceo',
    recipientUserId: null,
    title: 'Payment Pending Verification',
    message: `${user.fullName} recorded ${payment.paymentRef} for ${d.customerName}. Verification required.`,
    category: 'Payment',
  });
  logAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'Payment Recorded (Unverified)',
    targetType: 'payment',
    targetId: payment.id,
    details: `${payment.paymentRef}: ₦${d.amountPaid.toLocaleString('en-NG')}`,
  });
  saveDb();
  res.status(201).json({ payment });
});

app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const note = db.notifications.find((n) => n.id === req.params.id);
  if (note && !note.readByUserIds.includes(user.id)) {
    note.readByUserIds.push(user.id);
    saveDb();
  }
  res.json({ ok: true });
});

// ======================================================
// FOLLOW-UP & ADDITIONAL REPORT ENDPOINTS
// ======================================================

const reportAttachmentInputSchema = z
  .object({
    originalName: z.string().trim().min(1).max(160),
    mimeType: z.string().trim().min(3).max(120),
    base64Data: z.string().min(1).max(7_500_000),
  })
  .nullable()
  .optional();

const reportPayloadSchema = z.object({
  leadId: z.string().trim().min(1, 'Lead reference is required.').max(80),
  reportType: z.enum(['follow_up', 'additional']).default('follow_up'),
  contacted: z.enum(['Yes', 'No']).default('Yes'),
  contactMethod: z.enum(['Phone Call', 'WhatsApp', 'Email', 'Physical Meeting', 'SMS', 'Other']).default('Phone Call'),
  lastContactedDate: z.string().trim().min(6, 'Contact date is required.').max(40),
  lastContactedTime: z.string().trim().max(20).optional().default('09:00'),
  customerResponsiveness: z
    .enum(['Very Responsive', 'Responsive', 'Not Responsive', 'Yet to Respond'])
    .default('Responsive'),
  genuineInterest: z.enum(['Yes', 'No', 'Undecided']).default('Undecided'),
  interestLevel: z
    .enum(['High Interest', 'Moderate Interest', 'Low Interest', 'Not Interested'])
    .default('Moderate Interest'),
  decisionStage: z
    .enum([
      'Initial Enquiry',
      'Information Requested',
      'Considering Purchase',
      'Ready for Inspection',
      'Negotiation',
      'Payment Discussion',
      'Purchase Completed',
      'Not Proceeding',
    ])
    .default('Initial Enquiry'),
  inspectionRequested: z.enum(['Yes', 'No']).default('No'),
  expectedToVisit: z.enum(['Yes', 'No', 'Not Yet Confirmed']).default('Not Yet Confirmed'),
  expectedVisitDate: z.string().trim().max(40).optional().default(''),
  paymentTimeline: z
    .enum(['Immediately', 'Within 7 Days', 'Within 30 Days', 'Within 3 Months', 'Later', 'Not Specified'])
    .default('Not Specified'),
  discussionSummary: z.string().trim().min(5, 'Please provide a clear discussion summary.').max(2500),
  customerResponse: z.string().trim().min(2, 'Please record the customer response.').max(2000),
  nextAction: z
    .enum([
      'Call Again',
      'Send Property Details',
      'Schedule Inspection',
      'Arrange Meeting',
      'Follow Up on Payment',
      'Await Customer Response',
      'Other',
    ])
    .default('Call Again'),
  nextFollowUpDate: z.string().trim().max(40).optional().default(''),
  nextFollowUpTime: z.string().trim().max(20).optional().default(''),
  additionalRemarks: z.string().trim().max(1500).optional().default(''),
  attachment: reportAttachmentInputSchema,
  removeAttachment: z.boolean().optional().default(false),
});

app.post('/api/reports', requireAuth, async (req, res) => {
  const parsed = reportPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please review required report fields.' });
    return;
  }
  const db = getDb();
  const user = req.authUser!;
  const d = parsed.data;
  const lead = db.leads.find((l) => l.id === d.leadId);
  if (!lead) {
    res.status(404).json({ error: 'Referenced lead was not found.' });
    return;
  }
  if (user.role === 'staff' && lead.createdById !== user.id && lead.assignedStaffId !== user.id) {
    res.status(403).json({ error: 'You can only submit reports for your own or assigned leads.' });
    return;
  }

  let savedAttachment: ReportAttachmentMeta | null = null;
  if (d.attachment) {
    const uploadRes = await saveReportAttachment(d.attachment);
    if (!uploadRes.ok) {
      res.status(uploadRes.status || 400).json({ error: uploadRes.error });
      return;
    }
    savedAttachment = uploadRes.meta;
  }

  const now = new Date().toISOString();
  const report: FollowUpReportRecord = {
    id: genId('rpt'),
    reportRef: genRef(d.reportType === 'additional' ? 'ADR' : 'FUR'),
    leadId: lead.id,
    leadRef: lead.enquiryRef,
    customerId: lead.customerId,
    customerName: lead.customerName,
    customerPhone: lead.customerPhone,
    interestedProperty: lead.propertyRef
      ? `${lead.propertyType || lead.propertyCategory} (${lead.propertyRef})`
      : `${lead.propertyType || lead.propertyCategory} — ${lead.phase}`,
    staffUserId: user.id,
    staffName: user.fullName,
    staffCode: user.staffId || (user.role === 'ceo' ? 'CEO-001' : user.id.slice(0, 8).toUpperCase()),
    reportType: d.reportType,
    contacted: d.contacted,
    contactMethod: d.contactMethod,
    lastContactedDate: d.lastContactedDate,
    lastContactedTime: d.lastContactedTime || '09:00',
    customerResponsiveness: d.customerResponsiveness,
    genuineInterest: d.genuineInterest,
    interestLevel: d.interestLevel,
    decisionStage: d.decisionStage,
    inspectionRequested: d.inspectionRequested,
    expectedToVisit: d.expectedToVisit,
    expectedVisitDate: d.expectedVisitDate || '',
    paymentTimeline: d.paymentTimeline,
    discussionSummary: d.discussionSummary,
    customerResponse: d.customerResponse,
    nextAction: d.nextAction,
    nextFollowUpDate: d.nextFollowUpDate || '',
    nextFollowUpTime: d.nextFollowUpTime || '',
    additionalRemarks: d.additionalRemarks || '',
    attachment: savedAttachment,
    reviewStatus: 'Pending CEO Review', // Always pending until CEO explicitly reviews
    reviewedById: null,
    reviewedByName: null,
    reviewedAt: null,
    reviewComment: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deletedById: null,
    deletedByName: null,
  };

  db.followUpReports.unshift(report);
  lead.updatedAt = now;
  if (d.nextFollowUpDate) {
    lead.followUpDate = d.nextFollowUpDate;
  }

  db.activities.unshift({
    id: genId('act'),
    leadId: lead.id,
    customerId: lead.customerId,
    staffId: user.id,
    staffName: user.fullName,
    type: d.reportType === 'additional' ? 'Follow-up Created' : 'Note Added',
    origin: 'manual', // Staff-recorded report — never claimed as system-verified call
    summary: `${d.reportType === 'additional' ? 'Additional report' : 'Follow-up report'} ${report.reportRef} submitted (staff-recorded ${d.contactMethod} update) — pending CEO review.`,
    createdAt: now,
  });

  if (user.role === 'staff') {
    pushNotification({
      recipientRole: 'ceo',
      recipientUserId: null,
      title: d.reportType === 'additional' ? 'New Additional Report Submitted' : 'New Follow-up Report Submitted',
      message: `${user.fullName} submitted ${report.reportRef} for ${lead.customerName} (${lead.enquiryRef}). Pending review.`,
      category: 'Lead',
    });
  }

  logAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: d.reportType === 'additional' ? 'Additional Report Submitted' : 'Follow-up Report Submitted',
    targetType: 'followUpReport',
    targetId: report.id,
    details: `${report.reportRef} for lead ${lead.enquiryRef} (${lead.customerName}). Status: Pending CEO Review.`,
  });

  saveDb();
  res.status(201).json({ report });
});

app.patch('/api/reports/:id', requireAuth, async (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const report = db.followUpReports.find((r) => r.id === req.params.id);
  if (!report || report.deletedAt) {
    res.status(404).json({ error: 'Report not found or has been deleted.' });
    return;
  }
  if (user.role === 'staff') {
    if (report.staffUserId !== user.id) {
      res.status(403).json({ error: 'You can only edit your own submitted reports.' });
      return;
    }
    if (report.reviewStatus !== 'Pending CEO Review' && report.reviewStatus !== 'Requires Revision') {
      res.status(403).json({ error: 'Confirmed or retained reports cannot be edited by staff.' });
      return;
    }
  }

  const parsed = reportPayloadSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report update.' });
    return;
  }

  const d = parsed.data;
  if (d.attachment) {
    const uploadRes = await saveReportAttachment(d.attachment);
    if (!uploadRes.ok) {
      res.status(uploadRes.status || 400).json({ error: uploadRes.error });
      return;
    }
    if (report.attachment) await deleteStoredAttachmentFile(report.attachment);
    report.attachment = uploadRes.meta;
  } else if (d.removeAttachment && report.attachment) {
    await deleteStoredAttachmentFile(report.attachment);
    report.attachment = null;
  }

  if (d.contacted !== undefined) report.contacted = d.contacted;
  if (d.contactMethod !== undefined) report.contactMethod = d.contactMethod;
  if (d.lastContactedDate !== undefined) report.lastContactedDate = d.lastContactedDate;
  if (d.lastContactedTime !== undefined) report.lastContactedTime = d.lastContactedTime;
  if (d.customerResponsiveness !== undefined) report.customerResponsiveness = d.customerResponsiveness;
  if (d.genuineInterest !== undefined) report.genuineInterest = d.genuineInterest;
  if (d.interestLevel !== undefined) report.interestLevel = d.interestLevel;
  if (d.decisionStage !== undefined) report.decisionStage = d.decisionStage;
  if (d.inspectionRequested !== undefined) report.inspectionRequested = d.inspectionRequested;
  if (d.expectedToVisit !== undefined) report.expectedToVisit = d.expectedToVisit;
  if (d.expectedVisitDate !== undefined) report.expectedVisitDate = d.expectedVisitDate;
  if (d.paymentTimeline !== undefined) report.paymentTimeline = d.paymentTimeline;
  if (d.discussionSummary !== undefined) report.discussionSummary = d.discussionSummary;
  if (d.customerResponse !== undefined) report.customerResponse = d.customerResponse;
  if (d.nextAction !== undefined) report.nextAction = d.nextAction;
  if (d.nextFollowUpDate !== undefined) report.nextFollowUpDate = d.nextFollowUpDate;
  if (d.nextFollowUpTime !== undefined) report.nextFollowUpTime = d.nextFollowUpTime;
  if (d.additionalRemarks !== undefined) report.additionalRemarks = d.additionalRemarks;

  const now = new Date().toISOString();
  const wasRevision = report.reviewStatus === 'Requires Revision';
  report.reviewStatus = 'Pending CEO Review';
  report.updatedAt = now;

  db.reportReviews.unshift({
    id: genId('rv'),
    reportId: report.id,
    reviewerUserId: user.id,
    reviewerName: user.fullName,
    reviewAction: 'resubmit',
    reviewComment: wasRevision ? 'Revised and resubmitted by staff for CEO review.' : 'Updated by owner prior to CEO review.',
    createdAt: now,
  });

  if (user.role === 'staff') {
    pushNotification({
      recipientRole: 'ceo',
      recipientUserId: null,
      title: wasRevision ? 'Revised Report Resubmitted' : 'Report Updated Pending Review',
      message: `${user.fullName} updated ${report.reportRef} for ${report.customerName}. Ready for review.`,
      category: 'Lead',
    });
  }

  logAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: wasRevision ? 'Report Resubmitted' : 'Report Updated',
    targetType: 'followUpReport',
    targetId: report.id,
    details: `${report.reportRef} updated and set to Pending CEO Review.`,
  });

  saveDb();
  res.json({ report });
});

app.delete('/api/reports/:id', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const report = db.followUpReports.find((r) => r.id === req.params.id);
  if (!report || report.deletedAt) {
    res.status(404).json({ error: 'Report not found or already deleted.' });
    return;
  }

  if (user.role === 'staff') {
    if (report.staffUserId !== user.id) {
      res.status(403).json({ error: 'You can only delete your own pending reports.' });
      return;
    }
    if (report.reviewStatus === 'Confirmed by CEO' || report.reviewStatus === 'Retained') {
      res.status(403).json({ error: 'Confirmed or retained reports are locked and cannot be deleted by staff.' });
      return;
    }
  }

  const now = new Date().toISOString();
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 400) : '';
  report.deletedAt = now;
  report.deletedById = user.id;
  report.deletedByName = user.fullName;
  report.reviewStatus = 'Deleted';
  report.updatedAt = now;

  db.reportReviews.unshift({
    id: genId('rv'),
    reportId: report.id,
    reviewerUserId: user.id,
    reviewerName: user.fullName,
    reviewAction: user.role === 'ceo' ? 'delete' : 'staff_delete',
    reviewComment: reason || (user.role === 'ceo' ? 'Soft-deleted by CEO (audit history preserved).' : 'Soft-deleted by submitting staff before confirmation.'),
    createdAt: now,
  });

  if (user.role === 'staff') {
    pushNotification({
      recipientRole: 'ceo',
      recipientUserId: null,
      title: 'Staff Deleted Pending Report',
      message: `${user.fullName} deleted pending report ${report.reportRef} for ${report.customerName}. Audit history preserved.`,
      category: 'System',
    });
  }

  logAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: user.role === 'ceo' ? 'Report Soft-Deleted (CEO)' : 'Report Soft-Deleted (Staff)',
    targetType: 'followUpReport',
    targetId: report.id,
    details: `${report.reportRef} soft-deleted. Audit record preserved.`,
  });

  saveDb();
  res.json({ ok: true, report });
});

app.get('/api/reports/:id/attachment', requireAuth, async (req, res) => {
  const db = getDb();
  const user = req.authUser!;
  const report = db.followUpReports.find((r) => r.id === req.params.id);
  if (!report || !report.attachment) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }
  if (user.role !== 'ceo' && (report.staffUserId !== user.id || report.deletedAt)) {
    res.status(403).json({ error: 'You are not authorized to download this attachment.' });
    return;
  }
  const safeStored = path.basename(report.attachment.storedFilename);
  const downloadName = path.basename(report.attachment.originalName).replace(/[\r\n"]/g, '_');

  if (report.attachment.storage === 'supabase') {
    if (!getSupabaseAdmin()) {
      res.status(503).json({
        error: 'Supabase Storage is temporarily unavailable. Please try downloading this attachment again shortly.',
      });
      return;
    }
    const buf = await downloadReportAttachmentFromSupabase(safeStored);
    if (!buf) {
      res.status(404).json({ error: 'Attachment file is missing from Supabase Storage.' });
      return;
    }
    res.setHeader('Content-Type', report.attachment.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
    return;
  }

  const fullPath = path.resolve(UPLOADS_DIR, safeStored);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Attachment file is missing from storage.' });
    return;
  }
  res.setHeader('Content-Type', report.attachment.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(fullPath);
});

app.post('/api/admin/reports/:id/review', requireCeo, (req, res) => {
  const schema = z.object({
    action: z.enum(['confirm', 'request_revision', 'retain', 'delete']),
    reviewComment: z.string().trim().max(1000).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review action.' });
    return;
  }
  const db = getDb();
  const ceo = req.authUser!;
  const report = db.followUpReports.find((r) => r.id === req.params.id);
  if (!report) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (report.deletedAt && parsed.data.action !== 'delete') {
    res.status(400).json({ error: 'Deleted reports cannot be modified.' });
    return;
  }

  const now = new Date().toISOString();
  const statusMap: Record<'confirm' | 'request_revision' | 'retain' | 'delete', ReportReviewStatus> = {
    confirm: 'Confirmed by CEO',
    request_revision: 'Requires Revision',
    retain: 'Retained',
    delete: 'Deleted',
  };
  const nextStatus = statusMap[parsed.data.action];
  report.reviewStatus = nextStatus;
  report.reviewedById = ceo.id;
  report.reviewedByName = ceo.fullName;
  report.reviewedAt = now;
  report.reviewComment = parsed.data.reviewComment || null;
  report.updatedAt = now;

  if (parsed.data.action === 'delete') {
    report.deletedAt = now;
    report.deletedById = ceo.id;
    report.deletedByName = ceo.fullName;
  }

  const reviewEntry = {
    id: genId('rv'),
    reportId: report.id,
    reviewerUserId: ceo.id,
    reviewerName: ceo.fullName,
    reviewAction: parsed.data.action,
    reviewComment:
      parsed.data.reviewComment ||
      (parsed.data.action === 'confirm'
        ? 'Confirmed by CEO.'
        : parsed.data.action === 'request_revision'
          ? 'Revision requested by CEO.'
          : parsed.data.action === 'retain'
            ? 'Retained for estate records.'
            : 'Soft-deleted by CEO (audit preserved).'),
    createdAt: now,
  };
  db.reportReviews.unshift(reviewEntry);

  pushNotification({
    recipientRole: 'staff',
    recipientUserId: report.staffUserId,
    title:
      parsed.data.action === 'confirm'
        ? `Report Confirmed: ${report.reportRef}`
        : parsed.data.action === 'request_revision'
          ? `Revision Requested: ${report.reportRef}`
          : parsed.data.action === 'retain'
            ? `Report Retained: ${report.reportRef}`
            : `Report Removed by CEO: ${report.reportRef}`,
    message: `${ceo.fullName} marked ${report.reportRef} (${report.customerName}) as ${nextStatus}.${parsed.data.reviewComment ? ` Comment: ${parsed.data.reviewComment}` : ''}`,
    category: 'System',
  });

  logAudit({
    actorId: ceo.id,
    actorName: ceo.fullName,
    actorRole: 'ceo',
    action: `Report ${nextStatus}`,
    targetType: 'followUpReport',
    targetId: report.id,
    details: `${report.reportRef} (${report.staffName} — ${report.customerName}) -> ${nextStatus}.${parsed.data.reviewComment ? ` Note: ${parsed.data.reviewComment}` : ''}`,
  });

  saveDb();
  res.json({ report, review: reviewEntry });
});

// ======================================================
// CEO / ADMINISTRATOR ONLY ENDPOINTS
// ======================================================

app.post('/api/admin/leads/:id/assign', requireCeo, (req, res) => {
  const schema = z.object({
    assignedStaffId: z.string().trim().max(60).nullable(),
    reason: z.string().trim().max(300).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assignment request.' });
    return;
  }
  const db = getDb();
  const lead = db.leads.find((l) => l.id === req.params.id);
  if (!lead) {
    res.status(404).json({ error: 'Lead not found.' });
    return;
  }
  const prev = lead.assignedStaffId;
  const next = parsed.data.assignedStaffId;
  if (next) {
    const targetStaff = db.profiles.find((p) => p.id === next && p.status === 'active');
    if (!targetStaff) {
      res.status(400).json({ error: 'Selected staff member is not active.' });
      return;
    }
  }
  const now = new Date().toISOString();
  lead.assignedStaffId = next;
  lead.updatedAt = now;
  const cust = db.customers.find((c) => c.id === lead.customerId);
  if (cust) cust.assignedStaffId = next;

  db.assignments.unshift({
    id: genId('asn'),
    leadId: lead.id,
    fromStaffId: prev,
    toStaffId: next,
    assignedById: req.authUser!.id,
    reason: parsed.data.reason,
    createdAt: now,
  });

  const assigneeName = next ? db.profiles.find((p) => p.id === next)?.fullName || 'Staff' : 'Unassigned';
  db.activities.unshift({
    id: genId('act'),
    leadId: lead.id,
    customerId: lead.customerId,
    staffId: req.authUser!.id,
    staffName: req.authUser!.fullName,
    type: prev ? 'Lead Reassigned' : 'Lead Assigned',
    origin: 'system',
    summary: `Lead ${lead.enquiryRef} assigned to ${assigneeName}.`,
    createdAt: now,
  });
  if (next) {
    pushNotification({
      recipientRole: 'staff',
      recipientUserId: next,
      title: prev ? 'Lead Reassigned to You' : 'New Lead Assignment',
      message: `${lead.customerName} (${lead.enquiryRef}) has been assigned to you.`,
      category: 'Assignment',
    });
  }
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: prev ? 'Lead Reassigned' : 'Lead Assigned',
    targetType: 'lead',
    targetId: lead.id,
    details: `${lead.enquiryRef} -> ${assigneeName}`,
  });
  saveDb();
  res.json({ lead });
});

const propertyVideoSchema = z.object({
  id: z.string().trim().min(1).max(80),
  source: z.enum(['upload', 'url']),
  provider: z.enum(['youtube', 'vimeo', 'direct', 'supabase', 'social']),
  url: z.string().trim().min(1).max(1000),
  title: z.string().trim().max(120).optional(),
  platformName: z.string().trim().max(40).optional(),
  mimeType: z.string().trim().max(80).optional(),
  sizeBytes: z.number().min(0).max(MAX_PROPERTY_VIDEO_BYTES).optional(),
  storage: z.literal('supabase').optional(),
  storagePath: z.string().trim().max(120).optional(),
  createdAt: z.string().trim().max(60).optional(),
});

function sanitizePropertyVideos(
  rawVideos: Array<z.infer<typeof propertyVideoSchema>>
): { ok: true; videos: PropertyVideoItem[] } | { ok: false; error: string } {
  const cleaned: PropertyVideoItem[] = [];
  for (const v of rawVideos) {
    if (v.source === 'upload' || v.provider === 'supabase') {
      try {
        const parsed = new URL(v.url);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
          return { ok: false, error: 'Uploaded video URL must be a valid https:// URL.' };
        }
        if (v.storagePath && !/^[a-f0-9]{24}\.(mp4|webm|mov)$/i.test(v.storagePath)) {
          return { ok: false, error: 'Invalid uploaded video storage path.' };
        }
        cleaned.push({
          ...v,
          source: 'upload',
          provider: 'supabase',
          url: parsed.toString(),
          storage: 'supabase',
        });
      } catch {
        return { ok: false, error: 'Uploaded video URL is invalid.' };
      }
      continue;
    }

    const parsedUrl = parseAndNormalizeVideoUrl(v.url);
    if (!parsedUrl.ok) {
      return { ok: false, error: parsedUrl.error };
    }
    cleaned.push({
      id: v.id,
      source: 'url',
      provider: parsedUrl.provider,
      url: parsedUrl.normalizedUrl,
      title: v.title,
      platformName: parsedUrl.platformName,
      createdAt: v.createdAt,
    });
  }
  return { ok: true, videos: cleaned };
}

const propertyBaseSchema = z.object({
  referenceCode: z.string().trim().min(2).max(40),
  title: z.string().trim().min(3).max(160),
  category: z.enum(['House', 'Land', 'Apartment', 'Commercial', 'Investment']),
  propertyType: z.string().trim().min(2).max(80),
  listingType: z.enum(['Sale', 'Rent', 'Land', 'Investment']),
  phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3']),
  location: z.string().trim().min(2).max(160),
  price: z.number().min(0),
  pricePeriod: z.enum(['total', 'per year']).optional().default('total'),
  bedrooms: z.number().int().min(0).max(20).nullable().optional().default(null),
  bathrooms: z.number().int().min(0).max(20).nullable().optional().default(null),
  plotSizeSqm: z.number().min(0),
  summary: z.string().trim().max(260).default(''),
  description: z.string().trim().max(3000).default(''),
  features: z.array(z.string().trim().max(80)).default([]),
  images: z
    .array(
      z
        .string()
        .trim()
        .max(1000)
        .refine(validatePropertyImageUrl, 'Invalid property image URL.')
    )
    .max(20)
    .default([]),
  videos: z.array(propertyVideoSchema).max(10).optional().default([]),
  paymentOptionIds: z.array(z.string().trim().max(60)).default(['plan-outright']),
  availability: z.enum(['Draft', 'Published', 'Reserved', 'Sold', 'Rented', 'Unavailable', 'Archived']),
  featured: z.boolean().default(false),
  isDemoRecord: z.boolean().default(false),
  titleDocumentNote: z.string().trim().max(240).default(''),
});

const propertySchema = propertyBaseSchema.superRefine((data, ctx) => {
  const imageCount = data.images?.length || 0;
  const videoCount = data.videos?.length || 0;
  if (imageCount + videoCount < 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['images'],
      message: 'Add at least one property photo or one property video before saving.',
    });
  }
});

app.post('/api/admin/properties/upload-image', requireCeo, async (req, res) => {
  const schema = z.object({
    originalName: z.string().trim().min(1).max(160),
    mimeType: z.string().trim().min(3).max(80),
    base64Data: z.string().min(1).max(7_500_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image payload.' });
    return;
  }
  try {
    const saved = await savePropertyImage(parsed.data);
    if (!saved.ok) {
      res.status(saved.status || 400).json({ error: saved.error });
      return;
    }
    res.status(201).json({
      ok: true,
      url: saved.url,
      filename: saved.filename,
      bucket: saved.bucket,
      storagePath: saved.storagePath,
      storage: saved.storage,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to save property image.',
    });
  }
});

// Delete an unreferenced uploaded property image from Supabase Storage (never deletes bundled /src/assets/images/*)
app.delete('/api/admin/properties/image', requireCeo, async (req, res) => {
  const schema = z.object({
    url: z.string().trim().min(1).max(1000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image URL.' });
    return;
  }
  const targetUrl = parsed.data.url;
  if (targetUrl.startsWith('/src/assets/images/')) {
    res.status(400).json({ error: 'Original bundled estate assets cannot be deleted from storage.' });
    return;
  }
  const db = getDb();
  const stillReferenced = db.properties.some((p) => (p.images || []).includes(targetUrl));
  if (stillReferenced) {
    res.status(409).json({
      error: 'This image is still attached to a saved property. Save the property without it first before deleting the file.',
    });
    return;
  }
  // Extract flat filename strictly from Supabase public URL for property-images bucket
  const marker = `/storage/v1/object/public/${SUPABASE_PROPERTY_BUCKET}/`;
  const idx = targetUrl.indexOf(marker);
  if (idx === -1) {
    res.json({ ok: true, skipped: true });
    return;
  }
  const storagePath = decodeURIComponent(targetUrl.slice(idx + marker.length).split('?')[0]);
  if (!/^[a-f0-9]{24}\.(jpg|jpeg|png|webp)$/i.test(storagePath)) {
    res.status(400).json({ error: 'Invalid Supabase image storage path.' });
    return;
  }
  const removed = await deletePropertyImageFromSupabase(storagePath);
  if (!removed.ok) {
    res.status(502).json({ error: removed.error || 'Could not remove image from Supabase Storage.' });
    return;
  }
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Property Image Deleted',
    targetType: 'storage',
    targetId: storagePath,
    details: `Removed unreferenced image ${storagePath} from Supabase ${SUPABASE_PROPERTY_BUCKET} bucket.`,
  });
  saveDb();
  res.json({ ok: true });
});

// Audit property images/videos against Supabase Storage buckets to detect manually deleted files
app.get('/api/admin/storage/media-audit', requireCeo, async (_req, res) => {
  const db = getDb();
  const supabaseReady = Boolean(getSupabaseAdmin());
  if (!supabaseReady) {
    const missingLocal: Array<{ propertyId: string; referenceCode: string; kind: 'image'; url: string; reason: string }> = [];
    for (const p of db.properties) {
      for (const imgUrl of p.images || []) {
        if (imgUrl.startsWith('/api/public/property-images/')) {
          const fname = imgUrl.replace('/api/public/property-images/', '').split('?')[0];
          const localPath = path.join(PROP_IMAGES_DIR, path.basename(fname));
          if (!fs.existsSync(localPath)) {
            missingLocal.push({
              propertyId: p.id,
              referenceCode: p.referenceCode,
              kind: 'image',
              url: imgUrl,
              reason: 'Local upload file missing from disk (requires Supabase Storage).',
            });
          }
        }
      }
    }
    res.json({
      supabaseConnected: false,
      checkedBuckets: [],
      missingItems: missingLocal,
      message: 'Supabase Storage is not connected; checked local upload paths only.',
    });
    return;
  }

  const [imagesRes, videosRes] = await Promise.all([
    listSupabaseBucketFiles(SUPABASE_PROPERTY_BUCKET),
    listSupabaseBucketFiles(SUPABASE_PROPERTY_VIDEOS_BUCKET),
  ]);
  const missingItems: Array<{ propertyId: string; referenceCode: string; kind: 'image' | 'video'; url: string; reason: string }> = [];
  const imgMarker = `/storage/v1/object/public/${SUPABASE_PROPERTY_BUCKET}/`;

  for (const p of db.properties) {
    for (const imgUrl of p.images || []) {
      const mIdx = imgUrl.indexOf(imgMarker);
      if (mIdx !== -1 && imagesRes.ok) {
        const fname = decodeURIComponent(imgUrl.slice(mIdx + imgMarker.length).split('?')[0]);
        if (!imagesRes.files.has(fname)) {
          missingItems.push({
            propertyId: p.id,
            referenceCode: p.referenceCode,
            kind: 'image',
            url: imgUrl,
            reason: `File "${fname}" not found in Supabase "${SUPABASE_PROPERTY_BUCKET}" bucket.`,
          });
        }
      } else if (imgUrl.startsWith('/api/public/property-images/')) {
        const fname = imgUrl.replace('/api/public/property-images/', '').split('?')[0];
        const localPath = path.join(PROP_IMAGES_DIR, path.basename(fname));
        if (!fs.existsSync(localPath)) {
          missingItems.push({
            propertyId: p.id,
            referenceCode: p.referenceCode,
            kind: 'image',
            url: imgUrl,
            reason: 'Legacy local upload file missing from disk.',
          });
        }
      }
    }
    for (const v of p.videos || []) {
      if (v.storage === 'supabase' && v.storagePath && videosRes.ok) {
        if (!videosRes.files.has(v.storagePath)) {
          missingItems.push({
            propertyId: p.id,
            referenceCode: p.referenceCode,
            kind: 'video',
            url: v.url,
            reason: `File "${v.storagePath}" not found in Supabase "${SUPABASE_PROPERTY_VIDEOS_BUCKET}" bucket.`,
          });
        }
      }
    }
  }

  res.json({
    supabaseConnected: true,
    checkedBuckets: [
      ...(imagesRes.ok ? [SUPABASE_PROPERTY_BUCKET] : []),
      ...(videosRes.ok ? [SUPABASE_PROPERTY_VIDEOS_BUCKET] : []),
    ],
    missingItems,
    message:
      missingItems.length === 0
        ? 'All tracked Supabase media files and legacy local uploads are present.'
        : `Found ${missingItems.length} missing media reference(s) — review and replace or remove them.`,
  });
});

// CEO-created inspection booking with duplicate guard
app.post('/api/admin/inspections', requireCeo, (req, res) => {
  const schema = z.object({
    customerName: z.string().trim().min(2).max(120),
    customerPhone: phoneSchema,
    propertyId: z.string().trim().max(60).nullable().optional().default(null),
    propertyTitle: z.string().trim().min(2).max(160),
    phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3', 'Other', 'Not Sure']).default('Phase 1'),
    preferredDate: z.string().trim().min(8).max(30),
    preferredTime: z.string().trim().min(2).max(30),
    assignedStaffId: z.string().trim().max(60).nullable().optional().default(null),
    status: z.enum(['Requested', 'Scheduled', 'Completed', 'Rescheduled', 'Cancelled']).default('Scheduled'),
    outcomeNotes: z.string().trim().max(1000).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inspection details.' });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const dup = db.inspections.find(
    (i) =>
      i.status !== 'Cancelled' &&
      i.customerPhone.trim() === d.customerPhone.trim() &&
      i.propertyTitle.trim().toLowerCase() === d.propertyTitle.trim().toLowerCase() &&
      i.preferredDate === d.preferredDate &&
      i.preferredTime === d.preferredTime
  );
  if (dup) {
    res.status(409).json({
      error: 'An active inspection booking already exists for this client, property, date, and time.',
    });
    return;
  }
  const now = new Date().toISOString();
  const insp = {
    id: genId('insp'),
    leadId: null,
    customerId: null,
    customerName: d.customerName,
    customerPhone: d.customerPhone,
    propertyId: d.propertyId,
    propertyTitle: d.propertyTitle,
    phase: d.phase,
    preferredDate: d.preferredDate,
    preferredTime: d.preferredTime,
    status: d.status,
    assignedStaffId: d.assignedStaffId,
    outcomeNotes: d.outcomeNotes,
    createdAt: now,
    updatedAt: now,
  };
  db.inspections.unshift(insp);
  if (insp.assignedStaffId) {
    pushNotification({
      recipientRole: 'staff',
      recipientUserId: insp.assignedStaffId,
      title: 'Inspection Scheduled',
      message: `Site inspection booked for ${insp.customerName} on ${insp.preferredDate} at ${insp.preferredTime}.`,
      category: 'Inspection',
    });
  }
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Inspection Created',
    targetType: 'inspection',
    targetId: insp.id,
    details: `${insp.customerName} — ${insp.propertyTitle} (${insp.preferredDate} ${insp.preferredTime}, ${insp.status})`,
  });
  saveDb();
  res.status(201).json({ inspection: insp });
});

app.post('/api/admin/properties/video-upload-url', requireCeo, async (req, res) => {
  const schema = z.object({
    originalName: z.string().trim().min(1).max(160),
    mimeType: z.string().trim().min(3).max(80),
    sizeBytes: z.number().int().positive().max(MAX_PROPERTY_VIDEO_BYTES),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: `Invalid video metadata. Accepted formats: MP4, WebM, MOV (max ${Math.round(MAX_PROPERTY_VIDEO_BYTES / (1024 * 1024))} MB).`,
    });
    return;
  }
  const cleanOriginal = path.basename(parsed.data.originalName).replace(/[\r\n"]/g, '_').slice(0, 140);
  const ext = path.extname(cleanOriginal).toLowerCase();
  const expectedMime = ALLOWED_VIDEO_MIME_BY_EXT[ext];
  if (!expectedMime || parsed.data.mimeType !== expectedMime) {
    res.status(400).json({ error: 'Unsupported video format. Please upload MP4, WebM, or MOV.' });
    return;
  }

  if (!getSupabaseAdmin()) {
    res.status(503).json({
      error:
        'Direct video uploads require persistent Supabase Storage (property-videos bucket). Configure Supabase environment variables first, or paste a YouTube, Vimeo, or direct HTTPS video URL instead.',
    });
    return;
  }

  const storedFilename = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  try {
    const signed = await createPropertyVideoSignedUpload(storedFilename);
    if (!signed.ok) {
      const status = /does not exist|not configured/i.test(signed.error) ? 503 : 502;
      res.status(status).json({ error: signed.error });
      return;
    }
    res.status(201).json({
      ok: true,
      signedUrl: signed.signedUrl,
      token: signed.token,
      path: signed.path,
      publicUrl: signed.publicUrl,
      bucket: SUPABASE_PROPERTY_VIDEOS_BUCKET,
      mimeType: expectedMime,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to prepare property video upload.',
    });
  }
});

app.delete('/api/admin/properties/video', requireCeo, async (req, res) => {
  const schema = z.object({
    storagePath: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{24}\.(mp4|webm|mov)$/i, 'Invalid video storage path.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid video path.' });
    return;
  }
  const db = getDb();
  const stillReferenced = db.properties.some((p) =>
    (p.videos || []).some((v) => v.storagePath === parsed.data.storagePath)
  );
  if (stillReferenced) {
    res.status(409).json({
      error: 'This video is still attached to a saved property. Save the property without it first before deleting the file.',
    });
    return;
  }
  const removed = await deletePropertyVideoFromSupabase(parsed.data.storagePath);
  if (!removed.ok) {
    res.status(502).json({ error: removed.error || 'Could not remove video from Supabase Storage.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/admin/properties', requireCeo, (req, res) => {
  const parsed = propertySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid property details.' });
    return;
  }
  const checkedVideos = sanitizePropertyVideos(parsed.data.videos || []);
  if (!checkedVideos.ok) {
    res.status(400).json({ error: checkedVideos.error });
    return;
  }
  const db = getDb();
  const now = new Date().toISOString();
  const slug = `${parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${genId('x').slice(-4)}`;
  const prop: PropertyRecord = {
    id: genId('prop'),
    slug,
    ...parsed.data,
    videos: checkedVideos.videos,
    createdAt: now,
    updatedAt: now,
  };
  db.properties.unshift(prop);
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Property Created',
    targetType: 'property',
    targetId: prop.id,
    details: `${prop.referenceCode} — ${prop.title} (${prop.availability}, ${prop.images.length} photo(s), ${checkedVideos.videos.length} video(s))`,
  });
  saveDb();
  res.status(201).json({ property: prop });
});

app.patch('/api/admin/properties/:id', requireCeo, (req, res) => {
  const db = getDb();
  const prop = db.properties.find((p) => p.id === req.params.id);
  if (!prop) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  const parsed = propertyBaseSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.' });
    return;
  }
  let nextVideos = Array.isArray(prop.videos) ? prop.videos : [];
  if (parsed.data.videos !== undefined) {
    const checkedVideos = sanitizePropertyVideos(parsed.data.videos);
    if (!checkedVideos.ok) {
      res.status(400).json({ error: checkedVideos.error });
      return;
    }
    nextVideos = checkedVideos.videos;
  }
  const nextImages = parsed.data.images !== undefined ? parsed.data.images : prop.images;
  if (nextImages.length + nextVideos.length < 1) {
    res.status(400).json({
      error: 'A property must keep at least one photo or one video.',
    });
    return;
  }
  Object.assign(prop, parsed.data, {
    images: nextImages,
    videos: nextVideos,
    updatedAt: new Date().toISOString(),
  });
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Property Updated',
    targetType: 'property',
    targetId: prop.id,
    details: `${prop.referenceCode} updated (${prop.availability}, ${prop.images.length} photo(s), ${nextVideos.length} video(s)).`,
  });
  saveDb();
  res.json({ property: prop });
});

app.delete('/api/admin/properties/:id', requireCeo, (req, res) => {
  const db = getDb();
  const idx = db.properties.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  const [removed] = db.properties.splice(idx, 1);
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Property Deleted',
    targetType: 'property',
    targetId: removed.id,
    details: `${removed.referenceCode} — ${removed.title}`,
  });
  saveDb();
  res.json({ ok: true });
});

const employmentStatusToAccountStatus: Record<string, 'active' | 'inactive' | 'suspended' | 'dismissed'> = {
  Active: 'active',
  'On Leave': 'active',
  Suspended: 'suspended',
  Dismissed: 'dismissed',
  Inactive: 'inactive',
};

const accountStatusToEmploymentStatus: Record<string, 'Active' | 'On Leave' | 'Suspended' | 'Dismissed' | 'Inactive'> = {
  active: 'Active',
  suspended: 'Suspended',
  dismissed: 'Dismissed',
  inactive: 'Inactive',
};

app.get('/api/admin/staff/next-code', requireCeo, (_req, res) => {
  const db = getDb();
  res.json({ staffCode: generateNextStaffCode(db) });
});

// ======================================================
// CEO STAFF INVITATIONS (SUPABASE AUTH INVITE LINKS)
// ======================================================

app.get('/api/admin/staff/invitations', requireCeo, (_req, res) => {
  const db = getDb();
  const list = (db.staffInvitations || []).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({
    invitations: list,
    emailOtpReady: isSupabaseEmailOtpConfigured(),
  });
});

app.post('/api/admin/staff/invite', requireCeo, async (req, res) => {
  const inviteLimit = await checkAndIncrementRateLimit(
    buildRateKey('ceo_invite_ip', getClientIp(req)),
    20,
    AUTH_WINDOW_MS
  );
  if (!inviteLimit.allowed) {
    res.setHeader('Retry-After', String(inviteLimit.retryAfterSec));
    res.status(429).json({
      error: 'Too many invitation requests. Please wait about one minute, then try again.',
      retryAfterSec: inviteLimit.retryAfterSec,
    });
    return;
  }

  const schema = z.object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(160),
    phone: phoneSchema,
    role: z.enum(['staff', 'manager', 'ceo']).default('staff'),
    department: z.string().trim().min(2).max(80).default('Sales & Advisory'),
    jobPosition: z.string().trim().max(80).optional().default('Sales Officer'),
    staffId: z.string().trim().max(40).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please check the invitation details and try again.' });
    return;
  }

  if (!isSupabaseEmailOtpConfigured()) {
    res.status(503).json({
      error: 'Email invitations are not set up yet. Open Settings & Storage to finish setup, then try again.',
    });
    return;
  }

  if (getPersistenceStatus().mode === 'supabase_unavailable') {
    res.status(503).json({
      error: 'The database is not set up yet, so no email was sent. Open Settings & Storage to finish setup, then try again.',
    });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  if (db.profiles.some((p) => p.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'A staff account with this email already exists.' });
    return;
  }

  if (!db.staffInvitations) db.staffInvitations = [];
  const requestedCode = parsed.data.staffId.trim().toUpperCase();
  const staffId = requestedCode || generateNextStaffCode(db);
  if (db.profiles.some((p) => (p.staffId || '').trim().toUpperCase() === staffId)) {
    res.status(409).json({ error: `Staff Code ${staffId} is already in use.` });
    return;
  }

  // Revoke any prior pending invite for the same email and remove its unactivated Auth stub
  const priorPending = db.staffInvitations.filter(
    (existing) => existing.email.toLowerCase() === email && existing.status === 'pending'
  );
  for (const existing of priorPending) {
    existing.status = 'revoked';
    existing.updatedAt = new Date().toISOString();
    if (existing.supabaseUserId) {
      await deleteUnactivatedSupabaseUser(existing.supabaseUserId, email);
    }
  }

  const activateUrl = getActivateUrl(req);
  const inviteRes = await sendSupabaseInviteLink(
    email,
    {
      invited_by_pinnacle: true,
      full_name: parsed.data.fullName,
      staff_id: staffId,
      role: parsed.data.role,
    },
    activateUrl
  );
  if (!inviteRes.ok) {
    if (inviteRes.rateLimited) {
      if (inviteRes.retryAfterSec) res.setHeader('Retry-After', String(inviteRes.retryAfterSec));
      res.status(429).json({
        error: inviteRes.error,
        retryAfterSec: inviteRes.retryAfterSec,
      });
      return;
    }
    res.status(inviteRes.alreadyRegistered ? 409 : 502).json({ error: inviteRes.error });
    return;
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const invitation: StaffInvitationRecord = {
    id: genId('inv'),
    email,
    fullName: parsed.data.fullName,
    phone: parsed.data.phone,
    staffId,
    department: parsed.data.department,
    jobPosition: parsed.data.jobPosition || 'Sales Officer',
    role: parsed.data.role,
    status: 'pending',
    expiresAt,
    attempts: 0,
    maxAttempts: 5,
    usedAt: null,
    invitedById: req.authUser!.id,
    invitedByName: req.authUser!.fullName,
    supabaseUserId: inviteRes.supabaseUserId,
    lastSentAt: now.toISOString(),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  db.staffInvitations.unshift(invitation);

  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Staff Invitation Link Sent',
    targetType: 'invitation',
    targetId: invitation.id,
    details: `Sent Supabase Auth invitation link to ${email} for ${invitation.fullName} (${staffId}, role=${invitation.role}).`,
  });
  saveDb();
  res.status(201).json({ ok: true, invitation });
});

app.post('/api/admin/staff/invitations/:id/resend', requireCeo, async (req, res) => {
  if (!isSupabaseEmailOtpConfigured()) {
    res.status(503).json({
      error: 'Email invitations are not set up yet. Open Settings & Storage to finish setup, then try again.',
    });
    return;
  }
  if (getPersistenceStatus().mode === 'supabase_unavailable') {
    res.status(503).json({
      error: 'The database is not set up yet, so no email was sent. Open Settings & Storage to finish setup, then try again.',
    });
    return;
  }
  const db = getDb();
  const inv = (db.staffInvitations || []).find((i) => i.id === req.params.id);
  if (!inv) {
    res.status(404).json({ error: 'We could not find that invitation. Refresh the page and try again.' });
    return;
  }
  if (inv.status !== 'pending' && inv.status !== 'expired') {
    const statusMsg =
      inv.status === 'accepted'
        ? 'This staff member has already activated their account. No new invitation is needed.'
        : inv.status === 'revoked'
          ? 'This invitation was cancelled. Please send a new invitation instead.'
          : 'This invitation can no longer be resent. Please send a new invitation.';
    res.status(409).json({ error: statusMsg });
    return;
  }
  if (db.profiles.some((p) => p.email.toLowerCase() === inv.email.toLowerCase())) {
    inv.status = 'revoked';
    inv.updatedAt = new Date().toISOString();
    saveDb();
    res.status(409).json({ error: 'A staff account with this email already exists.' });
    return;
  }
  const resendLimit = await checkAndIncrementRateLimit(
    buildRateKey('invite_resend', inv.email),
    3,
    AUTH_WINDOW_MS
  );
  if (!resendLimit.allowed) {
    res.setHeader('Retry-After', String(resendLimit.retryAfterSec));
    res.status(429).json({
      error: 'Too many invitation requests for this email. Please wait about one minute, then try again.',
      retryAfterSec: resendLimit.retryAfterSec,
    });
    return;
  }

  // Delete the previous unactivated Auth invite so the old link is invalidated and a fresh invite email can be sent
  await deleteUnactivatedSupabaseUser(inv.supabaseUserId, inv.email);

  const activateUrl = getActivateUrl(req);
  const inviteRes = await sendSupabaseInviteLink(
    inv.email,
    {
      invited_by_pinnacle: true,
      full_name: inv.fullName,
      staff_id: inv.staffId,
      role: inv.role,
    },
    activateUrl
  );
  if (!inviteRes.ok) {
    if (inviteRes.rateLimited) {
      if (inviteRes.retryAfterSec) res.setHeader('Retry-After', String(inviteRes.retryAfterSec));
      res.status(429).json({
        error: inviteRes.error,
        retryAfterSec: inviteRes.retryAfterSec,
      });
      return;
    }
    res.status(inviteRes.alreadyRegistered ? 409 : 502).json({ error: inviteRes.error });
    return;
  }
  const now = new Date();
  inv.status = 'pending';
  inv.attempts = 0;
  inv.supabaseUserId = inviteRes.supabaseUserId;
  inv.lastSentAt = now.toISOString();
  inv.expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  inv.updatedAt = now.toISOString();
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Staff Invitation Link Resent',
    targetType: 'invitation',
    targetId: inv.id,
    details: `Resent Supabase Auth invitation link to ${inv.email}.`,
  });
  saveDb();
  res.json({ ok: true, invitation: inv });
});

app.post('/api/admin/staff/invitations/:id/revoke', requireCeo, async (req, res) => {
  const db = getDb();
  const inv = (db.staffInvitations || []).find((i) => i.id === req.params.id);
  if (!inv) {
    res.status(404).json({ error: 'We could not find that invitation. Refresh the page and try again.' });
    return;
  }
  if (inv.status === 'accepted') {
    res.status(409).json({
      error: 'This staff member has already activated their account, so the invitation cannot be cancelled.',
    });
    return;
  }
  inv.status = 'revoked';
  inv.updatedAt = new Date().toISOString();

  // Remove the unactivated Auth invite stub so the old Supabase link stops working immediately
  if (!db.profiles.some((p) => p.email.toLowerCase() === inv.email.toLowerCase())) {
    await deleteUnactivatedSupabaseUser(inv.supabaseUserId, inv.email);
  }

  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Staff Invitation Revoked',
    targetType: 'invitation',
    targetId: inv.id,
    details: `Revoked pending invitation for ${inv.email} (${inv.staffId}).`,
  });
  saveDb();
  res.json({ ok: true, invitation: inv });
});

app.post('/api/admin/staff', requireCeo, async (req, res) => {
  const schema = z.object({
    staffId: z.string().trim().max(40).optional().default(''),
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(160),
    phone: phoneSchema,
    role: z.enum(['staff', 'manager', 'ceo']).default('staff'),
    department: z.string().trim().min(2).max(80).default('Sales & Advisory'),
    jobPosition: z.string().trim().max(80).optional().default('Sales Officer'),
    employmentStatus: z.enum(['Active', 'On Leave', 'Suspended', 'Dismissed', 'Inactive']).optional().default('Active'),
    dateJoined: z.string().trim().max(40).optional().default(''),
    tempPassword: z.string().min(8, 'Temporary password must be at least 8 characters.').max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please check the staff details and try again.' });
    return;
  }
  if ((IS_VERCEL && !getSupabaseAdmin()) || getPersistenceStatus().mode === 'supabase_unavailable') {
    res.status(503).json({
      error: 'The database is not set up yet. Open Settings & Storage to finish setup before adding staff.',
    });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  if (db.profiles.some((p) => p.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const requestedCode = parsed.data.staffId.trim().toUpperCase();
  const generatedStaffId = requestedCode || generateNextStaffCode(db);
  if (db.profiles.some((p) => (p.staffId || '').trim().toUpperCase() === generatedStaffId)) {
    res.status(409).json({ error: `Staff Code ${generatedStaffId} is already assigned to another staff member.` });
    return;
  }

  let profileId = genId('usr');
  if (getSupabaseAdmin()) {
    const authRes = await upsertSupabaseAuthUser({
      email,
      password: parsed.data.tempPassword,
      metadata: {
        full_name: parsed.data.fullName,
        role: parsed.data.role,
        staff_id: generatedStaffId,
        department: parsed.data.department,
      },
    });
    if (!authRes.ok) {
      res.status(409).json({ error: authRes.error });
      return;
    }
    profileId = authRes.supabaseUserId;
  }

  const { hash, salt } = hashPassword(parsed.data.tempPassword);
  const now = new Date().toISOString();
  const empStatus = parsed.data.employmentStatus || 'Active';
  const profile = {
    id: profileId,
    staffId: generatedStaffId,
    fullName: parsed.data.fullName,
    email,
    phone: parsed.data.phone,
    role: parsed.data.role as UserRole,
    department: parsed.data.department,
    jobPosition: parsed.data.jobPosition || 'Sales Officer',
    status: employmentStatusToAccountStatus[empStatus] || 'active',
    employmentStatus: empStatus,
    dateJoined: parsed.data.dateJoined || now.slice(0, 10),
    mustChangePassword: true,
    passwordHash: hash,
    passwordSalt: salt,
    tokenVersion: 1,
    createdBy: req.authUser!.id,
    createdAt: now,
    updatedAt: now,
  };
  db.profiles.push(profile);
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Staff Account Created',
    targetType: 'profile',
    targetId: profile.id,
    details: `Created ${profile.role} account ${profile.staffId} for ${profile.fullName} (${profile.email}) — ${profile.jobPosition}, ${profile.department}.`,
  });
  saveDb();
  const persistence = getPersistenceStatus();
  res.status(201).json({
    staff: toSafeUser(profile),
    persistence,
    warning:
      persistence.mode !== 'supabase'
        ? 'Staff account was saved to local data/db.json only. Connect Supabase so accounts persist across devices and deployments.'
        : undefined,
  });
});

app.patch('/api/admin/staff/:id', requireCeo, (req, res) => {
  const schema = z.object({
    staffId: z.string().trim().max(40).optional(),
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().max(25).optional(),
    department: z.string().trim().max(80).optional(),
    jobPosition: z.string().trim().max(80).optional(),
    dateJoined: z.string().trim().max(40).optional(),
    role: z.enum(['staff', 'manager', 'ceo']).optional(),
    status: z.enum(['active', 'inactive', 'suspended', 'dismissed']).optional(),
    employmentStatus: z.enum(['Active', 'On Leave', 'Suspended', 'Dismissed', 'Inactive']).optional(),
    resetTempPassword: z.string().min(8).max(128).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please check the staff details and try again.' });
    return;
  }
  const db = getDb();
  const profile = db.profiles.find((p) => p.id === req.params.id);
  if (!profile) {
    res.status(404).json({ error: 'We could not find that staff account. Refresh the page and try again.' });
    return;
  }
  if (parsed.data.staffId !== undefined && parsed.data.staffId.trim()) {
    const nextCode = parsed.data.staffId.trim().toUpperCase();
    const conflict = db.profiles.some(
      (p) => p.id !== profile.id && (p.staffId || '').trim().toUpperCase() === nextCode
    );
    if (conflict) {
      res.status(409).json({ error: `Staff Code ${nextCode} is already assigned to another staff member.` });
      return;
    }
    profile.staffId = nextCode;
  }
  if (parsed.data.fullName) profile.fullName = parsed.data.fullName;
  if (parsed.data.phone !== undefined) profile.phone = parsed.data.phone;
  if (parsed.data.department) profile.department = parsed.data.department;
  if (parsed.data.jobPosition !== undefined) profile.jobPosition = parsed.data.jobPosition;
  if (parsed.data.dateJoined !== undefined) profile.dateJoined = parsed.data.dateJoined;
  let revokeExistingSessions = false;
  if (parsed.data.role && parsed.data.role !== profile.role) {
    profile.role = parsed.data.role;
    revokeExistingSessions = true;
  }
  if (parsed.data.employmentStatus) {
    profile.employmentStatus = parsed.data.employmentStatus;
    const nextStatus = employmentStatusToAccountStatus[parsed.data.employmentStatus] || profile.status;
    if (nextStatus !== profile.status) revokeExistingSessions = true;
    profile.status = nextStatus;
  } else if (parsed.data.status) {
    if (parsed.data.status !== profile.status) revokeExistingSessions = true;
    profile.status = parsed.data.status;
    profile.employmentStatus = accountStatusToEmploymentStatus[parsed.data.status] || 'Active';
  }
  if (parsed.data.resetTempPassword) {
    const { hash, salt } = hashPassword(parsed.data.resetTempPassword);
    profile.passwordHash = hash;
    profile.passwordSalt = salt;
    profile.mustChangePassword = true;
    revokeExistingSessions = true;
  }
  if (revokeExistingSessions) {
    profile.tokenVersion = (profile.tokenVersion ?? 1) + 1;
  }
  profile.updatedAt = new Date().toISOString();
  const actionLabel =
    parsed.data.status === 'dismissed' || parsed.data.employmentStatus === 'Dismissed'
      ? 'Staff Dismissed'
      : parsed.data.status === 'suspended' || parsed.data.employmentStatus === 'Suspended'
        ? 'Staff Suspended'
        : parsed.data.resetTempPassword
          ? 'Staff Credentials Reset'
          : 'Staff Updated';
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: actionLabel,
    targetType: 'profile',
    targetId: profile.id,
    details: `${profile.fullName} (${profile.staffId || '—'}) status=${profile.status}, employment=${profile.employmentStatus}, role=${profile.role}${parsed.data.resetTempPassword ? ' (temp password reset)' : ''}.`,
  });
  saveDb();
  const persistence = getPersistenceStatus();
  res.json({
    staff: toSafeUser(profile),
    persistence,
    warning:
      persistence.mode !== 'supabase'
        ? IS_VERCEL
          ? 'Staff changes were saved only to temporary serverless disk (/tmp). Connect Supabase so changes persist on Vercel.'
          : 'Staff changes were saved to local data/db.json only (not synced to live Vercel unless Supabase is connected).'
        : undefined,
  });
});

app.post('/api/admin/sales', requireCeo, (req, res) => {
  const schema = z.object({
    customerId: z.string().trim().min(2),
    customerName: z.string().trim().min(2),
    propertyId: z.string().trim().min(2),
    purchaseType: z.enum(['Outright', 'Instalment', 'Rental', 'Investment']),
    initialDeposit: z.number().min(0),
    amountPaid: z.number().min(0),
    paymentPlanId: z.string().trim().nullable().optional().default(null),
    paymentPlanName: z.string().trim().max(100).default('Outright'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sale.' });
    return;
  }
  const db = getDb();
  const prop = db.properties.find((p) => p.id === parsed.data.propertyId);
  if (!prop) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  const outstanding = Math.max(0, prop.price - parsed.data.amountPaid);
  const sale = {
    id: genId('sal'),
    saleRef: genRef('SAL'),
    customerId: parsed.data.customerId,
    customerName: parsed.data.customerName,
    propertyId: prop.id,
    propertyTitle: prop.title,
    propertyRef: prop.referenceCode,
    phase: prop.phase,
    purchaseType: parsed.data.purchaseType,
    propertyPrice: prop.price,
    initialDeposit: parsed.data.initialDeposit,
    amountPaid: parsed.data.amountPaid,
    outstandingBalance: outstanding,
    paymentPlanId: parsed.data.paymentPlanId,
    paymentPlanName: parsed.data.paymentPlanName,
    recordedById: req.authUser!.id,
    status: outstanding === 0 ? ('Completed' as const) : ('Active' as const),
    createdAt: new Date().toISOString(),
  };
  db.sales.unshift(sale);
  recordSheetsPendingIfEnabled('approvedSales', sale.id);
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Sale Record Created',
    targetType: 'sale',
    targetId: sale.id,
    details: `${sale.saleRef}: ${sale.propertyTitle} for ${sale.customerName}.`,
  });
  saveDb();
  res.status(201).json({ sale });
});

app.patch('/api/admin/payments/:id/verify', requireCeo, (req, res) => {
  const schema = z.object({
    verificationStatus: z.enum(['verified', 'rejected', 'unverified']),
    status: z.enum(['Pending', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  const db = getDb();
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found.' });
    return;
  }
  payment.verificationStatus = parsed.data.verificationStatus;
  if (parsed.data.status) payment.status = parsed.data.status;
  payment.verifiedById = req.authUser!.id;
  payment.verifiedAt = new Date().toISOString();
  if (payment.verificationStatus === 'verified') {
    recordSheetsPendingIfEnabled('approvedPayments', payment.id);
  }
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Payment Verification Updated',
    targetType: 'payment',
    targetId: payment.id,
    details: `${payment.paymentRef} marked ${payment.verificationStatus}.`,
  });
  saveDb();
  res.json({ payment });
});

app.put('/api/admin/payment-plans', requireCeo, (req, res) => {
  const schema = z.array(
    z.object({
      id: z.string().trim().min(1),
      name: z.string().trim().min(2).max(100),
      appliesTo: z.string().trim().max(120),
      minInitialDepositPercent: z.number().min(0).max(100),
      durationMonths: z.number().int().min(0).max(120),
      frequency: z.enum(['Monthly', 'Quarterly', 'One-Time']),
      approved: z.boolean(),
      isDemoPlan: z.boolean(),
      notes: z.string().trim().max(400),
    })
  );
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment plan list.' });
    return;
  }
  const db = getDb();
  db.paymentPlans = parsed.data;
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'Payment Plans Updated',
    targetType: 'settings',
    targetId: 'paymentPlans',
    details: `${parsed.data.length} payment plan configurations saved.`,
  });
  saveDb();
  res.json({ paymentPlans: db.paymentPlans });
});

const investmentSchema = z.object({
  title: z.string().trim().min(3).max(140),
  phase: z.enum(['Phase 1', 'Phase 2', 'Phase 3']),
  propertyId: z.string().trim().nullable().optional().default(null),
  model: z.enum(['compound_annual', 'fixed_return']),
  minAmount: z.number().min(0),
  defaultDurationMonths: z.number().int().min(3).max(120),
  illustrativeRatePercent: z.number().min(0).max(100),
  summary: z.string().trim().max(400),
  terms: z.string().trim().max(600),
  approved: z.boolean(),
  isIllustrativeDemo: z.boolean(),
});

app.post('/api/admin/investments', requireCeo, (req, res) => {
  const parsed = investmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid investment configuration.' });
    return;
  }
  const db = getDb();
  const inv = {
    id: genId('inv'),
    ...parsed.data,
    createdAt: new Date().toISOString(),
  };
  db.investments.unshift(inv);
  saveDb();
  res.status(201).json({ investment: inv });
});

app.patch('/api/admin/investments/:id', requireCeo, (req, res) => {
  const db = getDb();
  const inv = db.investments.find((i) => i.id === req.params.id);
  if (!inv) {
    res.status(404).json({ error: 'Investment model not found.' });
    return;
  }
  const parsed = investmentSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update.' });
    return;
  }
  Object.assign(inv, parsed.data);
  saveDb();
  res.json({ investment: inv });
});

app.delete('/api/admin/investments/:id', requireCeo, (req, res) => {
  const db = getDb();
  db.investments = db.investments.filter((i) => i.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

app.patch('/api/admin/consultations/:id', requireCeo, (req, res) => {
  const db = getDb();
  const con = db.consultations.find((c) => c.id === req.params.id);
  if (!con) {
    res.status(404).json({ error: 'Consultation not found.' });
    return;
  }
  const status = z.enum(['Pending Review', 'Scheduled', 'Completed', 'Cancelled']).safeParse(req.body.status);
  if (!status.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  con.status = status.data;
  saveDb();
  res.json({ consultation: con });
});

app.put('/api/admin/settings', requireCeo, (req, res) => {
  const schema = z.object({
    businessName: z.string().trim().min(2).max(120),
    location: z.string().trim().min(2).max(160),
    officeAddress: z.string().trim().max(260),
    contactPhone: z.string().trim().max(40),
    whatsappNumber: z.string().trim().max(30),
    contactEmail: z.string().trim().email(),
    consultationMode: z.enum(['Free', 'Paid']),
    consultationFee: z.number().min(0),
    rentalDurations: z.array(z.string().trim().min(1).max(40)).min(1),
    budgetRanges: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(60),
          min: z.number().min(0),
          max: z.number().min(0),
        })
      )
      .min(1),
    noticeBanner: z.string().trim().max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
    return;
  }
  const db = getDb();
  db.settings = parsed.data;
  logAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    actorRole: 'ceo',
    action: 'System Settings Updated',
    targetType: 'settings',
    targetId: 'estate',
    details: `Consultation mode=${parsed.data.consultationMode}.`,
  });
  saveDb();
  res.json({ settings: db.settings });
});

app.put('/api/admin/sheets/config', requireCeo, (req, res) => {
  const schema = z.object({
    enabled: z.boolean(),
    spreadsheetId: z.string().trim().max(120),
    worksheetName: z.string().trim().min(1).max(80),
    syncEntities: z.object({
      customerEnquiries: z.boolean(),
      propertyEnquiries: z.boolean(),
      staffLeads: z.boolean(),
      investmentEnquiries: z.boolean(),
      consultations: z.boolean(),
      inspections: z.boolean(),
      approvedSales: z.boolean(),
      approvedPayments: z.boolean(),
    }),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Google Sheets configuration.' });
    return;
  }
  const db = getDb();
  db.sheetsConfig = {
    ...db.sheetsConfig,
    ...parsed.data,
    includeInternalNotes: false, // Never expose internal notes
  };
  saveDb();
  res.json({
    sheetsConfig: db.sheetsConfig,
    envConfigured: Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()),
  });
});

app.post('/api/admin/sheets/sync', requireCeo, (_req, res) => {
  const db = getDb();
  const hasCreds = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());
  const now = new Date().toISOString();

  if (!hasCreds || !db.sheetsConfig.spreadsheetId.trim()) {
    db.sheetsSyncLogs.unshift({
      id: genId('sync'),
      entityType: 'manual_batch',
      recordId: 'batch',
      idempotencyKey: `batch:${now}`,
      status: 'failed',
      errorMessage: !hasCreds
        ? 'Setup required: Add GOOGLE_SERVICE_ACCOUNT_JSON in server environment secrets before syncing.'
        : 'Enter a target Google Spreadsheet ID first.',
      createdAt: now,
    });
    saveDb();
    res.status(400).json({
      error: !hasCreds
        ? 'Google Sheets server credentials are not configured yet. No records were synced.'
        : 'Please enter a valid Spreadsheet ID before syncing.',
      sheetsSyncLogs: db.sheetsSyncLogs,
    });
    return;
  }

  // Credentials exist in env — honest stub noting OAuth/service-account JWT exchange needs googleapis runtime
  res.status(501).json({
    error: 'Google Sheets API transport requires completing the service-account OAuth token exchange in production. Use CSV export in the meantime.',
  });
});

app.post('/api/admin/sheets/logs/:id/retry', requireCeo, (req, res) => {
  const db = getDb();
  const log = db.sheetsSyncLogs.find((l) => l.id === req.params.id);
  if (!log) {
    res.status(404).json({ error: 'Sync log entry not found.' });
    return;
  }
  const hasCreds = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());
  if (!hasCreds) {
    log.status = 'failed';
    log.errorMessage = 'Retry blocked: GOOGLE_SERVICE_ACCOUNT_JSON is not configured on the server.';
    saveDb();
    res.status(400).json({ error: log.errorMessage, log });
    return;
  }
  res.status(501).json({ error: 'Live Google Sheets retry requires configured API transport.' });
});

app.get('/api/admin/supabase/status', requireCeo, async (_req, res) => {
  try {
    const status = await checkSupabaseHealth();
    res.json({
      ...status,
      persistence: getPersistenceStatus(),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to check Supabase status.',
    });
  }
});

app.post('/api/admin/supabase/setup-buckets', requireCeo, async (req, res) => {
  try {
    const result = await ensureSupabaseBuckets();
    if (result.created.length > 0) {
      logAudit({
        actorId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: 'ceo',
        action: 'Supabase Storage Setup',
        targetType: 'supabase_storage',
        targetId: 'buckets',
        details: `Created bucket(s): ${result.created.join(', ')}`,
      });
      saveDb();
    }
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to create Supabase Storage buckets.',
    });
  }
});

app.get('/api/admin/export/:entity', requireCeo, (req, res) => {
  const db = getDb();
  const entity = req.params.entity;
  let headers: string[] = [];
  let rows: unknown[][] = [];

  if (entity === 'leads') {
    headers = ['Enquiry Ref', 'Customer Name', 'Phone', 'Email', 'Type', 'Category', 'Phase', 'Source', 'Stage', 'Payment Preference', 'Created At'];
    rows = db.leads.map((l) => [l.enquiryRef, l.customerName, l.customerPhone, l.customerEmail, l.enquiryType, l.propertyCategory, l.phase, l.source, l.stage, l.paymentPreference || '', l.createdAt]);
  } else if (entity === 'customers') {
    headers = ['Customer Code', 'Full Name', 'Phone', 'Email', 'Type', 'Source', 'Created At'];
    rows = db.customers.map((c) => [c.customerCode, c.fullName, c.phone, c.email, c.customerType, c.leadSource, c.createdAt]);
  } else if (entity === 'payments') {
    headers = ['Payment Ref', 'Customer', 'Property', 'Phase', 'Price', 'Amount Paid', 'Balance', 'Status', 'Verification', 'Date'];
    rows = db.payments.map((p) => [p.paymentRef, p.customerName, p.propertyTitle, p.phase, p.propertyPrice, p.amountPaid, p.outstandingBalance, p.status, p.verificationStatus, p.paymentDate]);
  } else if (entity === 'properties') {
    headers = ['Reference', 'Title', 'Category', 'Type', 'Listing', 'Phase', 'Price', 'Plot Sqm', 'Status', 'Demo Record'];
    rows = db.properties.map((p) => [p.referenceCode, p.title, p.category, p.propertyType, p.listingType, p.phase, p.price, p.plotSizeSqm, p.availability, p.isDemoRecord ? 'Yes' : 'No']);
  } else {
    res.status(400).json({ error: 'Unknown export entity.' });
    return;
  }

  const csv = [
    headers.map(neutralizeCsvCell).join(','),
    ...rows.map((r) => r.map(neutralizeCsvCell).join(',')),
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pinnacle-${entity}.csv"`);
  res.send(csv);
});

// Return JSON 404 for unknown API endpoints instead of SPA HTML
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

// ======================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC FALLBACK
// ======================================================

async function startServer() {
  // Hydrate durable state from Supabase (when migrated) or local backup JSON
  await ensureDbReady({ forceRefresh: true });
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd && !IS_VERCEL) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Pinnacle Garden Estate server listening on port ${port}`);
  });
}

if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
