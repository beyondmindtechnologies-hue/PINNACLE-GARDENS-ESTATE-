import React, { useEffect, useState } from 'react';
import { ExternalLink, Film, Play } from 'lucide-react';
import type { PropertyVideoItem } from '../shared/types.ts';
import { getVideoSourceLabel, parseAndNormalizeVideoUrl } from '../shared/propertyMedia.ts';

function resolveRenderableVideo(video: PropertyVideoItem): {
  mode: 'iframe' | 'native' | 'external' | 'invalid';
  src: string;
  thumbnailUrl?: string;
  platformName?: string;
} {
  if (video.source === 'upload' || video.provider === 'supabase') {
    try {
      const parsed = new URL(video.url);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
        return { mode: 'native', src: parsed.toString() };
      }
    } catch {
      // Fall through to invalid
    }
    return { mode: 'invalid', src: '' };
  }

  const parsed = parseAndNormalizeVideoUrl(video.url);
  if (!parsed.ok) return { mode: 'invalid', src: '' };
  if (parsed.provider === 'social') {
    return {
      mode: 'external',
      src: parsed.normalizedUrl,
      platformName: parsed.platformName || video.platformName || 'External Platform',
    };
  }
  if (parsed.embedUrl) {
    return { mode: 'iframe', src: parsed.embedUrl, thumbnailUrl: parsed.thumbnailUrl };
  }
  return { mode: 'native', src: parsed.normalizedUrl };
}

export function PropertyVideoPlayer({
  video,
  title,
  className = '',
}: {
  video: PropertyVideoItem;
  title?: string;
  className?: string;
}) {
  const [nativeError, setNativeError] = useState(false);

  useEffect(() => {
    setNativeError(false);
  }, [video.url]);

  const resolved = resolveRenderableVideo(video);
  const label = video.title || title || getVideoSourceLabel(video);

  if (resolved.mode === 'external') {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1530] via-[#152447] to-[#1D3B8B] text-white px-5 text-center ${className}`}
      >
        <Film className="w-8 h-8 text-[#93C5FD] mb-2" />
        <p className="text-sm font-semibold text-white line-clamp-1">{label}</p>
        <p className="text-xs text-[#CBD5E1] mt-1 max-w-xs">
          Hosted on {resolved.platformName}. This platform restricts direct embedding, so open it directly to watch.
        </p>
        <a
          href={resolved.src}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2F6BFF] hover:bg-[#1E56E0] text-white text-xs font-semibold transition-colors"
        >
          Watch on {resolved.platformName}
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  if (resolved.mode === 'invalid' || nativeError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#0B1530] text-white px-4 text-center ${className}`}
      >
        <Film className="w-8 h-8 opacity-75 mb-2" />
        <p className="text-xs font-medium text-white/90">Video unavailable or removed from storage</p>
        <p className="text-[11px] text-white/60 mt-1 line-clamp-1">{label}</p>
      </div>
    );
  }

  if (resolved.mode === 'iframe') {
    return (
      <iframe
        src={resolved.src}
        title={label}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        className={`w-full h-full border-0 bg-[#0B1530] ${className}`}
      />
    );
  }

  return (
    <video
      src={resolved.src}
      controls
      playsInline
      preload="metadata"
      aria-label={label}
      onError={() => setNativeError(true)}
      className={`w-full h-full object-contain bg-[#0B1530] ${className}`}
    />
  );
}

export function PropertyVideoPoster({
  video,
  title,
  className = '',
  compact = false,
}: {
  video: PropertyVideoItem;
  title?: string;
  className?: string;
  compact?: boolean;
}) {
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [video.url]);

  const resolved = resolveRenderableVideo(video);
  const label = video.title || title || getVideoSourceLabel(video);

  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-[#0B1530] via-[#152447] to-[#2F6BFF]/80 ${className}`}>
      {resolved.mode === 'iframe' && resolved.thumbnailUrl && !thumbFailed ? (
        <img
          src={resolved.thumbnailUrl}
          alt={label}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setThumbFailed(true)}
          className="w-full h-full object-cover opacity-85"
        />
      ) : resolved.mode === 'native' && !thumbFailed ? (
        <video
          src={resolved.src}
          muted
          playsInline
          preload="metadata"
          aria-hidden="true"
          onError={() => setThumbFailed(true)}
          className="w-full h-full object-cover opacity-85 pointer-events-none"
        />
      ) : null}

      <div className="absolute inset-0 bg-[#0B1530]/35 flex flex-col items-center justify-center text-white p-2 text-center">
        <div
          className={`rounded-full bg-white/92 text-[#0B1530] flex items-center justify-center shadow-md ${
            compact ? 'w-7 h-7' : 'w-11 h-11'
          }`}
        >
          {resolved.mode === 'external' ? (
            <ExternalLink className={compact ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
          ) : (
            <Play className={`${compact ? 'w-3.5 h-3.5 ml-0.5' : 'w-5 h-5 ml-0.5'} fill-current`} />
          )}
        </div>
        {!compact && (
          <span className="mt-2 text-[11px] font-medium text-white/90 px-2 line-clamp-1">
            {getVideoSourceLabel(video)}
          </span>
        )}
      </div>
    </div>
  );
}
