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
        width={compact ? 30 : 36}
        height={compact ? 30 : 36}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="40"
          height="40"
          rx="11"
          fill={light ? 'rgba(47, 107, 255, 0.20)' : '#0B1530'}
          stroke={light ? 'rgba(147, 197, 253, 0.28)' : 'rgba(47, 107, 255, 0.18)'}
          strokeWidth="1"
        />
        <path
          d="M8.5 21.2L20 11L31.5 21.2"
          stroke="#2F6BFF"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M13.5 20V29.2H26.5V20"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 29.2V23.4H20.01"
          stroke={light ? '#93C5FD' : '#60A5FA'}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M17.5 29.2V23.5C17.5 22.95 17.95 22.5 18.5 22.5H21.5C22.05 22.5 22.5 22.95 22.5 23.5V29.2"
          stroke={light ? '#93C5FD' : '#60A5FA'}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="flex flex-col leading-none">
        <span
          className={`font-[var(--font-display)] font-bold tracking-tight ${
            compact ? 'text-[15px]' : 'text-[17px]'
          } ${light ? 'text-white' : 'text-[#0B1530]'}`}
        >
          Pinnacle Gardens
        </span>
        <span
          className={`text-[9.5px] font-semibold tracking-[0.18em] uppercase mt-0.5 ${
            light ? 'text-[#93C5FD]' : 'text-[#2F6BFF]'
          }`}
        >
          Estate · Ikeja
        </span>
      </span>
    </span>
  );
}
