import React from 'react';

export function BrandLogo({
  light = false,
  compact = false,
}: {
  light?: boolean;
  compact?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width={compact ? 28 : 34}
        height={compact ? 28 : 34}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="40"
          height="40"
          rx="10"
          fill={light ? 'rgba(209, 250, 229, 0.16)' : '#064E3B'}
        />
        <path
          d="M9 21.5L20 12L31 21.5"
          stroke={light ? '#D1FAE5' : '#10B981'}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M14 20.5V29H26V20.5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 29V23.5C20 22.1 21.3 21 22.8 21C22.8 22.8 21.6 24.4 20 24.4C18.4 24.4 17.2 22.8 17.2 21C18.7 21 20 22.1 20 23.5"
          stroke={light ? '#6EE7B7' : '#D1FAE5'}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`font-[var(--font-display)] font-bold tracking-tight ${
          compact ? 'text-base' : 'text-[17px]'
        } ${light ? 'text-white' : 'text-[#064E3B]'}`}
      >
        Pinnacle Garden Estate
      </span>
    </span>
  );
}
