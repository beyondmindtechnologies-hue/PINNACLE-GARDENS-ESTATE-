import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Info, TrendingUp } from 'lucide-react';
import { CustomerLayout } from '../components/PortalLayout.tsx';
import { Button, FieldLabel, SelectInput, StatusText, TextAreaInput, TextInput } from '../components/ui.tsx';
import { apiRequest } from '../lib/api.ts';
import { fetchPublicConfig } from '../lib/publicConfigCache.ts';
import { useToast } from '../context/ToastContext.tsx';
import { formatNaira, type InvestmentPlanRecord, type PublicConfigResponse } from '../shared/types.ts';

const HERO_IMG_JPG = '/src/assets/images/prop_executive_interior_1798451447188.jpg';
const HERO_IMG_WEBP = '/src/assets/images/prop_executive_interior_1798451447188.webp';

export function InvestmentPage() {
  const { notify } = useToast();
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [amount, setAmount] = useState(10000000);
  const [durationMonths, setDurationMonths] = useState(12);
  const [ratePercent, setRatePercent] = useState(10);
  const [model, setModel] = useState<'compound_annual' | 'fixed_return'>('compound_annual');

  // Enquiry form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [paymentPreference, setPaymentPreference] = useState('Initial Deposit + Balance');
  const [objective, setObjective] = useState('Capital Appreciation');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [enquiryRef, setEnquiryRef] = useState<string | null>(null);

  useEffect(() => {
    fetchPublicConfig()
      .then((res) => {
        setConfig(res);
        if (res.investments.length > 0) {
          const first = res.investments[0];
          setSelectedId(first.id);
          setAmount(first.minAmount);
          setDurationMonths(first.defaultDurationMonths);
          setRatePercent(first.illustrativeRatePercent);
          setModel(first.model);
        }
      })
      .catch(() => {});
  }, []);

  const selectedPlan: InvestmentPlanRecord | null = useMemo(
    () => config?.investments.find((i) => i.id === selectedId) || null,
    [config, selectedId]
  );

  // Exact mathematical formulas from specification Section 9
  const calculation = useMemo(() => {
    const safeAmount = Math.max(0, Number(amount) || 0);
    const years = Math.max(0, durationMonths / 12);
    const rate = Math.max(0, ratePercent / 100);

    if (model === 'compound_annual') {
      const totalValue = safeAmount * Math.pow(1 + rate, years);
      const gain = totalValue - safeAmount;
      const pct = safeAmount > 0 ? (gain / safeAmount) * 100 : 0;
      return { totalValue, gain, pct };
    }
    const gain = safeAmount * rate;
    const totalValue = safeAmount + gain;
    const pct = safeAmount > 0 ? (gain / safeAmount) * 100 : 0;
    return { totalValue, gain, pct };
  }, [amount, durationMonths, ratePercent, model]);

  const handlePlanSelect = (id: string) => {
    setSelectedId(id);
    const plan = config?.investments.find((i) => i.id === id);
    if (plan) {
      setDurationMonths(plan.defaultDurationMonths);
      setRatePercent(plan.illustrativeRatePercent);
      setModel(plan.model);
      if (amount < plan.minAmount) setAmount(plan.minAmount);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; enquiryRef: string }>('/api/public/investment-enquiries', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          phone,
          email,
          investmentId: selectedPlan?.id ?? null,
          investmentTitle: selectedPlan?.title || 'Custom Investment Planning Enquiry',
          amount: Number(amount),
          durationMonths: Number(durationMonths),
          ratePercent: Number(ratePercent),
          model,
          paymentPreference,
          objective,
          notes,
        }),
      });
      setEnquiryRef(res.enquiryRef);
      notify(`Investment enquiry saved (${res.enquiryRef}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit enquiry.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <CustomerLayout whatsappNumber={config?.settings.whatsappNumber}>
      {/* Hero */}
      <section className="relative bg-[#0B1530] text-white overflow-hidden">
        <picture className="absolute inset-0 block w-full h-full opacity-28" aria-hidden="true">
          <source srcSet={HERO_IMG_WEBP} type="image/webp" />
          <img
            src={HERO_IMG_JPG}
            alt="Pinnacle Gardens Estate interior"
            loading="eager"
            decoding="sync"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </picture>
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#0B1530]/94 via-[#0B1530]/82 to-[#0B1530]/50" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#93C5FD] mb-3">
              <TrendingUp className="w-4 h-4" />
              Investment Opportunities
            </p>
            <h1 className="pge-type-page text-white">
              Plan Smart. Invest With Confidence.
            </h1>
            <p className="mt-4 pge-type-body text-[#E2E8F0] max-w-lg">
              Explore structured planning scenarios across land appreciation and off-plan real estate in Ikeja, Lagos, then submit your requirements directly to our advisory desk.
            </p>
          </div>

          <div className="lg:col-span-6 rounded-2xl bg-white text-[#172033] p-6 sm:p-8 shadow-[0_24px_55px_-20px_rgba(11,21,48,0.5)] border border-white/60">
            <h2 className="text-lg font-bold text-[#0B1530] mb-5">Investment Calculator</h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <FieldLabel>Investment Option</FieldLabel>
                <SelectInput value={selectedId} onChange={(e) => handlePlanSelect(e.target.value)}>
                  {(config?.investments || []).map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.title}
                    </option>
                  ))}
                  {!config?.investments.length && <option value="">Illustrative Planning Model</option>}
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Investment Amount (₦)</FieldLabel>
                <TextInput
                  type="number"
                  min={100000}
                  step={500000}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                />
              </div>
              <div>
                <FieldLabel>Duration (Months)</FieldLabel>
                <SelectInput value={String(durationMonths)} onChange={(e) => setDurationMonths(Number(e.target.value))}>
                  <option value="6">6 Months</option>
                  <option value="12">12 Months</option>
                  <option value="18">18 Months</option>
                  <option value="24">24 Months</option>
                  <option value="36">36 Months</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Illustrative Rate (%)</FieldLabel>
                <TextInput
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={ratePercent}
                  onChange={(e) => setRatePercent(Number(e.target.value))}
                />
              </div>
              <div>
                <FieldLabel>Calculation Model</FieldLabel>
                <SelectInput value={model} onChange={(e) => setModel(e.target.value as typeof model)}>
                  <option value="compound_annual">Annual Appreciation</option>
                  <option value="fixed_return">Simple Fixed Return</option>
                </SelectInput>
              </div>
            </div>

            <div className="mt-6 rounded-xl bg-[#EBF1FF] border border-[#C7D7FE] p-5">
              <div className="flex items-end justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-xs font-semibold text-[#1E56E0]">Illustrative Projected Value</p>
                  <p className="mt-1 text-3xl font-extrabold text-[#0B1530] tabular-nums">
                    {formatNaira(Math.round(calculation.totalValue))}
                  </p>
                </div>
                <span className="text-sm font-bold text-[#2F6BFF] tabular-nums">
                  +{calculation.pct.toFixed(1)}%
                </span>
              </div>
              <div className="mt-4 pt-4 border-t border-[#2F6BFF]/18 grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div><span className="text-[#667085] block">Initial</span><span className="font-semibold text-[#0B1530]">{formatNaira(amount)}</span></div>
                <div><span className="text-[#667085] block">Est. Gain</span><span className="font-semibold text-[#1E56E0]">{formatNaira(Math.round(calculation.gain))}</span></div>
                <div><span className="text-[#667085] block">Duration</span><span className="font-semibold text-[#0B1530]">{durationMonths} mos</span></div>
              </div>
            </div>

            <p className="mt-4 flex items-start gap-2 pge-type-meta text-[#667085]">
              <Info className="w-4 h-4 shrink-0 text-[#2F6BFF] mt-0.5" />
              <span>All investment figures are illustrative planning estimates subject to official company terms. Returns are not guaranteed.</span>
            </p>
          </div>
        </div>
      </section>

      {/* Plans + Enquiry Form */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 space-y-5">
          <h2 className="pge-type-section text-[#0B1530]">Available Investment Options</h2>
          <p className="pge-type-body text-[#667085]">
            Explore structured real estate investment tracks managed by Pinnacle Gardens Estate. Final terms are confirmed directly with our advisory team.
          </p>
          {(config?.investments || []).map((inv) => (
            <div
              key={inv.id}
              onClick={() => handlePlanSelect(inv.id)}
              className={`pge-card p-5 transition-all cursor-pointer ${
                selectedId === inv.id ? 'border-[#2F6BFF] ring-2 ring-[#2F6BFF]/18' : 'hover:border-[#2F6BFF]/45'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-[#667085]">{inv.phase}</span>
                <StatusText status={inv.approved ? 'Approved' : 'Under Review'} />
              </div>
              <h3 className="text-base font-bold text-[#0B1530]">{inv.title}</h3>
              <p className="mt-1.5 text-sm text-[#667085]">{inv.summary}</p>
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#344054] tabular-nums">
                <span>Min: <strong>{formatNaira(inv.minAmount)}</strong></span>
                <span>Default: <strong>{inv.defaultDurationMonths} months</strong></span>
                <span>Target Rate: <strong>{inv.illustrativeRatePercent}%</strong></span>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-6">
          <div className="pge-card p-6 sm:p-8">
            <h2 className="pge-type-section text-[#0B1530]">Submit Investment Enquiry</h2>
            <p className="mt-1 pge-type-body text-[#667085]">
              Submit your investment goals and our advisory desk will follow up with available allocations.
            </p>

            {enquiryRef ? (
              <div className="mt-6 rounded-xl bg-[#EBF1FF] border border-[#C7D7FE] p-6 text-center">
                <CheckCircle2 className="w-9 h-9 text-[#2F6BFF] mx-auto mb-2" />
                <h3 className="text-base font-bold text-[#0B1530]">Investment Enquiry Recorded</h3>
                <p className="mt-1 text-sm">Reference: <span className="font-mono font-semibold">{enquiryRef}</span></p>
                <Button variant="outline" className="mt-4" onClick={() => setEnquiryRef(null)}>Submit Another</Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2"><FieldLabel required>Full Name</FieldLabel><TextInput required value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
                  <div><FieldLabel required>Phone Number</FieldLabel><TextInput required value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                  <div><FieldLabel required>Email Address</FieldLabel><TextInput type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
                  <div>
                    <FieldLabel>Payment Preference</FieldLabel>
                    <SelectInput value={paymentPreference} onChange={(e) => setPaymentPreference(e.target.value)}>
                      <option>Outright</option>
                      <option>Initial Deposit + Balance</option>
                      <option>Instalment Request</option>
                    </SelectInput>
                  </div>
                  <div>
                    <FieldLabel>Investment Objective</FieldLabel>
                    <SelectInput value={objective} onChange={(e) => setObjective(e.target.value)}>
                      <option>Capital Appreciation</option>
                      <option>Rental Income</option>
                      <option>Co-Development</option>
                      <option>Land Banking</option>
                    </SelectInput>
                  </div>
                  <div className="sm:col-span-2"><FieldLabel>Additional Notes</FieldLabel><TextAreaInput rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
                </div>
                <Button type="submit" disabled={busy} className="w-full" size="lg">
                  {busy ? 'Submitting...' : 'Submit Investment Enquiry'}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </CustomerLayout>
  );
}
