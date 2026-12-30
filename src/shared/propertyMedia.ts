export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov'] as const;

export const ALLOWED_VIDEO_MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

export const MAX_PROPERTY_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

export type ParsedVideoUrlResult =
  | {
      ok: true;
      provider: 'youtube' | 'vimeo' | 'direct' | 'social';
      originalUrl: string;
      normalizedUrl: string;
      embedUrl?: string;
      thumbnailUrl?: string;
      platformName?: string;
    }
  | {
      ok: false;
      error: string;
    };

function isBlockedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.local') || host === '::1' || host === '[::1]') {
    return true;
  }
  // Block bare IPv4 private/loopback/link-local ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  let candidate = '';
  if (host === 'youtu.be') {
    candidate = url.pathname.replace(/^\/+/, '').split('/')[0] || '';
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      candidate = url.searchParams.get('v') || '';
    } else if (url.pathname.startsWith('/embed/')) {
      candidate = url.pathname.slice('/embed/'.length).split('/')[0] || '';
    } else if (url.pathname.startsWith('/shorts/')) {
      candidate = url.pathname.slice('/shorts/'.length).split('/')[0] || '';
    } else if (url.pathname.startsWith('/live/')) {
      candidate = url.pathname.slice('/live/'.length).split('/')[0] || '';
    }
  } else {
    return null;
  }
  return /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

export function extractVimeoVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let candidate = '';
  if (host === 'vimeo.com') {
    const parts = url.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
    candidate = parts[parts.length - 1] || '';
  } else if (host === 'player.vimeo.com') {
    const match = /^\/video\/(\d+)/.exec(url.pathname);
    candidate = match ? match[1] : '';
  } else {
    return null;
  }
  return /^\d{5,15}$/.test(candidate) ? candidate : null;
}

export function detectSocialVideoPlatform(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (
    (host === 'facebook.com' || host === 'fb.watch' || host === 'fb.com') &&
    (host === 'fb.watch' || /\/(videos|reel|watch|share\/v)/i.test(url.pathname) || url.searchParams.has('v'))
  ) {
    return 'Facebook';
  }
  if (host === 'instagram.com' && /\/(reel|reels|p|tv)\//i.test(url.pathname)) {
    return 'Instagram';
  }
  if (
    (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') &&
    (host !== 'tiktok.com' || /\/(video|@[^/]+\/video)\//i.test(url.pathname))
  ) {
    return 'TikTok';
  }
  return null;
}

export function parseAndNormalizeVideoUrl(rawInput: string): ParsedVideoUrlResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a video URL.' };
  }
  if (trimmed.length > 1000) {
    return { ok: false, error: 'Video URL is too long (max 1000 characters).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid https:// video URL (YouTube, Vimeo, or direct MP4/WebM/MOV link).' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only secure https:// video URLs are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Video URLs must not contain embedded login credentials.' };
  }
  if (isBlockedHost(parsed.hostname)) {
    return { ok: false, error: 'Local or private network video URLs are not allowed.' };
  }

  const ytId = extractYouTubeVideoId(parsed);
  if (ytId) {
    return {
      ok: true,
      provider: 'youtube',
      originalUrl: trimmed,
      normalizedUrl: `https://www.youtube.com/watch?v=${ytId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}`,
      thumbnailUrl: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
    };
  }

  const vimeoId = extractVimeoVideoId(parsed);
  if (vimeoId) {
    return {
      ok: true,
      provider: 'vimeo',
      originalUrl: trimmed,
      normalizedUrl: `https://vimeo.com/${vimeoId}`,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
    };
  }

  const lowerPath = parsed.pathname.toLowerCase();
  if (
    lowerPath.endsWith('.mp4') ||
    lowerPath.endsWith('.webm') ||
    lowerPath.endsWith('.mov') ||
    lowerPath.endsWith('.m4v')
  ) {
    return {
      ok: true,
      provider: 'direct',
      originalUrl: trimmed,
      normalizedUrl: parsed.toString(),
    };
  }

  const socialPlatform = detectSocialVideoPlatform(parsed);
  if (socialPlatform) {
    return {
      ok: true,
      provider: 'social',
      originalUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platformName: socialPlatform,
    };
  }

  return {
    ok: false,
    error: 'Supported video links: YouTube, Vimeo, direct HTTPS .mp4/.webm/.mov links, or Facebook/Instagram/TikTok video links.',
  };
}

export function validatePropertyImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function getVideoSourceLabel(video: {
  source: 'upload' | 'url';
  provider: 'youtube' | 'vimeo' | 'direct' | 'supabase' | 'social';
  platformName?: string;
}): string {
  if (video.source === 'upload' || video.provider === 'supabase') return 'Uploaded Video';
  if (video.provider === 'youtube') return 'YouTube URL';
  if (video.provider === 'vimeo') return 'Vimeo URL';
  if (video.provider === 'social') return `${video.platformName || 'External'} Video Link`;
  return 'Direct Video URL';
}
