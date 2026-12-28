import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bath, BedDouble, Calculator, MapPin, Maximize2, Search, SlidersHorizontal } from 'lucide-react';
import { CustomerLayout } from '../components/PortalLayout.tsx';
import { Button, EmptyState, FieldLabel, Modal, SafeImage, SelectInput, StatusText, TextInput } from '../components/ui.tsx';
import { PurchaseEnquiryWizard, RentalEnquiryForm } from '../components/EnquiryWizard.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatNaira, type PropertyRecord, type PublicConfigResponse } from '../shared/types.ts';

const BANNER_IMG = '/src/assets/images/prop_detached_duplex_1798451445249.jpg';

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
      {/* Compact Property Hero Banner */}
      <section className="relative bg-[#064E3B] text-white overflow-hidden">
        <img
          src={BANNER_IMG}
          alt="Pinnacle Garden Estate homes"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#064E3B]/95 via-[#064E3B]/80 to-[#064E3B]/45"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <p className="text-xs font-semibold text-[#6EE7B7] mb-2">Customer Property Portal</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight max-w-2xl">
            Explore Our Properties in Ikeja, Lagos
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#D1FAE5]/90 max-w-xl leading-relaxed">
            Browse residential homes, serviced land, annual rentals, and investment opportunities across Phase 1, Phase 2, and Phase 3. No registration required.
          </p>

          {/* Search bar querying live backend */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchProperties();
            }}
            className="mt-7 max-w-3xl bg-white rounded-2xl p-2 flex flex-col sm:flex-row gap-2 shadow-xl shadow-black/15"
          >
            <div className="flex-1 flex items-center gap-2.5 px-3">
              <Search className="w-4 h-4 text-[#64748B] shrink-0" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by title, phase, type or reference..."
                className="w-full py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#064E3B] hover:bg-[#F0FDF4] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters
              </button>
              <Button type="submit" size="md">
                Search
              </Button>
            </div>
          </form>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {/* Demo record transparency note */}
        <div className="rounded-xl bg-[#F0FDF4] border border-[#10B981]/25 px-4 py-3 text-xs text-[#064E3B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            {config?.demoDataNotice ||
              'Demonstration records are shown for preview purposes. Replace sample inventory with verified Pinnacle Garden Estate listings inside the CEO portal.'}
          </span>
          <span className="font-mono font-medium shrink-0">{properties.length} listing{properties.length === 1 ? '' : 's'}</span>
        </div>

        {/* Category segmented controls + advanced filters */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-[#E2E8F0] overflow-x-auto max-w-full">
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
                      active ? 'bg-[#064E3B] text-white' : 'text-[#475569] hover:text-[#064E3B]'
                    }`}
                  >
                    {tab === 'All' ? 'All Properties' : tab === 'Sale' ? 'Houses for Sale' : tab === 'Rent' ? 'For Rent' : tab}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {(['All', 'Phase 1', 'Phase 2', 'Phase 3'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPhase(p)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    phase === p
                      ? 'border-[#047857] bg-[#D1FAE5] text-[#064E3B]'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#047857]/40'
                  }`}
                >
                  {p === 'All' ? 'All Phases' : p}
                </button>
              ))}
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
              <div key={i} className="rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden animate-pulse">
                <div className="aspect-[4/3] bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                  <div className="h-6 bg-slate-200 rounded w-2/5" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-6 text-sm text-red-700">
            {error}
          </div>
        ) : properties.length === 0 ? (
          <EmptyState
            title="No matching properties found"
            description="Adjust your search keyword, phase, category, or price filter to view available demonstration listings."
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
                className="group rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-1 hover:shadow-lg hover:shadow-[#064E3B]/8"
              >
                <Link to={`/properties/${prop.id}`} className="relative aspect-[4/3] overflow-hidden bg-slate-100 block">
                  <SafeImage
                    src={prop.images[0]}
                    alt={prop.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </Link>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#64748B] mb-1.5">
                    <span>{prop.listingType} · {prop.phase}</span>
                    {prop.isDemoRecord && <span className="text-[11px] text-amber-700 font-medium">Demo</span>}
                  </div>

                  <Link to={`/properties/${prop.id}`} className="text-base font-bold text-[#0F172A] hover:text-[#047857] transition-colors line-clamp-1">
                    {prop.title}
                  </Link>

                  <p className="mt-1 flex items-center gap-1 text-xs text-[#64748B]">
                    <MapPin className="w-3.5 h-3.5 text-[#047857] shrink-0" />
                    <span className="truncate">{prop.location}</span>
                  </p>

                  <p className="mt-3 text-xl font-extrabold text-[#064E3B] tabular-nums tracking-tight">
                    {formatNaira(prop.price)}
                    {prop.pricePeriod === 'per year' && <span className="text-xs font-medium text-[#64748B]"> / year</span>}
                  </p>

                  <div className="mt-3 pt-3 border-t border-[#F1F5F9] flex items-center gap-4 text-xs text-[#475569] tabular-nums">
                    {prop.bedrooms != null && (
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="w-3.5 h-3.5 text-[#64748B]" />
                        {prop.bedrooms} Bed
                      </span>
                    )}
                    {prop.bathrooms != null && (
                      <span className="inline-flex items-center gap-1">
                        <Bath className="w-3.5 h-3.5 text-[#64748B]" />
                        {prop.bathrooms} Bath
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" />
                      {prop.plotSizeSqm} m²
                    </span>
                  </div>

                  <div className="mt-auto pt-4 flex items-center gap-2">
                    <Link
                      to={`/properties/${prop.id}`}
                      className="flex-1 inline-flex items-center justify-center px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] hover:border-[#047857] hover:text-[#064E3B] transition-colors"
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
          <section className="rounded-3xl bg-white border border-[#E2E8F0] overflow-hidden grid lg:grid-cols-12">
            <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#047857] mb-2">
                <Calculator className="w-4 h-4" />
                Buy Land Now · Payment Plan Estimator
              </div>
              <h2 className="text-2xl font-bold text-[#0F172A]">Estimate Your Instalment Schedule</h2>
              <p className="mt-2 text-sm text-[#64748B] max-w-xl">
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
                    className="w-full accent-[#047857] mt-2"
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
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm font-medium text-[#0F172A] hover:bg-[#F0FDF4]"
                >
                  Book Consultation
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#064E3B] text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#6EE7B7]">Estimated Equal Monthly Instalment</p>
              <p className="mt-2 text-3xl sm:text-4xl font-extrabold tabular-nums">
                {formatNaira(monthlyInstalment)}
                <span className="text-sm font-normal text-[#D1FAE5]/80"> / month</span>
              </p>

              <div className="mt-6 pt-6 border-t border-white/15 space-y-3 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#D1FAE5]/80">Property Price</span>
                  <span className="font-semibold">{formatNaira(activeCalcProp.price)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#D1FAE5]/80">Initial Deposit ({depositPct}%)</span>
                  <span className="font-semibold">{formatNaira(initialDeposit)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#D1FAE5]/80">Remaining Balance</span>
                  <span className="font-semibold">{formatNaira(remainingBalance)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#D1FAE5]/80">Duration</span>
                  <span className="font-semibold">{calcMonths} Months</span>
                </div>
              </div>
              <p className="mt-5 text-[11px] text-[#D1FAE5]/70">
                Illustrative calculation: Remaining Balance = Price − Deposit; Monthly Instalment = Balance ÷ Months. No live payment is charged here.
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
            <div key={item.phase} className="rounded-2xl bg-white border border-[#E2E8F0] p-6 flex flex-col justify-between">
              <div>
                <StatusText status={item.phase} />
                <h3 className="mt-3 text-lg font-bold text-[#0F172A]">Pinnacle {item.phase}</h3>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed">{item.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPhase(item.phase as 'Phase 1' | 'Phase 2' | 'Phase 3');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="mt-5 text-left text-xs font-semibold text-[#047857] hover:underline cursor-pointer"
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
