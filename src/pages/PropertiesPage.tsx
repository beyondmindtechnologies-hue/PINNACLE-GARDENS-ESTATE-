import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bath, BedDouble, Calculator, MapPin, Maximize2, Search, SlidersHorizontal, Video } from 'lucide-react';
import { CustomerLayout } from '../components/PortalLayout.tsx';
import { Button, EmptyState, FieldLabel, Modal, SafeImage, SelectInput, StatusText, TextInput } from '../components/ui.tsx';
import { PropertyVideoPoster } from '../components/PropertyVideo.tsx';
import { PurchaseEnquiryWizard, RentalEnquiryForm } from '../components/EnquiryWizard.tsx';
import { apiRequest } from '../lib/api.ts';
import { fetchPublicConfig } from '../lib/publicConfigCache.ts';
import { formatNaira, type PropertyRecord, type PublicConfigResponse } from '../shared/types.ts';

const PORTAL_HERO_JPG = '/src/assets/images/prop_detached_duplex_1798451445249.jpg';
const PORTAL_HERO_WEBP = '/src/assets/images/prop_detached_duplex_1798451445249.webp';

export function PropertiesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Live backend-connected filters
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [listingType, setListingType] = useState(searchParams.get('listingType') || 'All');
  const [phase, setPhase] = useState(searchParams.get('phase') || 'All');
  const [minBeds, setMinBeds] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Quick enquire modal
  const [enquireProp, setEnquireProp] = useState<PropertyRecord | null>(null);

  // Buy Land Now / Instalment calculator state
  const [calcPropId, setCalcPropId] = useState('prop-003');
  const [depositPct, setDepositPct] = useState(30);
  const [calcMonths, setCalcMonths] = useState(12);

  useEffect(() => {
    fetchPublicConfig()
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
      const res = await apiRequest<{ properties: PropertyRecord[] }>(`/api/public/properties?${params.toString()}`);
      setProperties(res.properties);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load properties.');
    } finally {
      setLoading(false);
    }
  }, [q, listingType, phase, minBeds, maxPrice]);

  useEffect(() => {
    fetchProperties();
  }, [fetchProperties]);

  const landOptions = useMemo(
    () => properties.filter((p) => p.listingType === 'Land' || p.category === 'Land'),
    [properties]
  );

  const activeCalcProp = useMemo(
    () => landOptions.find((p) => p.id === calcPropId) || landOptions[0] || properties[0] || null,
    [landOptions, calcPropId, properties]
  );

  const initialDeposit = activeCalcProp ? Math.round((activeCalcProp.price * depositPct) / 100) : 0;
  const remainingBalance = activeCalcProp ? Math.max(0, activeCalcProp.price - initialDeposit) : 0;
  const monthlyInstalment = calcMonths > 0 ? Math.round(remainingBalance / calcMonths) : 0;

  const tabs = ['All', 'Sale', 'Rent', 'Land', 'Investment'];

  return (
    <CustomerLayout whatsappNumber={config?.settings.whatsappNumber}>
      {/* Static Optimized Architectural Hero Banner (slideshow reserved strictly for Cover Page) */}
      <section className="relative bg-[#0B1530] text-white overflow-hidden">
        <picture className="absolute inset-0 block w-full h-full opacity-50" aria-hidden="true">
          <source srcSet={PORTAL_HERO_WEBP} type="image/webp" />
          <img
            src={PORTAL_HERO_JPG}
            alt="Modern detached duplex at Pinnacle Gardens Estate"
            loading="eager"
            decoding="sync"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
        </picture>
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B1530]/92 via-[#0B1530]/76 to-[#0B1530]/44"
        />
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-11">
          <h1 className="pge-type-page text-white max-w-2xl">
            Explore Properties in Ikeja
          </h1>
          <p className="mt-2 pge-type-body text-[#E2E8F0] max-w-xl">
            Find homes, land and investment opportunities.
          </p>

          {/* Search bar querying live backend */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchProperties();
            }}
            className="mt-6 max-w-3xl bg-white rounded-2xl p-2 flex flex-col sm:flex-row gap-2 shadow-[0_18px_40px_-18px_rgba(11,21,48,0.45)]"
          >
            <div className="flex-1 flex items-center gap-2.5 px-3">
              <Search className="w-4 h-4 text-[#667085] shrink-0" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by title, phase, type or reference..."
                className="w-full py-2.5 text-sm sm:text-[15px] text-[#172033] placeholder:text-[#98A2B3] focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#DCE5F4] text-[13px] font-semibold text-[#0B1530] hover:bg-[#F3F6FC] hover:border-[#2F6BFF]/40 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2F6BFF]" />
                Filters
              </button>
              <Button type="submit" size="md">
                Search
              </Button>
            </div>
          </form>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 space-y-8">
        {/* Category segmented controls + advanced filters */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-[rgba(47,107,255,0.14)] overflow-x-auto max-w-full shadow-xs">
              {tabs.map((tab) => {
                const active = listingType === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setListingType(tab);
                      const next = new URLSearchParams(searchParams);
                      if (tab === 'All') next.delete('listingType');
                      else next.set('listingType', tab);
                      setSearchParams(next);
                    }}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active ? 'bg-[#2F6BFF] text-white' : 'text-[#475467] hover:text-[#0B1530]'
                    }`}
                  >
                    {tab === 'All' ? 'All Properties' : tab === 'Sale' ? 'Buy' : tab === 'Rent' ? 'Rent' : tab}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto max-w-full">
              {(['All', 'Phase 1', 'Phase 2', 'Phase 3'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPhase(p)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    phase === p
                      ? 'border-[#2F6BFF]/35 bg-[#EBF1FF] text-[#1E56E0]'
                      : 'border-[#DCE5F4] bg-white text-[#475467] hover:border-[#2F6BFF]/40'
                  }`}
                >
                  {p === 'All' ? 'All Phases' : p}
                </button>
              ))}
              <span className="hidden sm:inline text-xs font-mono font-medium text-[#667085] pl-1 shrink-0">
                {properties.length} result{properties.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {showFilters && (
            <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 grid sm:grid-cols-3 gap-4">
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
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setQ('');
                    setListingType('All');
                    setPhase('All');
                    setMinBeds('');
                    setMaxPrice('');
                    setSearchParams({});
                  }}
                >
                  Reset All Filters
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Property Grid */}
        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="pge-card overflow-hidden">
                <div className="aspect-[4/3] pge-skeleton" />
                <div className="p-5 space-y-3">
                  <div className="h-4 rounded w-3/4 pge-skeleton" />
                  <div className="h-3 rounded w-1/2 pge-skeleton" />
                  <div className="h-6 rounded w-2/5 pge-skeleton" />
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
            description="Adjust your search keyword, phase, category, or price filter to explore available listings."
            action={<Button onClick={() => { setQ(''); setListingType('All'); setPhase('All'); setMinBeds(''); setMaxPrice(''); }}>Clear Filters</Button>}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {properties.map((prop, idx) => (
              <motion.article
                key={prop.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.03, 0.2) }}
                className="group pge-card pge-card-hover overflow-hidden flex flex-col"
              >
                <Link to={`/properties/${prop.id}`} className="relative aspect-[4/3] overflow-hidden bg-[#E5ECF6] block">
                  {prop.images.length > 0 ? (
                    <SafeImage
                      src={prop.images[0]}
                      fallbackSrcs={prop.images.slice(1)}
                      alt={prop.title}
                      variant="thumb"
                      loading={idx < 3 ? 'eager' : 'lazy'}
                      width={640}
                      height={480}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : prop.videos && prop.videos.length > 0 ? (
                    <PropertyVideoPoster
                      video={prop.videos[0]}
                      title={prop.title}
                      className="w-full h-full"
                    />
                  ) : (
                    <SafeImage
                      src=""
                      alt={prop.title}
                      className="w-full h-full"
                    />
                  )}
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#0B1530]/82 backdrop-blur-xs text-white text-xs font-medium">
                    {prop.listingType === 'Sale' ? 'For Sale' : prop.listingType === 'Rent' ? 'For Rent' : prop.listingType}
                  </span>
                  {prop.videos && prop.videos.length > 0 && (
                    <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2F6BFF]/92 backdrop-blur-xs text-white text-xs font-medium">
                      <Video className="w-3.5 h-3.5" />
                      {prop.videos.length > 1 ? `${prop.videos.length} Videos` : 'Video'}
                    </span>
                  )}
                </Link>

                <div className="p-5 flex-1 flex flex-col">
                  <p className="pge-type-meta text-[#667085] mb-1.5">
                    {prop.propertyType} · {prop.phase}
                  </p>

                  <Link to={`/properties/${prop.id}`} className="pge-type-card text-[#0B1530] hover:text-[#2F6BFF] transition-colors line-clamp-1">
                    {prop.title}
                  </Link>

                  <p className="mt-1 flex items-center gap-1.5 pge-type-meta text-[#667085]">
                    <MapPin className="w-3.5 h-3.5 text-[#2F6BFF] shrink-0" />
                    <span className="truncate">{prop.location}</span>
                  </p>

                  <p className="mt-3 text-xl font-bold text-[#0B1530] tabular-nums tracking-tight">
                    {formatNaira(prop.price)}
                    {prop.pricePeriod === 'per year' && <span className="text-xs font-normal text-[#667085]"> / year</span>}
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

                  <div className="mt-auto pt-4 flex items-center gap-2">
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

        {/* Buy Land Now / Instalment Plan Calculator Section */}
        {activeCalcProp && (
          <section className="rounded-3xl bg-white border border-[rgba(47,107,255,0.14)] shadow-[0_12px_36px_-22px_rgba(11,21,48,0.22)] overflow-hidden grid lg:grid-cols-12">
            <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#2F6BFF] mb-2">
                <Calculator className="w-4 h-4" />
                Payment Plan Estimator
              </div>
              <h2 className="pge-type-section text-[#0B1530]">Estimate Your Instalment Schedule</h2>
              <p className="mt-2 pge-type-body text-[#667085] max-w-xl">
                Select a property and preferred initial deposit to calculate the remaining balance and estimated equal monthly instalments. All plans require official management approval.
              </p>

              <div className="mt-6 grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <FieldLabel>Select Property / Plot</FieldLabel>
                  <SelectInput value={activeCalcProp.id} onChange={(e) => setCalcPropId(e.target.value)}>
                    {(landOptions.length > 0 ? landOptions : properties).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.phase}) — {formatNaira(p.price)}
                      </option>
                    ))}
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Initial Deposit ({depositPct}%)</FieldLabel>
                  <input
                    type="range"
                    min={15}
                    max={80}
                    step={5}
                    value={depositPct}
                    onChange={(e) => setDepositPct(Number(e.target.value))}
                    className="w-full accent-[#2F6BFF] mt-2"
                  />
                </div>
                <div>
                  <FieldLabel>Instalment Duration</FieldLabel>
                  <SelectInput value={String(calcMonths)} onChange={(e) => setCalcMonths(Number(e.target.value))}>
                    <option value="6">6 Months</option>
                    <option value="12">12 Months</option>
                    <option value="18">18 Months</option>
                    <option value="24">24 Months</option>
                  </SelectInput>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={() => setEnquireProp(activeCalcProp)}>
                  Request This Payment Plan
                </Button>
                <Link
                  to="/consultation"
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl border border-[rgba(47,107,255,0.22)] text-sm font-semibold text-[#0B1530] hover:bg-[#F3F6FC] hover:text-[#2F6BFF] transition-colors"
                >
                  Book Consultation
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#0B1530] text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#93C5FD]">Estimated Monthly Instalment</p>
              <p className="mt-2 text-3xl sm:text-4xl font-extrabold tabular-nums">
                {formatNaira(monthlyInstalment)}
                <span className="text-sm font-normal text-[#CBD5E1]"> / month</span>
              </p>

              <div className="mt-6 pt-6 border-t border-white/15 space-y-3 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">Property Price</span>
                  <span className="font-semibold">{formatNaira(activeCalcProp.price)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">Initial Deposit ({depositPct}%)</span>
                  <span className="font-semibold">{formatNaira(initialDeposit)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">Remaining Balance</span>
                  <span className="font-semibold">{formatNaira(remainingBalance)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CBD5E1]">Duration</span>
                  <span className="font-semibold">{calcMonths} Months</span>
                </div>
              </div>
              <p className="mt-5 pge-type-meta text-[#94A3B8]">
                Illustrative calculation only. Final payment terms are confirmed by management prior to allocation.
              </p>
            </div>
          </section>
        )}

        {/* Estate Phases Overview */}
        <section className="grid md:grid-cols-3 gap-5">
          {[
            { phase: 'Phase 1', desc: 'Flagship detached residences, semi-detached homes, and boutique garden apartments along the main boulevard.' },
            { phase: 'Phase 2', desc: 'Balanced family terrace units, serviced 600 sqm residential plots, and commercial frontage parcels.' },
            { phase: 'Phase 3', desc: 'Expanding green corridor featuring accessible plot sizes, off-plan apartments, and long-term investment land.' },
          ].map((item) => (
            <div key={item.phase} className="pge-card p-6 flex flex-col justify-between">
              <div>
                <StatusText status={item.phase} />
                <h3 className="mt-3 pge-type-card text-[#0B1530]">Pinnacle {item.phase}</h3>
                <p className="mt-2 pge-type-body text-[#667085]">{item.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPhase(item.phase as 'Phase 1' | 'Phase 2' | 'Phase 3');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="mt-5 text-left text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
              >
                Filter {item.phase} listings →
              </button>
            </div>
          ))}
        </section>
      </div>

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
