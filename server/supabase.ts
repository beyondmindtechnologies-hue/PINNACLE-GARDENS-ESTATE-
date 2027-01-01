import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_PROPERTY_BUCKET = 'property-images';
export const SUPABASE_PROPERTY_VIDEOS_BUCKET = 'property-videos';
export const SUPABASE_REPORTS_BUCKET = 'report-attachments';
export const SUPABASE_STATE_TABLE = 'app_state_records';
export const SUPABASE_REVOKED_TOKENS_TABLE = 'revoked_tokens';
export const SUPABASE_RATE_LIMITS_TABLE = 'auth_rate_limits';
export const SUPABASE_STAFF_INVITATIONS_TABLE = 'staff_invitations';

export interface SupabaseEnvStatus {
  hasUrl: boolean;
  hasAnonKey: boolean;
  hasServiceRoleKey: boolean;
  serverReady: boolean;
  emailOtpReady: boolean;
  missingVars: string[];
}

export interface SupabaseHealthResult {
  env: SupabaseEnvStatus;
  connected: boolean;
  mode: 'supabase' | 'local_json' | 'supabase_unavailable';
  schemaReady: boolean;
  appStateTableReady: boolean;
  revokedTokensTableReady: boolean;
  staffInvitationsTableReady: boolean;
  buckets: {
    propertyImages: boolean;
    propertyVideos: boolean;
    reportAttachments: boolean;
  };
  authHardening: {
    sessionSecretConfigured: boolean;
    envCeoConfigured: boolean;
    rateLimitingEnabled: boolean;
    tokenRevocationEnabled: boolean;
    emailOtpReady: boolean;
  };
  message: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    val.length >= 2 &&
    ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function getSupabaseUrl(): string {
  return cleanEnvValue(process.env.SUPABASE_URL) || cleanEnvValue(process.env.VITE_SUPABASE_URL);
}

function getSupabaseAnonKey(): string {
  return cleanEnvValue(process.env.SUPABASE_ANON_KEY) || cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY);
}

function getSupabaseServiceRoleKey(): string {
  return cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function diagnoseSupabaseUrl(url: string): string | null {
  if (!url) return 'VITE_SUPABASE_URL is empty.';
  if (/\s/.test(url)) {
    return 'VITE_SUPABASE_URL contains spaces or line breaks. Paste only the single URL (e.g. https://<project-ref>.supabase.co).';
  }
  if (/^(VITE_SUPABASE_URL|SUPABASE_URL)\s*=/i.test(url)) {
    return 'VITE_SUPABASE_URL includes the variable name prefix ("VITE_SUPABASE_URL="). Paste only the URL value starting with https://.';
  }
  if (/^(postgres|postgresql):\/\//i.test(url)) {
    return 'VITE_SUPABASE_URL is set to a Postgres connection string (postgresql://...). Use the Project URL from Supabase Settings → API (https://<project-ref>.supabase.co) instead.';
  }
  if (/^(eyJ|sb_secret_|sb_publishable_)/.test(url)) {
    return 'VITE_SUPABASE_URL appears to contain an API key instead of your Project URL. Use https://<project-ref>.supabase.co from Supabase Settings → Data API.';
  }
  if (!/^https?:\/\//i.test(url)) {
    return 'VITE_SUPABASE_URL is missing "https://". Set it to your full Project URL (e.g. https://<project-ref>.supabase.co).';
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return `VITE_SUPABASE_URL must use https:// (found "${parsed.protocol}").`;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return 'VITE_SUPABASE_URL does not have a valid domain name. Expected https://<project-ref>.supabase.co.';
    }
    return null;
  } catch {
    return 'VITE_SUPABASE_URL could not be parsed as a valid URL. Expected https://<project-ref>.supabase.co with no extra text.';
  }
}

export function getSupabaseEnvStatus(): SupabaseEnvStatus {
  const hasUrl = Boolean(getSupabaseUrl());
  const hasAnonKey = Boolean(getSupabaseAnonKey());
  const hasServiceRoleKey = Boolean(getSupabaseServiceRoleKey());
  const missingVars: string[] = [];
  if (!hasUrl) missingVars.push('SUPABASE_URL / VITE_SUPABASE_URL');
  if (!hasAnonKey) missingVars.push('SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY');
  if (!hasServiceRoleKey) missingVars.push('SUPABASE_SERVICE_ROLE_KEY');

  return {
    hasUrl,
    hasAnonKey,
    hasServiceRoleKey,
    serverReady: hasUrl && hasServiceRoleKey,
    emailOtpReady: hasUrl && hasAnonKey && hasServiceRoleKey,
    missingVars,
  };
}

export function isSupabaseEmailOtpConfigured(): boolean {
  return getSupabaseEnvStatus().emailOtpReady;
}

export function createSupabaseAnonClient(): SupabaseClient | null {
  const rawUrl = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!rawUrl || !anonKey) return null;
  if (diagnoseSupabaseUrl(rawUrl)) return null;
  const normalizedUrl = new URL(rawUrl).origin;
  return createClient(normalizedUrl, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function resolveSupabaseAdmin(): { client: SupabaseClient | null; reason: string | null } {
  const rawUrl = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!rawUrl || !serviceKey) {
    return { client: null, reason: 'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.' };
  }

  const urlProblem = diagnoseSupabaseUrl(rawUrl);
  if (urlProblem) {
    return { client: null, reason: urlProblem };
  }

  // Strip trailing path/slash so origin-based REST/Storage calls always target the project root
  const normalizedUrl = new URL(rawUrl).origin;
  const sig = `${normalizedUrl.length}:${serviceKey.length}:${normalizedUrl}`;
  if (cachedClient && cachedSignature === sig) {
    return { client: cachedClient, reason: null };
  }

  try {
    cachedClient = createClient(normalizedUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedSignature = sig;
    return { client: cachedClient, reason: null };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unexpected client initialization error.';
    return {
      client: null,
      reason: `Could not initialize Supabase client: ${detail}`,
    };
  }
}

export function getSupabaseAdmin(): SupabaseClient | null {
  return resolveSupabaseAdmin().client;
}

function getAuthHardeningFlags() {
  return {
    sessionSecretConfigured: Boolean(process.env.SESSION_SECRET?.trim()),
    envCeoConfigured: Boolean(process.env.CEO_ADMIN_PASSCODE?.trim()),
    rateLimitingEnabled: true,
    tokenRevocationEnabled: true,
    emailOtpReady: isSupabaseEmailOtpConfigured(),
  };
}

export async function checkSupabaseHealth(): Promise<SupabaseHealthResult> {
  const env = getSupabaseEnvStatus();
  const authHardening = getAuthHardeningFlags();
  const requireSupabase = Boolean(process.env.VERCEL) || process.env.REQUIRE_SUPABASE === 'true';
  if (!env.serverReady) {
    return {
      env,
      connected: false,
      mode: requireSupabase ? 'supabase_unavailable' : 'local_json',
      schemaReady: false,
      appStateTableReady: false,
      revokedTokensTableReady: false,
      staffInvitationsTableReady: false,
      buckets: { propertyImages: false, propertyVideos: false, reportAttachments: false },
      authHardening,
      message: `Missing server environment variable(s): ${env.missingVars.join(', ')}.${
        requireSupabase
          ? ' Production requires Supabase — writes are blocked until configured.'
          : ' Currently running on local Express store.'
      }`,
    };
  }

  const { client, reason } = resolveSupabaseAdmin();
  if (!client) {
    return {
      env,
      connected: false,
      mode: requireSupabase ? 'supabase_unavailable' : 'local_json',
      schemaReady: false,
      appStateTableReady: false,
      revokedTokensTableReady: false,
      staffInvitationsTableReady: false,
      buckets: { propertyImages: false, propertyVideos: false, reportAttachments: false },
      authHardening,
      message: reason || 'Unable to initialize Supabase client. Verify SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
    };
  }

  try {
    const [profilesCheck, propertiesCheck, stateTableCheck, revokedCheck, inviteCheck, bucketsRes] =
      await Promise.all([
        client.from('profiles').select('id', { head: true, count: 'exact' }),
        client.from('properties').select('id', { head: true, count: 'exact' }),
        client.from(SUPABASE_STATE_TABLE).select('record_id', { head: true, count: 'exact' }),
        client.from(SUPABASE_REVOKED_TOKENS_TABLE).select('jti', { head: true, count: 'exact' }),
        client.from(SUPABASE_STAFF_INVITATIONS_TABLE).select('id', { head: true, count: 'exact' }),
        client.storage.listBuckets(),
      ]);

    const schemaErrors = [profilesCheck.error?.message, propertiesCheck.error?.message].filter(Boolean);
    const schemaReady = schemaErrors.length === 0;
    const appStateTableReady = !stateTableCheck.error;
    const revokedTokensTableReady = !revokedCheck.error;
    const staffInvitationsTableReady = !inviteCheck.error;

    const bucketNames = new Set((bucketsRes.data || []).map((b) => b.name));
    const propertyImages = bucketNames.has(SUPABASE_PROPERTY_BUCKET);
    const propertyVideos = bucketNames.has(SUPABASE_PROPERTY_VIDEOS_BUCKET);
    const reportAttachments = bucketNames.has(SUPABASE_REPORTS_BUCKET);

    if (!schemaReady) {
      return {
        env,
        connected: true,
        mode: requireSupabase ? 'supabase_unavailable' : 'local_json',
        schemaReady: false,
        appStateTableReady,
        revokedTokensTableReady,
        staffInvitationsTableReady,
        buckets: { propertyImages, propertyVideos, reportAttachments },
        authHardening,
        message: `Connected to Supabase, but tables are missing or inaccessible: ${schemaErrors.join(' | ')}. Run /supabase/schema.sql in your Supabase SQL Editor.`,
      };
    }

    const missingBuckets: string[] = [];
    if (!propertyImages) missingBuckets.push(SUPABASE_PROPERTY_BUCKET);
    if (!propertyVideos) missingBuckets.push(SUPABASE_PROPERTY_VIDEOS_BUCKET);
    if (!reportAttachments) missingBuckets.push(SUPABASE_REPORTS_BUCKET);

    const pendingItems: string[] = [];
    if (!appStateTableReady) pendingItems.push(`table ${SUPABASE_STATE_TABLE} (migration 001)`);
    if (!revokedTokensTableReady) pendingItems.push(`table ${SUPABASE_REVOKED_TOKENS_TABLE} (migration 001)`);
    if (!staffInvitationsTableReady) pendingItems.push(`table ${SUPABASE_STAFF_INVITATIONS_TABLE} (migration 003)`);
    if (missingBuckets.length > 0) pendingItems.push(`bucket(s) ${missingBuckets.join(', ')}`);

    return {
      env,
      connected: true,
      mode: appStateTableReady ? 'supabase' : requireSupabase ? 'supabase_unavailable' : 'local_json',
      schemaReady: true,
      appStateTableReady,
      revokedTokensTableReady,
      staffInvitationsTableReady,
      buckets: { propertyImages, propertyVideos, reportAttachments },
      authHardening,
      message:
        pendingItems.length > 0
          ? `Supabase database connected. Still needed for full durable persistence: ${pendingItems.join('; ')}.`
          : 'Supabase database, durable persistence tables, staff invitations, and all Storage buckets are connected and ready.',
    };
  } catch (err) {
    return {
      env,
      connected: false,
      mode: requireSupabase ? 'supabase_unavailable' : 'local_json',
      schemaReady: false,
      appStateTableReady: false,
      revokedTokensTableReady: false,
      staffInvitationsTableReady: false,
      buckets: { propertyImages: false, propertyVideos: false, reportAttachments: false },
      authHardening,
      message: err instanceof Error ? `Supabase connection check failed: ${err.message}` : 'Unable to reach Supabase right now.',
    };
  }
}

export async function uploadPropertyImageToSupabase(
  storedFilename: string,
  buffer: Buffer,
  mimeType: string
): Promise<
  { ok: true; publicUrl: string; bucket: string; path: string } | { ok: false; error: string }
> {
  const client = getSupabaseAdmin();
  if (!client) {
    return {
      ok: false,
      error:
        'Supabase Storage is not configured. Set SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY on the server.',
    };
  }
  const listRes = await client.storage.listBuckets();
  if (listRes.error) {
    return {
      ok: false,
      error: `Unable to check Supabase Storage buckets: ${listRes.error.message}`,
    };
  }
  const hasBucket = (listRes.data || []).some((b) => b.name === SUPABASE_PROPERTY_BUCKET);
  if (!hasBucket) {
    return {
      ok: false,
      error: `Storage bucket "${SUPABASE_PROPERTY_BUCKET}" does not exist yet. Create a public bucket named "${SUPABASE_PROPERTY_BUCKET}" in Supabase Dashboard → Storage.`,
    };
  }
  const { error } = await client.storage
    .from(SUPABASE_PROPERTY_BUCKET)
    .upload(storedFilename, buffer, {
      contentType: mimeType,
      upsert: false,
    });
  if (error) {
    return { ok: false, error: error.message };
  }
  const { data } = client.storage
    .from(SUPABASE_PROPERTY_BUCKET)
    .getPublicUrl(storedFilename);
  return {
    ok: true,
    publicUrl: data.publicUrl,
    bucket: SUPABASE_PROPERTY_BUCKET,
    path: storedFilename,
  };
}

export async function findSupabasePropertyImageUrl(filename: string): Promise<string | null> {
  const client = getSupabaseAdmin();
  if (!client) return null;
  try {
    const { data, error } = await client.storage
      .from(SUPABASE_PROPERTY_BUCKET)
      .list('', { search: filename, limit: 10 });
    if (error || !data) return null;
    const exists = data.some((item) => item.name === filename);
    if (!exists) return null;
    return client.storage.from(SUPABASE_PROPERTY_BUCKET).getPublicUrl(filename).data.publicUrl;
  } catch {
    return null;
  }
}

// ======================================================
// Supabase Auth Helpers (Invite Links + Staff Accounts)
// ======================================================

function extractWaitSeconds(message: string): number | null {
  const match = /after\s+(\d+)\s*second/i.exec(message);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? Math.ceil(n) : null;
}

function isSupabaseRateLimitError(message: string, status?: number): boolean {
  if (status === 429) return true;
  return /rate limit|too many requests|over_email_send_rate_limit|only request this after/i.test(
    message
  );
}

function formatSupabaseInviteError(
  rawMessage: string,
  status?: number
): { error: string; rateLimited: boolean; retryAfterSec?: number; alreadyRegistered?: boolean } {
  if (isSupabaseRateLimitError(rawMessage, status)) {
    const waitSec = extractWaitSeconds(rawMessage);
    return {
      error: waitSec
        ? `Too many invitation requests. Please wait ${waitSec} seconds, then try again.`
        : 'Too many invitation requests. Please wait about one minute, then try again.',
      rateLimited: true,
      retryAfterSec: waitSec ?? 60,
    };
  }
  if (/already been registered|already registered|already exists/i.test(rawMessage)) {
    return {
      error: 'An account with this email already exists. Ask them to sign in on the Staff Login tab, or use another email.',
      rateLimited: false,
      alreadyRegistered: true,
    };
  }
  if (/invalid email|unable to validate email/i.test(rawMessage)) {
    return {
      error: 'Please enter a valid email address and try again.',
      rateLimited: false,
    };
  }
  if (/redirect|url/i.test(rawMessage)) {
    return {
      error: 'The invitation link address is not allowed yet. Please check your Supabase Redirect URLs in Settings.',
      rateLimited: false,
    };
  }
  if (/error sending|smtp|mail/i.test(rawMessage)) {
    return {
      error: 'Could not send the invitation email right now. Please wait about one minute and try again.',
      rateLimited: false,
    };
  }
  return {
    error: 'Could not send the invitation email right now. Please wait a moment and try again.',
    rateLimited: false,
  };
}

export async function sendSupabaseInviteLink(
  email: string,
  metadata: Record<string, unknown>,
  redirectTo?: string
): Promise<
  | { ok: true; supabaseUserId: string }
  | { ok: false; error: string; rateLimited?: boolean; retryAfterSec?: number; alreadyRegistered?: boolean }
> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return {
      ok: false,
      error: 'Email invitations are not set up yet. Open Settings & Storage to finish setup, then try again.',
    };
  }
  const options: {
    data: Record<string, unknown>;
    redirectTo?: string;
  } = {
    data: metadata,
  };
  if (redirectTo) {
    options.redirectTo = redirectTo;
  }
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email.toLowerCase(), options);
  if (error || !data?.user?.id) {
    const formatted = formatSupabaseInviteError(
      error?.message || '',
      (error as { status?: number } | null)?.status
    );
    return { ok: false, ...formatted };
  }
  return { ok: true, supabaseUserId: data.user.id };
}

export async function getSupabaseUserByAccessToken(
  accessToken: string
): Promise<{ ok: true; user: { id: string; email: string } } | { ok: false; error: string }> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return {
      ok: false,
      error: 'Email invitations are not set up yet. Please contact the CEO for help.',
    };
  }
  const trimmed = accessToken.trim();
  if (!trimmed || trimmed.length < 20) {
    return {
      ok: false,
      error: 'This link has expired. Please ask the CEO to send a new invitation.',
    };
  }
  const { data, error } = await admin.auth.getUser(trimmed);
  if (error || !data?.user?.id || !data.user.email) {
    return {
      ok: false,
      error: 'This link has expired. Please ask the CEO to send a new invitation.',
    };
  }
  return {
    ok: true,
    user: {
      id: data.user.id,
      email: data.user.email.toLowerCase(),
    },
  };
}

export async function setSupabaseInvitedUserPassword(params: {
  supabaseUserId: string;
  password: string;
  metadata: Record<string, unknown>;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return {
      ok: false,
      error: 'Account setup is not available right now. Please contact the CEO for help.',
    };
  }
  const { error } = await admin.auth.admin.updateUserById(params.supabaseUserId, {
    password: params.password,
    email_confirm: true,
    user_metadata: params.metadata,
  });
  if (error) {
    if (/password/i.test(error.message)) {
      return {
        ok: false,
        error: 'Please choose a stronger password (at least 8 characters) and try again.',
      };
    }
    return {
      ok: false,
      error: 'We could not save your new password right now. Please try again or ask the CEO for help.',
    };
  }
  return { ok: true };
}

export async function deleteUnactivatedSupabaseUser(
  supabaseUserId: string | null | undefined,
  email: string
): Promise<{ deleted: boolean }> {
  const admin = getSupabaseAdmin();
  if (!admin) return { deleted: false };
  const targetEmail = email.toLowerCase();

  try {
    let targetId = supabaseUserId || null;
    if (targetId) {
      const { data, error } = await admin.auth.admin.getUserById(targetId);
      if (error || !data?.user) {
        targetId = null;
      } else {
        const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
        const matchesEmail = (data.user.email || '').toLowerCase() === targetEmail;
        if (!matchesEmail || meta.invited_by_pinnacle !== true) {
          return { deleted: false };
        }
      }
    }

    if (!targetId) {
      const { data: listData } = await admin.auth.admin.listUsers({ perPage: 200 });
      const found = listData?.users?.find((u) => {
        const meta = (u.user_metadata || {}) as Record<string, unknown>;
        return (u.email || '').toLowerCase() === targetEmail && meta.invited_by_pinnacle === true;
      });
      if (!found) return { deleted: false };
      targetId = found.id;
    }

    const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
    if (delErr) return { deleted: false };
    return { deleted: true };
  } catch {
    return { deleted: false };
  }
}

export async function verifySupabasePassword(
  email: string,
  password: string
): Promise<{ ok: true; supabaseUserId: string } | { ok: false; error: string }> {
  const anon = createSupabaseAnonClient();
  if (!anon) {
    return { ok: false, error: 'Sign-in service is unavailable right now.' };
  }
  const { data, error } = await anon.auth.signInWithPassword({
    email: email.toLowerCase(),
    password,
  });
  if (error || !data.user) {
    return { ok: false, error: 'Invalid email, Staff Code, or password.' };
  }
  return { ok: true, supabaseUserId: data.user.id };
}

export async function upsertSupabaseAuthUser(params: {
  email: string;
  password: string;
  metadata: Record<string, unknown>;
}): Promise<{ ok: true; supabaseUserId: string } | { ok: false; error: string }> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return { ok: false, error: 'The database is not set up yet. Open Settings & Storage to finish setup.' };
  }
  const { data, error } = await admin.auth.admin.createUser({
    email: params.email.toLowerCase(),
    password: params.password,
    email_confirm: true,
    user_metadata: params.metadata,
  });
  if (error) {
    if (/already registered|already exists/i.test(error.message)) {
      return { ok: false, error: 'An account with this email already exists. Use another email or check the staff list.' };
    }
    if (/password/i.test(error.message)) {
      return { ok: false, error: 'Please choose a stronger password (at least 8 characters) and try again.' };
    }
    return { ok: false, error: 'Could not create this staff account right now. Please check the details and try again.' };
  }
  return { ok: true, supabaseUserId: data.user.id };
}

export async function updateSupabaseAuthUserPassword(
  supabaseUserId: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: 'Supabase Admin is not configured.' };
  const { error } = await admin.auth.admin.updateUserById(supabaseUserId, {
    password: newPassword,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function createPropertyVideoSignedUpload(
  storedFilename: string
): Promise<
  | { ok: true; signedUrl: string; token: string; path: string; publicUrl: string }
  | { ok: false; error: string }
> {
  const client = getSupabaseAdmin();
  if (!client) {
    return {
      ok: false,
      error:
        'Supabase Storage is not configured. Direct video uploads require persistent Supabase Storage (property-videos bucket). You can paste a YouTube, Vimeo, or direct HTTPS video URL instead.',
    };
  }

  // Verify the property-videos bucket exists without auto-creating it
  const listRes = await client.storage.listBuckets();
  if (listRes.error) {
    return {
      ok: false,
      error: `Unable to check Supabase Storage buckets: ${listRes.error.message}`,
    };
  }
  const hasBucket = (listRes.data || []).some((b) => b.name === SUPABASE_PROPERTY_VIDEOS_BUCKET);
  if (!hasBucket) {
    return {
      ok: false,
      error: `Storage bucket "${SUPABASE_PROPERTY_VIDEOS_BUCKET}" does not exist yet. Create a public bucket named "${SUPABASE_PROPERTY_VIDEOS_BUCKET}" in Supabase Dashboard → Storage.`,
    };
  }

  const { data, error } = await client.storage
    .from(SUPABASE_PROPERTY_VIDEOS_BUCKET)
    .createSignedUploadUrl(storedFilename, { upsert: false });
  if (error || !data) {
    return { ok: false, error: error?.message || 'Unable to generate video upload URL.' };
  }

  const { data: publicData } = client.storage
    .from(SUPABASE_PROPERTY_VIDEOS_BUCKET)
    .getPublicUrl(data.path);

  return {
    ok: true,
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path,
    publicUrl: publicData.publicUrl,
  };
}

export async function deletePropertyImageFromSupabase(
  storagePath: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseAdmin();
  if (!client) return { ok: false, error: 'Supabase Storage is not configured.' };
  const { error } = await client.storage
    .from(SUPABASE_PROPERTY_BUCKET)
    .remove([storagePath]);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function listSupabaseBucketFiles(
  bucket: string
): Promise<{ ok: true; files: Set<string> } | { ok: false; error: string }> {
  const client = getSupabaseAdmin();
  if (!client) return { ok: false, error: 'Supabase Storage is not configured.' };
  const names = new Set<string>();
  const pageSize = 1000;
  let offset = 0;
  for (let page = 0; page < 10; page += 1) {
    const { data, error } = await client.storage
      .from(bucket)
      .list('', { limit: pageSize, offset });
    if (error) return { ok: false, error: error.message };
    if (!data || data.length === 0) break;
    for (const item of data) {
      if (item.name) names.add(item.name);
    }
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return { ok: true, files: names };
}

export async function deletePropertyVideoFromSupabase(
  storagePath: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseAdmin();
  if (!client) return { ok: false, error: 'Supabase Storage is not configured.' };
  const { error } = await client.storage
    .from(SUPABASE_PROPERTY_VIDEOS_BUCKET)
    .remove([storagePath]);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function uploadReportAttachmentToSupabase(
  storedFilename: string,
  buffer: Buffer,
  mimeType: string
): Promise<{ ok: true; bucket: string; path: string } | { ok: false; error: string }> {
  const client = getSupabaseAdmin();
  if (!client) {
    return {
      ok: false,
      error:
        'Supabase Storage is not configured. Set SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY on the server.',
    };
  }
  const listRes = await client.storage.listBuckets();
  if (listRes.error) {
    return {
      ok: false,
      error: `Unable to check Supabase Storage buckets: ${listRes.error.message}`,
    };
  }
  const hasBucket = (listRes.data || []).some((b) => b.name === SUPABASE_REPORTS_BUCKET);
  if (!hasBucket) {
    return {
      ok: false,
      error: `Storage bucket "${SUPABASE_REPORTS_BUCKET}" does not exist yet. Create a private bucket named "${SUPABASE_REPORTS_BUCKET}" in Supabase Dashboard → Storage.`,
    };
  }
  const { error } = await client.storage
    .from(SUPABASE_REPORTS_BUCKET)
    .upload(storedFilename, buffer, {
      contentType: mimeType,
      upsert: false,
    });
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, bucket: SUPABASE_REPORTS_BUCKET, path: storedFilename };
}

export async function downloadReportAttachmentFromSupabase(
  storedFilename: string
): Promise<Buffer | null> {
  const client = getSupabaseAdmin();
  if (!client) return null;
  const { data, error } = await client.storage
    .from(SUPABASE_REPORTS_BUCKET)
    .download(storedFilename);
  if (error || !data) return null;
  const arrBuf = await data.arrayBuffer();
  return Buffer.from(arrBuf);
}

export async function deleteReportAttachmentFromSupabase(storedFilename: string): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) return;
  try {
    await client.storage.from(SUPABASE_REPORTS_BUCKET).remove([storedFilename]);
  } catch {
    // Ignore storage cleanup failures
  }
}

export async function ensureSupabaseBuckets(): Promise<{
  ok: boolean;
  created: string[];
  existing: string[];
  errors: string[];
  health: SupabaseHealthResult;
}> {
  const { client, reason } = resolveSupabaseAdmin();
  if (!client) {
    return {
      ok: false,
      created: [],
      existing: [],
      errors: [reason || 'Supabase is not configured.'],
      health: await checkSupabaseHealth(),
    };
  }

  const desiredBuckets = [
    {
      name: SUPABASE_PROPERTY_BUCKET,
      public: true,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    {
      name: SUPABASE_PROPERTY_VIDEOS_BUCKET,
      public: true,
      fileSizeLimit: 50 * 1024 * 1024,
      allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    },
    {
      name: SUPABASE_REPORTS_BUCKET,
      public: false,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: [
        'application/pdf',
        'image/jpeg',
        'image/png',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ],
    },
  ];

  const created: string[] = [];
  const existing: string[] = [];
  const errors: string[] = [];

  const listRes = await client.storage.listBuckets();
  const bucketNames = new Set((listRes.data || []).map((b) => b.name));

  for (const spec of desiredBuckets) {
    if (bucketNames.has(spec.name)) {
      existing.push(spec.name);
      continue;
    }
    const { error } = await client.storage.createBucket(spec.name, {
      public: spec.public,
      fileSizeLimit: spec.fileSizeLimit,
      allowedMimeTypes: spec.allowedMimeTypes,
    });
    if (error) {
      if (/already exists/i.test(error.message)) {
        existing.push(spec.name);
      } else {
        errors.push(`${spec.name}: ${error.message}`);
      }
    } else {
      created.push(spec.name);
    }
  }

  const health = await checkSupabaseHealth();
  return {
    ok: errors.length === 0,
    created,
    existing,
    errors,
    health,
  };
}

