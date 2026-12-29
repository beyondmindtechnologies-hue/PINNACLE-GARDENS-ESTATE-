import crypto from 'crypto';
import type { Request } from 'express';
import type { ProfileRecord, SafeUser } from '../src/shared/types.ts';
import {
  getSupabaseAdmin,
  SUPABASE_RATE_LIMITS_TABLE,
  SUPABASE_REVOKED_TOKENS_TABLE,
} from './supabase.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function isSessionSecretConfigured(): boolean {
  return Boolean(process.env.SESSION_SECRET?.trim());
}

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_FALLBACK_SECRET;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function toSafeUser(profile: ProfileRecord): SafeUser {
  const {
    passwordHash: _ph,
    passwordSalt: _ps,
    tokenVersion: _tv,
    createdBy: _cb,
    updatedAt: _ua,
    ...safe
  } = profile;
  return safe;
}

export interface TokenPayload {
  jti: string;
  sub: string;
  role: 'ceo' | 'staff';
  email: string;
  ver: number;
  iat: number;
  exp: number;
  envOverride?: boolean;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export function signSessionToken(
  payload: Omit<TokenPayload, 'jti' | 'iat' | 'exp' | 'ver'> & { ver?: number }
): string {
  const full: TokenPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    sub: payload.sub,
    role: payload.role,
    email: payload.email,
    ver: payload.ver ?? 1,
    envOverride: payload.envOverride,
    iat: Date.now(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(body)
      .digest('base64url');
    if (!safeEqualString(sig, expectedSig)) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded || typeof decoded.sub !== 'string' || typeof decoded.exp !== 'number') return null;
    if (Date.now() > decoded.exp) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function getEnvCeoCredentials(): { email: string; passcode: string } | null {
  const passcode = process.env.CEO_ADMIN_PASSCODE?.trim();
  if (!passcode) return null;
  const email = (process.env.CEO_ADMIN_EMAIL?.trim() || 'ceo@pinnaclegardenestate.ng').toLowerCase();
  return { email, passcode };
}

// ======================================================
// Server-side token revocation (in-memory + Supabase)
// ======================================================

const memoryRevokedTokens = new Map<string, number>();

function pruneRevokedTokens() {
  const now = Date.now();
  for (const [jti, exp] of memoryRevokedTokens.entries()) {
    if (exp <= now) memoryRevokedTokens.delete(jti);
  }
}

export async function revokeSessionToken(
  jti: string | undefined,
  userId: string,
  expiresAtMs: number,
  reason = 'logout'
): Promise<void> {
  if (!jti) return;
  pruneRevokedTokens();
  memoryRevokedTokens.set(jti, expiresAtMs);

  const client = getSupabaseAdmin();
  if (!client) return;
  try {
    await client.from(SUPABASE_REVOKED_TOKENS_TABLE).upsert(
      {
        jti,
        user_id: userId,
        reason,
        revoked_at: new Date().toISOString(),
        expires_at: new Date(expiresAtMs).toISOString(),
      },
      { onConflict: 'jti' }
    );
    // Opportunistic cleanup of expired revocations
    await client
      .from(SUPABASE_REVOKED_TOKENS_TABLE)
      .delete()
      .lt('expires_at', new Date().toISOString());
  } catch {
    // Table may not exist yet before migration 001 is run; in-memory revocation still applies
  }
}

export async function isTokenRevoked(jti: string | undefined): Promise<boolean> {
  if (!jti) return false;
  pruneRevokedTokens();
  const memExp = memoryRevokedTokens.get(jti);
  if (memExp && memExp > Date.now()) return true;

  const client = getSupabaseAdmin();
  if (!client) return false;
  try {
    const { data, error } = await client
      .from(SUPABASE_REVOKED_TOKENS_TABLE)
      .select('jti, expires_at')
      .eq('jti', jti)
      .maybeSingle();
    if (error || !data) return false;
    const expMs = Date.parse(String(data.expires_at));
    if (Number.isFinite(expMs) && expMs > Date.now()) {
      memoryRevokedTokens.set(jti, expMs);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// ======================================================
// Authentication rate limiting (in-memory + Supabase)
// ======================================================

interface RateEntry {
  attempts: number;
  windowStartMs: number;
  blockedUntilMs: number | null;
}

const memoryRateLimits = new Map<string, RateEntry>();

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function hashRateKey(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

export function buildRateKey(bucket: string, part: string): string {
  return `${bucket}:${hashRateKey(part.trim().toLowerCase())}`;
}

export async function getRateLimitStatus(
  bucketKey: string
): Promise<{ allowed: boolean; retryAfterSec: number; attempts: number }> {
  const now = Date.now();
  const mem = memoryRateLimits.get(bucketKey);
  if (mem && mem.blockedUntilMs && mem.blockedUntilMs > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((mem.blockedUntilMs - now) / 1000),
      attempts: mem.attempts,
    };
  }

  const client = getSupabaseAdmin();
  if (client) {
    try {
      const { data, error } = await client
        .from(SUPABASE_RATE_LIMITS_TABLE)
        .select('attempts, window_started_at, blocked_until')
        .eq('bucket_key', bucketKey)
        .maybeSingle();
      if (!error && data?.blocked_until) {
        const blockedMs = Date.parse(String(data.blocked_until));
        if (Number.isFinite(blockedMs) && blockedMs > now) {
          memoryRateLimits.set(bucketKey, {
            attempts: Number(data.attempts || 0),
            windowStartMs: Date.parse(String(data.window_started_at)) || now,
            blockedUntilMs: blockedMs,
          });
          return {
            allowed: false,
            retryAfterSec: Math.ceil((blockedMs - now) / 1000),
            attempts: Number(data.attempts || 0),
          };
        }
      }
      if (!error && data) {
        return { allowed: true, retryAfterSec: 0, attempts: Number(data.attempts || 0) };
      }
    } catch {
      // Fall back to in-memory status if table isn't migrated yet
    }
  }

  return { allowed: true, retryAfterSec: 0, attempts: mem?.attempts || 0 };
}

export async function checkAndIncrementRateLimit(
  bucketKey: string,
  maxAttempts: number,
  windowMs: number,
  lockDurationMs: number = windowMs
): Promise<{ allowed: boolean; retryAfterSec: number; attempts: number }> {
  const now = Date.now();

  // In-memory tracking first
  const mem = memoryRateLimits.get(bucketKey);
  if (mem && mem.blockedUntilMs && mem.blockedUntilMs > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((mem.blockedUntilMs - now) / 1000),
      attempts: mem.attempts,
    };
  }

  const memBlockExpired = Boolean(mem?.blockedUntilMs && mem.blockedUntilMs <= now);
  let entry: RateEntry;
  if (!mem || now - mem.windowStartMs > windowMs || memBlockExpired) {
    entry = { attempts: 1, windowStartMs: now, blockedUntilMs: null };
  } else {
    entry = {
      attempts: mem.attempts + 1,
      windowStartMs: mem.windowStartMs,
      blockedUntilMs: null,
    };
  }

  if (entry.attempts > maxAttempts) {
    entry.blockedUntilMs = now + lockDurationMs;
  }
  memoryRateLimits.set(bucketKey, entry);

  // Best-effort cross-instance sync via Supabase when migration table exists
  const client = getSupabaseAdmin();
  if (client) {
    try {
      const { data, error } = await client
        .from(SUPABASE_RATE_LIMITS_TABLE)
        .select('attempts, window_started_at, blocked_until')
        .eq('bucket_key', bucketKey)
        .maybeSingle();

      if (!error) {
        const remoteBlockedMs = data?.blocked_until ? Date.parse(String(data.blocked_until)) : 0;
        if (remoteBlockedMs && Number.isFinite(remoteBlockedMs) && remoteBlockedMs > now) {
          memoryRateLimits.set(bucketKey, {
            attempts: Number(data?.attempts || maxAttempts + 1),
            windowStartMs: Date.parse(String(data?.window_started_at)) || now,
            blockedUntilMs: remoteBlockedMs,
          });
          return {
            allowed: false,
            retryAfterSec: Math.ceil((remoteBlockedMs - now) / 1000),
            attempts: Number(data?.attempts || maxAttempts + 1),
          };
        }
        const remoteBlockExpired = Boolean(remoteBlockedMs && remoteBlockedMs <= now);
        const remoteStart = data?.window_started_at ? Date.parse(String(data.window_started_at)) : 0;
        const remoteExpired = !remoteStart || now - remoteStart > windowMs || remoteBlockExpired;
        const nextAttempts = remoteExpired ? 1 : Number(data?.attempts || 0) + 1;
        const nextStart = remoteExpired ? now : remoteStart;
        const nextBlocked = nextAttempts > maxAttempts ? now + lockDurationMs : null;

        await client.from(SUPABASE_RATE_LIMITS_TABLE).upsert(
          {
            bucket_key: bucketKey,
            attempts: nextAttempts,
            window_started_at: new Date(nextStart).toISOString(),
            blocked_until: nextBlocked ? new Date(nextBlocked).toISOString() : null,
          },
          { onConflict: 'bucket_key' }
        );

        memoryRateLimits.set(bucketKey, {
          attempts: nextAttempts,
          windowStartMs: nextStart,
          blockedUntilMs: nextBlocked,
        });

        if (nextBlocked && nextBlocked > now) {
          return {
            allowed: false,
            retryAfterSec: Math.ceil((nextBlocked - now) / 1000),
            attempts: nextAttempts,
          };
        }
        return { allowed: true, retryAfterSec: 0, attempts: nextAttempts };
      }
    } catch {
      // Fallback to in-memory counter if table isn't created yet
    }
  }

  if (entry.blockedUntilMs && entry.blockedUntilMs > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.blockedUntilMs - now) / 1000),
      attempts: entry.attempts,
    };
  }
  return { allowed: true, retryAfterSec: 0, attempts: entry.attempts };
}

export async function clearRateLimit(bucketKey: string): Promise<void> {
  memoryRateLimits.delete(bucketKey);
  const client = getSupabaseAdmin();
  if (!client) return;
  try {
    await client.from(SUPABASE_RATE_LIMITS_TABLE).delete().eq('bucket_key', bucketKey);
  } catch {
    // Ignore if table not migrated yet
  }
}
