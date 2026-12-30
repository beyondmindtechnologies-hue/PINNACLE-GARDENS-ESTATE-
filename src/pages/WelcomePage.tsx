import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Handshake,
  Home,
  Lock,
  ShieldCheck,
} from 'lucide-react';

const COVER_SLIDES = [
  {
    src: '/src/assets/images/prop_detached_duplex_1798451445249.jpg',
    webp: '/src/assets/images/prop_detached_duplex_1798451445249.webp',
    alt: 'Modern luxury detached duplex at Pinnacle Gardens Estate, Ikeja',
  },
  {
    src: '/src/assets/images/hero_estate_welcome_1798451445167.jpg',
    webp: '/src/assets/images/hero_estate_welcome_1798451445167.webp',
    alt: 'Landscaped residential boulevard inside Pinnacle Gardens Estate',
  },
  {
    src: '/src/assets/images/prop_semi_duplex_1798451446572.jpg',
    webp: '/src/assets/images/prop_semi_duplex_1798451446572.webp',
    alt: 'Contemporary family residences in Ikeja, Lagos',
  },
];

const TRUST_ITEMS = [
  { icon: Home, label: 'Premium Properties' },
  { icon: ShieldCheck, label: 'Secure & Reliable Transactions' },
  { icon: Handshake, label: 'Trusted Partner' },
  { icon: BarChart3, label: 'Smart Investment Opportunities' },
];

export function WelcomePage() {
  const navigate = useNavigate();
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % COVER_SLIDES.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden flex flex-col justify-between bg-[#060E24] text-white">
      {/* Rotating architectural backdrop (calm 9s duration, smooth 2s opacity + subtle zoom) */}
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        {COVER_SLIDES.map((slide, idx) => {
          const isActive = idx === activeSlide;
          const isFirst = idx === 0;
          return (
            <picture key={slide.src} className="absolute inset-0 block w-full h-full">
              <source srcSet={slide.webp} type="image/webp" />
              <img
                src={slide.src}
                alt={slide.alt}
                loading={isFirst ? 'eager' : 'lazy'}
                decoding={isFirst ? 'sync' : 'async'}
                fetchPriority={isFirst ? 'high' : 'low'}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover object-center transition-all duration-[2000ms] ease-in-out motion-reduce:transition-none motion-reduce:scale-100 ${
                  isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.035]'
                }`}
              />
            </picture>
          );
        })}

        {/* Deep navy left-to-right gradient scrim for crisp contrast & glowing villa on the right */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#050D26]/95 via-[#081536]/76 to-[#081536]/22" />
        <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#050D26]/80 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#050D26]/95 via-[#06102B]/72 to-transparent" />
      </div>

      {/* Top Brand Header (standalone cover only — no portal nav links) */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 pt-6 sm:pt-8 flex items-center justify-between gap-4">
        <div className="inline-flex items-center gap-3.5 sm:gap-4 min-w-0">
          {/* Custom PGE Monogram + Electric Blue Arc */}
          <div className="flex items-center shrink-0" aria-hidden="true">
            <svg
              width="92"
              height="40"
              viewBox="0 0 112 46"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-[74px] sm:w-[92px] h-auto"
            >
              <text
                x="4"
                y="34"
                fill="#FFFFFF"
                fontFamily="Inter, system-ui, sans-serif"
                fontWeight="800"
                fontSize="36"
                letterSpacing="-1.5"
              >
                PGE
              </text>
              <path
                d="M2 31C26 14 66 13 108 26"
                stroke="#2F6BFF"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span className="h-9 sm:h-10 w-px bg-white/30 shrink-0" aria-hidden="true" />
          <div className="leading-tight min-w-0">
            <p className="text-[15px] sm:text-lg font-semibold tracking-tight text-white truncate">
              Pinnacle Gardens Estate
            </p>
            <p className="text-xs font-medium tracking-[0.2em] text-[#CBD5E1] uppercase mt-0.5 truncate">
              Ikeja &middot; Lagos
            </p>
          </div>
        </div>

        <div className="hidden md:flex flex-col items-end shrink-0">
          <span className="text-sm font-medium italic tracking-wide text-white/90">
            Premium Living. Lasting Value.
          </span>
          <span className="mt-1.5 h-[2px] w-24 bg-[#2F6BFF]/85 rounded-full" aria-hidden="true" />
        </div>
      </header>

      {/* Main Standalone Cover Hero Content */}
      <main className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 py-10 sm:py-14 flex-1 flex items-center">
        <div className="max-w-2xl">
          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="pge-type-cover"
          >
            <span className="block text-white">Find Your Place.</span>
            <span className="block text-[#3B82F6]">Build Your Future.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="mt-5 pge-type-cover-sub text-[#E2E8F0] max-w-xl"
          >
            Discover premium homes, residential land, rentals and investment opportunities in Ikeja, Lagos.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="mt-8 sm:mt-9 flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4"
          >
            <button
              type="button"
              onClick={() => navigate('/properties')}
              className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 py-3 rounded-full bg-[#2F6BFF] hover:bg-[#1E56E0] text-white text-[15px] font-semibold shadow-[0_14px_34px_-10px_rgba(47,107,255,0.85)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              Let&apos;s Get Started
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/staff/login')}
              className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 py-3 rounded-full bg-[#0B1530]/62 hover:bg-[#0B1530]/82 backdrop-blur-md text-white border border-white/38 hover:border-white/65 text-[15px] font-semibold hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-4 h-4 text-[#93C5FD]" />
              Login &mdash; Administrative Use Only
            </button>
          </motion.div>
        </div>
      </main>

      {/* Bottom Glass Trust Strip + Slide Indicators */}
      <footer className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 pb-6 sm:pb-8 space-y-5">
        <div className="border-t border-white/18 pt-5 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 lg:divide-x lg:divide-white/20">
          {TRUST_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className={`flex items-center gap-3 ${idx > 0 ? 'lg:pl-6' : ''}`}
              >
                <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 text-white flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <p className="text-xs sm:text-sm font-medium text-white/95 leading-snug">
                  {item.label}
                </p>
              </div>
            );
          })}
        </div>

        {/* Interactive Slide Indicator Dots */}
        <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Cover showcase slides">
          {COVER_SLIDES.map((slide, idx) => {
            const active = idx === activeSlide;
            return (
              <button
                key={slide.src}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`View slide ${idx + 1}`}
                onClick={() => setActiveSlide(idx)}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  active
                    ? 'w-7 bg-[#2F6BFF]'
                    : 'w-2.5 bg-white/35 hover:bg-white/60'
                }`}
              />
            );
          })}
        </div>
      </footer>
    </div>
  );
}
