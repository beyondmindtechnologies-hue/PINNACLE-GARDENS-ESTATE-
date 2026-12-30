import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Building2, X } from 'lucide-react';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF]/35';
  const sizes = {
    sm: 'px-3.5 py-2 text-[13px]',
    md: 'px-5 py-2.5 text-sm',
    lg: 'px-6 py-3.5 text-[15px]',
  };
  const variants = {
    primary:
      'bg-[#2F6BFF] text-white hover:bg-[#1E56E0] shadow-[0_6px_18px_-8px_rgba(47,107,255,0.65)] active:translate-y-px',
    secondary: 'bg-[#0B1530] text-white hover:bg-[#152447]',
    outline:
      'bg-white text-[#0B1530] border border-[rgba(47,107,255,0.22)] hover:border-[#2F6BFF] hover:bg-[#F3F6FC] hover:text-[#2F6BFF]',
    ghost: 'text-[#172033] hover:bg-[#EBF1FF] hover:text-[#0B1530]',
    danger: 'bg-red-600 text-white hover:bg-red-700',
  };
  return <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props} />;
}

export function FieldLabel({
  children,
  required,
}: {
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-[#344054] mb-1.5">
      {children}
      {required && <span className="text-red-600 ml-0.5">*</span>}
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-xl border border-[#DCE5F4] bg-white px-3.5 py-2.5 text-sm sm:text-[15px] text-[#172033] placeholder:text-[#98A2B3] transition-colors focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/18 disabled:bg-[#F3F6FC] disabled:text-[#667085] ${props.className || ''}`}
    />
  );
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full rounded-xl border border-[#DCE5F4] bg-white px-3.5 py-2.5 text-sm sm:text-[15px] text-[#172033] transition-colors focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/18 disabled:bg-[#F3F6FC] ${props.className || ''}`}
    />
  );
}

export function TextAreaInput(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`w-full rounded-xl border border-[#DCE5F4] bg-white px-3.5 py-2.5 text-sm sm:text-[15px] text-[#172033] placeholder:text-[#98A2B3] transition-colors focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/18 disabled:bg-[#F3F6FC] ${props.className || ''}`}
    />
  );
}

export function StatusText({ status }: { status: string }) {
  const tone = (() => {
    const s = status.toLowerCase();
    if (
      [
        'published',
        'converted',
        'paid',
        'verified',
        'completed',
        'approved',
        'scheduled',
        'confirmed by ceo',
      ].includes(s)
    ) {
      return 'text-[#067647] bg-[#ECFDF3] border border-[#ABEFC6]';
    }
    if (['active', 'retained', 'new', 'available'].includes(s)) {
      return 'text-[#1E56E0] bg-[#EBF1FF] border border-[#C7D7FE]';
    }
    if (
      [
        'requested',
        'pending',
        'pending review',
        'pending ceo review',
        'pending approval',
        'open',
        'unverified',
        'partially paid',
        'in progress',
        'contacted',
        'negotiation',
        'rescheduled',
        'reserved',
        'on leave',
        'under review',
      ].includes(s)
    ) {
      return 'text-[#B54708] bg-[#FFFAEB] border border-[#FEDF89]';
    }
    if (
      [
        'lost',
        'overdue',
        'rejected',
        'cancelled',
        'suspended',
        'dismissed',
        'failed',
        'inactive',
        'requires revision',
        'deleted',
      ].includes(s)
    ) {
      return 'text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA]';
    }
    return 'text-[#475467] bg-[#F2F4F7] border border-[#E4E7EC]';
  })();

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-medium whitespace-nowrap ${tone}`}>
      {status}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0B1530]/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidth} rounded-2xl bg-white shadow-[0_24px_60px_-20px_rgba(11,21,48,0.38)] border border-[rgba(47,107,255,0.16)] max-h-[92vh] flex flex-col`}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E5ECF6] shrink-0">
              <div>
                <h2 className="text-lg sm:text-[20px] font-semibold text-[#0B1530]">{title}</h2>
                {subtitle && <p className="text-xs sm:text-[13px] text-[#667085] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#667085] hover:text-[#0B1530] hover:bg-[#F3F6FC] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto pge-scroll flex-1">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Explicit allowlist of local estate assets verified to have .webp and -thumb.webp siblings.
// Prevents future newly added .jpg images from requesting a non-existent .webp <source>.
const VERIFIED_LOCAL_WEBP_BASES = new Set([
  '/src/assets/images/hero_estate_welcome_1798451445167',
  '/src/assets/images/prop_detached_duplex_1798451445249',
  '/src/assets/images/prop_executive_interior_1798451447188',
  '/src/assets/images/prop_modern_apartment_1798451445979',
  '/src/assets/images/prop_residential_land_1798451446698',
  '/src/assets/images/prop_semi_duplex_1798451446572',
]);

function getLocalWebpSource(src: string, variant: 'full' | 'thumb'): string | null {
  if (!src || !src.startsWith('/src/assets/images/') || !/\.jpe?g$/i.test(src)) {
    return null;
  }
  const base = src.replace(/\.jpe?g$/i, '');
  if (!VERIFIED_LOCAL_WEBP_BASES.has(base)) {
    return null;
  }
  return variant === 'thumb' ? `${base}-thumb.webp` : `${base}.webp`;
}

export function SafeImage({
  src,
  fallbackSrcs,
  alt,
  className = '',
  loading = 'lazy',
  fetchPriority,
  variant = 'full',
  width,
  height,
}: {
  src: string;
  fallbackSrcs?: string[];
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
  variant?: 'full' | 'thumb';
  width?: number;
  height?: number;
}) {
  const candidates = [
    src,
    ...(fallbackSrcs || []).filter((url) => Boolean(url) && url !== src),
  ].filter(Boolean);
  const candidateKey = candidates.join('|');
  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    setCandidateIndex(0);
  }, [candidateKey]);

  const activeSrc = candidates[candidateIndex] || '';

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1530] via-[#152447] to-[#2F6BFF]/85 text-white ${className}`}
      >
        <Building2 className="w-9 h-9 opacity-75" />
        <span className="mt-2 text-xs font-medium text-white/85 px-3 text-center line-clamp-2">
          {alt}
        </span>
      </div>
    );
  }

  const webpSrc = getLocalWebpSource(activeSrc, variant);
  const imgElement = (
    <img
      src={activeSrc}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding={loading === 'eager' ? 'sync' : 'async'}
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setCandidateIndex((idx) => idx + 1)}
      className={className}
    />
  );

  if (webpSrc) {
    return (
      <picture className="block w-full h-full">
        <source srcSet={webpSrc} type="image/webp" />
        {imgElement}
      </picture>
    );
  }

  return imgElement;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-2xl border border-dashed border-[#C7D7FE] bg-white/85">
      <div className="w-12 h-12 rounded-xl bg-[#EBF1FF] text-[#2F6BFF] flex items-center justify-center mb-3">
        <Building2 className="w-6 h-6" />
      </div>
      <h3 className="text-base sm:text-lg font-semibold text-[#0B1530]">{title}</h3>
      <p className="mt-1 text-sm text-[#667085] max-w-md">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function AnimatedNumber({ value, prefix = '', suffix = '' }: { value: number; prefix?: string; suffix?: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 520;
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className="tabular-nums">
      {prefix}
      {display.toLocaleString('en-NG')}
      {suffix}
    </span>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 rounded-2xl border border-[#FECDCA] bg-[#FEF3F2]">
      <h3 className="text-base font-semibold text-[#B42318]">{title}</h3>
      <p className="mt-1 text-sm text-[#7A271A] max-w-md">{message}</p>
      {onRetry && (
        <div className="mt-4">
          <Button size="sm" variant="outline" onClick={onRetry}>
            Try Again
          </Button>
        </div>
      )}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'blue',
  onClick,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: React.ReactNode;
  tone?: 'emerald' | 'blue' | 'navy' | 'amber' | 'rose' | 'slate';
  onClick?: () => void;
}) {
  const iconBg = {
    blue: 'bg-[#EBF1FF] text-[#2F6BFF]',
    navy: 'bg-[#0B1530] text-white',
    emerald: 'bg-[#ECFDF3] text-[#067647]',
    amber: 'bg-[#FFFAEB] text-[#B54708]',
    rose: 'bg-[#FEF3F2] text-[#B42318]',
    slate: 'bg-[#F2F4F7] text-[#344054]',
  }[tone];

  const inner = (
    <div className="flex items-start justify-between gap-3 w-full text-left">
      <div className="min-w-0">
        <p className="text-xs sm:text-[13px] font-medium text-[#667085] truncate">{label}</p>
        <p className="mt-1.5 text-2xl font-bold text-[#0B1530] tabular-nums tracking-tight">
          {value}
        </p>
        {hint && <p className="mt-1 text-xs text-[#667085] truncate">{hint}</p>}
      </div>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
        {icon}
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full rounded-2xl bg-white border border-[#E5ECF6] p-4 sm:p-5 transition-colors duration-150 hover:border-[#2F6BFF]/45 hover:bg-[#F8FAFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF]/35 cursor-pointer"
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="rounded-2xl bg-white border border-[#E5ECF6] p-4 sm:p-5">
      {inner}
    </div>
  );
}
