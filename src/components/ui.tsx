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
    'inline-flex items-center justify-center gap-2 font-medium rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857]/40';
  const sizes = {
    sm: 'px-3.5 py-2 text-xs',
    md: 'px-5 py-2.5 text-sm',
    lg: 'px-6 py-3.5 text-sm font-semibold',
  };
  const variants = {
    primary: 'bg-[#064E3B] text-white hover:bg-[#047857] shadow-xs',
    secondary: 'bg-[#D1FAE5] text-[#064E3B] hover:bg-[#A7F3D0]',
    outline: 'bg-white text-[#064E3B] border border-[#064E3B]/20 hover:border-[#047857] hover:bg-[#F0FDF4]',
    ghost: 'text-[#0F172A] hover:bg-[#D1FAE5]/40',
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
    <label className="block text-xs font-medium text-[#334155] mb-1.5">
      {children}
      {required && <span className="text-red-600 ml-0.5">*</span>}
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#047857] focus:outline-none focus:ring-2 focus:ring-[#10B981]/20 disabled:bg-slate-50 ${props.className || ''}`}
    />
  );
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] transition-colors focus:border-[#047857] focus:outline-none focus:ring-2 focus:ring-[#10B981]/20 ${props.className || ''}`}
    />
  );
}

export function TextAreaInput(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#047857] focus:outline-none focus:ring-2 focus:ring-[#10B981]/20 ${props.className || ''}`}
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
        'active',
        'approved',
        'scheduled',
        'confirmed by ceo',
      ].includes(s)
    ) {
      return 'text-[#047857] bg-[#D1FAE5]/75';
    }
    if (['retained'].includes(s)) {
      return 'text-sky-800 bg-sky-50';
    }
    if (
      [
        'new',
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
      ].includes(s)
    ) {
      return 'text-amber-800 bg-amber-50';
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
      return 'text-red-700 bg-red-50';
    }
    return 'text-[#475569] bg-slate-100';
  })();

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${tone}`}>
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
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#064E3B]/45 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidth} rounded-2xl bg-white shadow-2xl border border-[#E2E8F0] max-h-[92vh] flex flex-col`}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E8F0] shrink-0">
              <div>
                <h2 className="text-lg font-semibold text-[#0F172A]">{title}</h2>
                {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer"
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

export function SafeImage({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#D1FAE5] via-[#F0FDF4] to-[#E2E8F0] text-[#064E3B] ${className}`}
      >
        <Building2 className="w-9 h-9 opacity-60" />
        <span className="mt-2 text-xs font-medium text-[#047857] px-3 text-center line-clamp-2">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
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
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-2xl border border-dashed border-[#CBD5E1] bg-white/70">
      <div className="w-12 h-12 rounded-xl bg-[#D1FAE5] text-[#064E3B] flex items-center justify-center mb-3">
        <Building2 className="w-6 h-6" />
      </div>
      <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
      <p className="mt-1 text-sm text-[#64748B] max-w-md">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function AnimatedNumber({ value, prefix = '', suffix = '' }: { value: number; prefix?: string; suffix?: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 550;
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

export function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'emerald',
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: React.ReactNode;
  tone?: 'emerald' | 'blue' | 'amber' | 'rose' | 'slate';
}) {
  const iconBg = {
    emerald: 'bg-[#D1FAE5] text-[#064E3B]',
    blue: 'bg-sky-100 text-sky-800',
    amber: 'bg-amber-100 text-amber-800',
    rose: 'bg-rose-100 text-rose-800',
    slate: 'bg-slate-100 text-slate-700',
  }[tone];

  return (
    <div className="rounded-2xl bg-white border border-[#E2E8F0] p-5 transition-transform duration-150 hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#64748B] truncate">{label}</p>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums tracking-tight">
            {value}
          </p>
          {hint && <p className="mt-1 text-xs text-[#64748B]">{hint}</p>}
        </div>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}
