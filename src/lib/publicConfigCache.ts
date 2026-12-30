import { apiRequest } from './api.ts';
import type { PublicConfigResponse } from '../shared/types.ts';

const PUBLIC_CONFIG_TTL_MS = 60_000;

let cachedConfig: PublicConfigResponse | null = null;
let cachedAt = 0;
let inFlight: Promise<PublicConfigResponse> | null = null;

/**
 * Lightweight in-memory cache strictly for non-sensitive public estate config
 * (settings, payment plan templates, investment templates).
 * Never caches auth, properties availability, leads, enquiries, staff, or admin records.
 */
export function fetchPublicConfig(force = false): Promise<PublicConfigResponse> {
  const now = Date.now();
  if (!force && cachedConfig && now - cachedAt < PUBLIC_CONFIG_TTL_MS) {
    return Promise.resolve(cachedConfig);
  }
  if (!force && inFlight) {
    return inFlight;
  }

  inFlight = apiRequest<PublicConfigResponse>('/api/public/config')
    .then((data) => {
      cachedConfig = data;
      cachedAt = Date.now();
      return data;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}

export function clearPublicConfigCache() {
  cachedConfig = null;
  cachedAt = 0;
  inFlight = null;
}
