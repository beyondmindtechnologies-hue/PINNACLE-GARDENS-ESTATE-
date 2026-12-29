import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bath,
  BedDouble,
  Building2,
  Headphones,
  Home,
  KeyRound,
  Landmark,
  MapPin,
  Maximize2,
  Phone,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { CustomerLayout } from '../components/PortalLayout.tsx';
import { Button, EmptyState, FieldLabel, Modal, SafeImage, SelectInput } from '../components/ui.tsx';
import { PurchaseEnquiryWizard, RentalEnquiryForm } from '../components/EnquiryWizard.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatNaira, type PropertyRecord, type PublicConfigResponse } from '../shared/types.ts';

const SLIDES = [
  {
    src: '/src/assets/images/hero_estate_welcome_1798451445167.jpg',
    alt: 'Pinnacle Gardens Estate gated boulevard in Ikeja, Lagos',
  },
  {
    src: '/src/assets/images/prop_detached_duplex_1798451445249.jpg',
    alt: 'Luxury detached duplex residence at Pinnacle Gardens Estate',
  },
  {
    src: '/src/assets/images/prop_modern_apartment_1798451445979.jpg',
    alt: 'Contemporary apartment residences in Ikeja',
  },
  {
    src: '/src/assets/images/prop_semi_duplex_1798451446572.jpg',
    alt: 'Modern semi-detached family homes in Lagos',
  },
  {
    src: '/src/assets/images/prop_residential_land_1798451446698.jpg',
    alt: 'Serviced residential land plots ready for development',
  },
];

const QUICK_CATEGORIES = [
  { id: 'Sale', label: 'Buy', icon: Home },
  { id: 'Rent', label: 'Rent', icon: KeyRound },
  { id: 'Land', label: 'Land', icon: Landmark },
  { id: 'Investment', label: 'Investment', icon: TrendingUp },
] as const;

export function WelcomePage() {
  const navigate = useNavigate();
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Compact discovery filter state
  const [q, setQ] = useState('');
  const [listingType, setListingType] = useState<string>('All');
  const [phase, setPhase] = useState<string>('All');
  const [showFilters, setShowFilters] = useState(false);
  const [minBeds, setMinBeds] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  // Quick enquire modal
  const [enquireProp, setEnquireProp] = useState<PropertyRecord | null>(null);

  useEffect(() => {
    apiRequest<PublicConfigResponse>('/api/public/config')
      .then(setConfig)
      .catch(() => {});
  }, []);

  const fetchProperties = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (listingType !== 'All') params.set('listingType', listingType);
      if (phase !== 'All') params.set('phase', phase);
      if (minBeds) params.set('minBeds', minBeds);
      if (maxPrice) params.set('maxPrice', maxPrice);
      const res = await apiRequest<{ properties: PropertyRecord[] }>(
        `/api/public/properties?${params.toString()}`
      );
      setProperties(res.properties);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load properties right now.');
    } finally {
      setLoading(false);
    }
  }, [q, listingType, phase, minBeds, maxPrice]);

  useEffect(() => {
    fetchProperties();
  }, [fetchProperties]);

  const scrollToDiscovery = () => {
    const el = document.getElementById('explore-properties');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <CustomerLayout whatsappNumber={config?.settings.whatsappNumber}>
      {/* Compact Architectural Slideshow Hero */}
      <section className="relative overflow-hidden bg-[#0B1530] text-white min-h-[430px] sm:min-h-[500px] lg:min-h-[530px] flex items-center">
        {/* Smooth CSS-only 5-slide architectural crossfade */}
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          {SLIDES.map((slide, idx) => (
            <img
              key={slide.src}
              src={slide.src}
              alt={slide.alt}
              referrerPolicy="no-referrer"
              className="pge-hero-slide"
              style={{ animationDelay: `${idx * 6}s` }}
            />
          ))}
        </div>

        {/* Measured Deep Navy gradient scrim for crisp WCAG AA contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B1530]/92 via-[#0B1530]/66 to-[#0B1530]/28"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0B1530]/75 to-transparent"
        />

        <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <div className="max-w-2xl">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="text-xs sm:text-[13px] font-semibold uppercase tracking-[0.16em] text-[#93C5FD] mb-3"
            >
              Ikeja, Lagos State · Phase 1, 2 &amp; 3
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.08 }}
              className="text-[clamp(2.15rem,4.6vw,3.65rem)] leading-[1.07] font-extrabold tracking-tight text-white"
            >
              Find Your Place.
              <br />
              <span className="text-[#60A5FA]">Build Your Future.</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.16 }}
              className="mt-4 text-base sm:text-lg text-[#E2E8F0] leading-relaxed max-w-xl"
            >
              Discover premium homes, residential land, rentals and investment opportunities in Ikeja, Lagos.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.24 }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <button
                type="button"
                onClick={scrollToDiscovery}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#2F6BFF] text-white text-sm font-semibold shadow-[0_12px_28px_-10px_rgba(47,107,255,0.75)] hover:bg-[#1E56E0] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
              >
                Browse Properties
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/contact')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/14 backdrop-blur-md text-white border border-white/28 text-sm font-semibold hover:bg-white/22 hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
              >
                <Phone className="w-4 h-4 text-[#93C5FD]" />
                Contact Us
              </button>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Immediate Property Discovery Section */}
      <section
        id="explore-properties"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-12 space-y-6"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B1530]">
              Explore Properties in Ikeja
            </h2>
            <p className="mt-1.5 text-sm sm:text-base text-[#667085]">
              Find homes, land and investment opportunities.
            </p>
          </div>
          <Link
            to="/properties"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2F6BFF] hover:text-[#1E56E0] whitespace-nowrap shrink-0"
          >
            View All Properties
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Compact Search + Category Shortcuts Bar */}
        <div className="pge-glass rounded-2xl p-4 sm:p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchProperties();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="flex-1 flex items-center gap-2.5 rounded-xl bg-white border border-[#DCE5F4] px-3.5 focus-within:border-[#2F6BFF] focus-within:ring-2 focus-within:ring-[#2F6BFF]/18 transition-all">
              <Search className="w-4 h-4 text-[#667085] shrink-0" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search properties, phases, or locations..."
                className="w-full py-2.5 text-sm text-[#172033] placeholder:text-[#98A2B3] bg-transparent focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showFilters
                    ? 'bg-[#EBF1FF] border-[#2F6BFF]/40 text-[#2F6BFF]'
                    : 'bg-white border-[#DCE5F4] text-[#0B1530] hover:border-[#2F6BFF]/40'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters
              </button>
              <Button type="submit" size="md">
                Search
              </Button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setListingType('All')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  listingType === 'All'
                    ? 'bg-[#0B1530] text-white'
                    : 'bg-white border border-[#DCE5F4] text-[#475467] hover:text-[#0B1530] hover:border-[#2F6BFF]/40'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                All
              </button>
              {QUICK_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = listingType === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setListingType(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#2F6BFF] text-white shadow-[0_6px_16px_-10px_rgba(47,107,255,0.85)]'
                        : 'bg-white border border-[#DCE5F4] text-[#475467] hover:text-[#0B1530] hover:border-[#2F6BFF]/40'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
              {(['All', 'Phase 1', 'Phase 2', 'Phase 3'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPhase(p)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    phase === p
                      ? 'bg-[#EBF1FF] text-[#1E56E0] font-semibold'
                      : 'text-[#667085] hover:text-[#0B1530] hover:bg-white'
                  }`}
                >
                  {p === 'All' ? 'All Phases' : p}
                </button>
              ))}
            </div>
          </div>

          {showFilters && (
            <div className="pt-4 border-t border-[rgba(47,107,255,0.12)] grid sm:grid-cols-3 gap-4 pge-fade-up">
              <div>
                <FieldLabel>Minimum Bedrooms</FieldLabel>
                <SelectInput value={minBeds} onChange={(e) => setMinBeds(e.target.value)}>
                  <option value="">Any</option>
                  <option value="2">2+ Bedrooms</option>
                  <option value="3">3+ Bedrooms</option>
                  <option value="4">4+ Bedrooms</option>
                  <option value="5">5+ Bedrooms</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Maximum Price (₦)</FieldLabel>
                <SelectInput value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
                  <option value="">No Maximum</option>
                  <option value="80000000">Up to ₦80M</option>
                  <option value="150000000">Up to ₦150M</option>
                  <option value="250000000">Up to ₦250M</option>
                  <option value="350000000">Up to ₦350M</option>
                </SelectInput>
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setQ('');
                    setListingType('All');
                    setPhase('All');
                    setMinBeds('');
                    setMaxPrice('');
                  }}
                >
                  Reset Filters
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Live Property Cards Grid */}
        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="pge-card overflow-hidden">
                <div className="aspect-[4/3] pge-skeleton" />
                <div className="p-5 space-y-3">
                  <div className="h-3.5 w-1/3 rounded pge-skeleton" />
                  <div className="h-5 w-4/5 rounded pge-skeleton" />
                  <div className="h-6 w-2/5 rounded pge-skeleton" />
                  <div className="h-9 w-full rounded-xl pge-skeleton mt-2" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-[#FEF3F2] border border-[#FECDCA] p-6 text-sm text-[#B42318]">
            {error}
          </div>
        ) : properties.length === 0 ? (
          <EmptyState
            title="No matching properties found"
            description="Try adjusting your search keyword, category, phase, or budget filter to view more listings."
            action={
              <Button
                onClick={() => {
                  setQ('');
                  setListingType('All');
                  setPhase('All');
                  setMinBeds('');
                  setMaxPrice('');
                }}
              >
                Show All Properties
              </Button>
            }
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {properties.slice(0, 6).map((prop, idx) => (
              <motion.article
                key={prop.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2) }}
                className="group pge-card pge-card-hover overflow-hidden flex flex-col"
              >
                <Link
                  to={`/properties/${prop.id}`}
                  className="relative aspect-[4/3] overflow-hidden bg-[#E5ECF6] block"
                >
                  <SafeImage
                    src={prop.images[0]}
                    alt={prop.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#0B1530]/82 backdrop-blur-xs text-white text-[11px] font-semibold">
                    {prop.listingType === 'Sale'
                      ? 'For Sale'
                      : prop.listingType === 'Rent'
                        ? 'For Rent'
                        : prop.listingType}
                  </span>
                </Link>

                <div className="p-5 flex-1 flex flex-col">
                  <p className="text-xs font-medium text-[#667085] mb-1">
                    {prop.propertyType} · {prop.phase}
                  </p>

                  <Link
                    to={`/properties/${prop.id}`}
                    className="text-base font-bold text-[#0B1530] hover:text-[#2F6BFF] transition-colors line-clamp-1"
                  >
                    {prop.title}
                  </Link>

                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[#667085]">
                    <MapPin className="w-3.5 h-3.5 text-[#2F6BFF] shrink-0" />
                    <span className="truncate">{prop.location}</span>
                  </p>

                  <p className="mt-3.5 text-xl font-extrabold text-[#0B1530] tabular-nums tracking-tight">
                    {formatNaira(prop.price)}
                    {prop.pricePeriod === 'per year' && (
                      <span className="text-xs font-medium text-[#667085]"> / year</span>
                    )}
                  </p>

                  <div className="mt-3 pt-3 border-t border-[#EDF2F9] flex items-center gap-4 text-xs text-[#475467] tabular-nums">
                    {prop.bedrooms != null && (
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="w-3.5 h-3.5 text-[#2F6BFF]" />
                        {prop.bedrooms} Bed
                      </span>
                    )}
                    {prop.bathrooms != null && (
                      <span className="inline-flex items-center gap-1">
                        <Bath className="w-3.5 h-3.5 text-[#2F6BFF]" />
                        {prop.bathrooms} Bath
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Maximize2 className="w-3.5 h-3.5 text-[#2F6BFF]" />
                      {prop.plotSizeSqm} m²
                    </span>
                  </div>

                  <div className="mt-auto pt-4 flex items-center gap-2.5">
                    <Link
                      to={`/properties/${prop.id}`}
                      className="flex-1 inline-flex items-center justify-center px-3.5 py-2.5 rounded-xl border border-[rgba(47,107,255,0.2)] text-xs font-semibold text-[#0B1530] hover:border-[#2F6BFF] hover:text-[#2F6BFF] hover:bg-[#F3F6FC] transition-colors"
                    >
                      View Details
                    </Link>
                    <Button size="sm" className="flex-1 py-2.5" onClick={() => setEnquireProp(prop)}>
                      Enquire
                    </Button>
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        )}

        {properties.length > 6 && (
          <div className="text-center pt-2">
            <Link
              to="/properties"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white border border-[rgba(47,107,255,0.22)] text-sm font-semibold text-[#0B1530] hover:border-[#2F6BFF] hover:text-[#2F6BFF] transition-colors shadow-xs"
            >
              View All {properties.length} Properties
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {/* Quiet Trust Band */}
        <section className="pt-8 grid grid-cols-2 lg:grid-cols-4 gap-5 border-t border-[rgba(47,107,255,0.12)]">
          {[
            { icon: Home, title: 'Prime Ikeja Location', desc: 'Phase 1, Phase 2 & Phase 3' },
            { icon: ShieldCheck, title: 'Structured Process', desc: 'Transparent documentation' },
            { icon: TrendingUp, title: 'Smart Investments', desc: 'Long-term asset growth' },
            { icon: Headphones, title: 'Dedicated Support', desc: 'Direct estate advisory' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#EBF1FF] text-[#2F6BFF] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0B1530] truncate">{item.title}</p>
                  <p className="text-xs text-[#667085] truncate">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </section>
      </section>

      {/* Quick Enquiry Modal */}
      <Modal
        open={Boolean(enquireProp)}
        onClose={() => setEnquireProp(null)}
        title={enquireProp ? `Enquire About ${enquireProp.title}` : 'Property Enquiry'}
        subtitle={enquireProp ? `${enquireProp.referenceCode} · ${enquireProp.phase}` : ''}
      >
        {enquireProp && enquireProp.listingType === 'Rent' ? (
          <RentalEnquiryForm
            property={enquireProp}
            rentalDurations={config?.settings.rentalDurations}
          />
        ) : (
          <PurchaseEnquiryWizard
            property={enquireProp}
            settings={config?.settings}
            paymentPlans={config?.paymentPlans}
          />
        )}
      </Modal>
    </CustomerLayout>
  );
}
