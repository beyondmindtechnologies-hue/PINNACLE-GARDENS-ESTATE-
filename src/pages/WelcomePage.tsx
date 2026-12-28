import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Headphones, Home, Lock, ShieldCheck, TrendingUp } from 'lucide-react';
import { BrandLogo } from '../components/Brand.tsx';

const HERO_IMAGE = '/src/assets/images/hero_estate_welcome_1798451445167.jpg';

export function WelcomePage() {
  const navigate = useNavigate();

  return (
    <div className="relative min-h-screen lg:h-screen w-full overflow-hidden flex flex-col justify-between bg-[#064E3B]">
      {/* Full-viewport background architectural photography with subtle parallax entrance */}
      <motion.div
        initial={{ scale: 1.04, opacity: 0.9 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-0"
      >
        <img
          src={HERO_IMAGE}
          alt="Pinnacle Garden Estate in Ikeja, Lagos"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
        {/* Measured bright-green editorial scrim ensuring high contrast without dark gloom */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#F0FDF4]/95 via-[#F0FDF4]/82 to-[#064E3B]/25"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#064E3B]/85 via-[#064E3B]/45 to-transparent"
        />
      </motion.div>

      {/* Top Brand Header */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-10 pt-6 sm:pt-8 flex items-center justify-between">
        <BrandLogo />
        <span className="hidden sm:inline text-xs font-medium text-[#064E3B] bg-white/80 backdrop-blur-md px-3 py-1.5 rounded-lg border border-[#064E3B]/10">
          Ikeja, Lagos State · Phase 1, 2 &amp; 3
        </span>
      </header>

      {/* Main Standalone Cover Content */}
      <section className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-10 py-10 flex-1 flex items-center">
        <div className="max-w-xl">
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.05 }}
            className="text-xs sm:text-sm font-semibold tracking-wide text-[#047857] mb-3"
          >
            Ikeja, Lagos State, Nigeria
          </motion.p>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="text-[clamp(2.4rem,5vw,4rem)] leading-[1.06] font-extrabold tracking-tight text-[#064E3B]"
          >
            Find Your Place.
            <br />
            <span className="text-[#047857]">Build Your Future.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="mt-5 text-base sm:text-lg text-[#1E293B] leading-relaxed max-w-lg"
          >
            Discover premium homes, residential land and investment opportunities in Ikeja, Lagos.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.28 }}
            className="mt-8 flex flex-col sm:flex-row sm:items-start gap-4"
          >
            <button
              type="button"
              onClick={() => navigate('/properties')}
              className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#064E3B] text-white text-sm font-semibold shadow-lg shadow-[#064E3B]/20 hover:bg-[#047857] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              Get Started
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-center sm:items-center">
              <button
                type="button"
                onClick={() => navigate('/staff/login')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-white/92 backdrop-blur-md text-[#064E3B] border border-[#064E3B]/25 text-sm font-semibold hover:bg-white hover:border-[#047857] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-4 h-4" />
                Login
              </button>
              <span className="mt-1.5 text-[11px] font-medium text-[#064E3B]/90 bg-white/75 backdrop-blur-xs px-2 py-0.5 rounded">
                Administrative Use Only
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Subtle Glassmorphic Bottom Trust Strip (no property catalogue underneath) */}
      <footer className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-10 pb-6 sm:pb-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.36 }}
          className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 rounded-2xl bg-white/88 backdrop-blur-lg border border-white/60 px-5 sm:px-7 py-4 shadow-xl shadow-[#064E3B]/15"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#D1FAE5] text-[#064E3B] flex items-center justify-center shrink-0">
              <Home className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#064E3B] truncate">Premium Properties</p>
              <p className="text-[11px] text-[#475569] truncate">Phase 1, 2 &amp; 3</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#D1FAE5] text-[#064E3B] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#064E3B] truncate">Structured Process</p>
              <p className="text-[11px] text-[#475569] truncate">Verified workflows</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#D1FAE5] text-[#064E3B] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#064E3B] truncate">Smart Investments</p>
              <p className="text-[11px] text-[#475569] truncate">Planning calculator</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#D1FAE5] text-[#064E3B] flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#064E3B] truncate">Dedicated Support</p>
              <p className="text-[11px] text-[#475569] truncate">Direct estate team</p>
            </div>
          </div>
        </motion.div>
      </footer>
    </div>
  );
}
