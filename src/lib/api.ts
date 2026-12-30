let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  retryAfterSec?: number;
  remainingAttempts?: number;
  locked?: boolean;

  constructor(
    message: string,
    status: number,
    meta?: { retryAfterSec?: number; remainingAttempts?: number; locked?: boolean }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSec = meta?.retryAfterSec;
    this.remainingAttempts = meta?.remainingAttempts;
    this.locked = meta?.locked;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers,
  });

  if (res.headers.get('content-type')?.includes('text/csv')) {
    if (!res.ok) {
      throw new ApiError('Failed to export file.', res.status);
    }
    return (await res.text()) as unknown as T;
  }

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    retryAfterSec?: number;
    remainingAttempts?: number;
    locked?: boolean;
  };
  if (!res.ok) {
    const headerRetry = Number(res.headers.get('Retry-After'));
    const retryAfterSec =
      typeof data.retryAfterSec === 'number' && Number.isFinite(data.retryAfterSec)
        ? data.retryAfterSec
        : Number.isFinite(headerRetry) && headerRetry > 0
          ? headerRetry
          : undefined;
    const message = data?.error || `Request failed (${res.status}).`;
    throw new ApiError(message, res.status, {
      retryAfterSec,
      remainingAttempts: data?.remainingAttempts,
      locked: data?.locked,
    });
  }
  return data as T;
}

export async function downloadAuthenticatedCsv(entity: 'leads' | 'customers' | 'payments' | 'properties') {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemoryToken) headers.Authorization = `Bearer ${inMemoryToken}`;
  const res = await fetch(`/api/admin/export/${entity}`, { credentials: 'same-origin', headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Export failed.' }));
    throw new Error(err.error || 'Export failed.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pinnacle-${entity}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadAuthenticatedFile(urlPath: string, fallbackFilename: string) {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemoryToken) headers.Authorization = `Bearer ${inMemoryToken}`;
  const res = await fetch(urlPath, { credentials: 'same-origin', headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'File download failed.' }));
    throw new Error((err as { error?: string }).error || 'File download failed.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

