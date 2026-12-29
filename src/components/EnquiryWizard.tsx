import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { Button, FieldLabel, SelectInput, TextAreaInput, TextInput } from './ui.tsx';
import { apiRequest } from '../lib/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  BEDROOM_OPTIONS,
  ESTATE_PHASE_OPTIONS,
  findMatchingBudgetLabel,
  getBudgetOptionsForCategory,
  getPropertyTypeOptions,
  getTodayIso,
  LAND_SIZE_OPTIONS,
  LOCATION_OPTIONS,
  matchHouseTypeOption,
  OCCUPANT_OPTIONS,
  OCCUPATION_OPTIONS,
  parseBudgetRange,
  RENTAL_BUDGET_OPTIONS,
  RENTAL_DURATION_OPTIONS,
} from '../shared/formOptions.ts';
import {
  type EstatePhase,
  type EstateSettings,
  type PaymentPlanRecord,
  type PropertyRecord,
} from '../shared/types.ts';

const SOURCES = ['Website', 'Facebook', 'Instagram', 'Google', 'Referral', 'WhatsApp', 'Walk-in', 'Other'] as const;

export function PurchaseEnquiryWizard({
  property,
  settings,
  paymentPlans,
  onSuccess,
}: {
  property?: PropertyRecord | null;
  settings?: EstateSettings | null;
  paymentPlans?: PaymentPlanRecord[];
  onSuccess?: (ref: string) => void;
}) {
  const { notify } = useToast();
  const today = getTodayIso();
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [error, setError] = useState('');

  const initialCategory = property?.category || 'House';
  const initialBudgetOptions = getBudgetOptionsForCategory(initialCategory);
  const initialPlotLabel = property ? `${property.plotSizeSqm} sqm` : '';

  // Step 1
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [preferredContactMethod, setPreferredContactMethod] = useState<'Phone' | 'WhatsApp' | 'Email' | 'In-Person'>('Phone');
  const [address, setAddress] = useState('');
  const [occupation, setOccupation] = useState('');
  const [customerType, setCustomerType] = useState<'Individual' | 'Company' | 'Investor'>('Individual');

  // Step 2
  const [propertyCategory, setPropertyCategory] = useState<string>(initialCategory);
  const [propertyType, setPropertyType] = useState<string>(matchHouseTypeOption(property?.propertyType, initialCategory));

  // Step 3
  const [phase, setPhase] = useState<EstatePhase>(property?.phase || ('' as EstatePhase));
  const [preferredLocation, setPreferredLocation] = useState(
    property?.location && LOCATION_OPTIONS.some((l) => l === property.location) ? property.location : 'Ikeja, Lagos'
  );
  const [propertyRef, setPropertyRef] = useState(property?.referenceCode || '');
  const [plotSize, setPlotSize] = useState(
    LAND_SIZE_OPTIONS.some((s) => s === initialPlotLabel) ? initialPlotLabel : ''
  );
  const [bedrooms, setBedrooms] = useState<string>(property?.bedrooms != null ? String(Math.min(6, property.bedrooms)) : '');

  // Step 4 — single budget range dropdown
  const [budgetRange, setBudgetRange] = useState<string>(
    property ? findMatchingBudgetLabel(property.price, initialBudgetOptions) : ''
  );

  // Step 5
  const [paymentPreference, setPaymentPreference] = useState('Full Payment');
  const [initialDeposit, setInitialDeposit] = useState<string>(property ? String(Math.round(property.price * 0.3)) : '');
  const [durationMonths, setDurationMonths] = useState('12');
  const [frequency, setFrequency] = useState<'Monthly' | 'Quarterly' | 'Other'>('Monthly');
  const [additionalPaymentInfo, setAdditionalPaymentInfo] = useState('');

  // Step 6
  const [purpose, setPurpose] = useState('Primary Residence');
  const [preferredInspectionDate, setPreferredInspectionDate] = useState('');
  const [preferredInspectionTime, setPreferredInspectionTime] = useState('10:00');
  const [notes, setNotes] = useState('');
  const [source, setSource] = useState<(typeof SOURCES)[number]>('Website');

  // Step 7
  const [consent, setConsent] = useState(false);

  const typeOptions = useMemo(() => getPropertyTypeOptions(propertyCategory), [propertyCategory]);
  const budgetOptions = useMemo(() => getBudgetOptionsForCategory(propertyCategory), [propertyCategory]);
  const selectedBudgetObj = useMemo(
    () => parseBudgetRange(budgetRange, budgetOptions),
    [budgetRange, budgetOptions]
  );

  const approvedPlanNames = useMemo(
    () => (paymentPlans || []).filter((p) => p.approved).map((p) => p.name),
    [paymentPlans]
  );

  const nextStep = () => {
    setError('');
    if (step === 1) {
      if (!fullName.trim() || phone.trim().length < 7) {
        setError('Full name and a valid phone number are required.');
        return;
      }
    }
    if (step === 2 && !propertyType) {
      setError('Please select a property type to continue.');
      return;
    }
    if (step === 4 && !budgetRange) {
      setError('Please select your budget range.');
      return;
    }
    if (step === 6 && preferredInspectionDate && preferredInspectionDate < today) {
      setError('Please choose today or a future date for your inspection.');
      return;
    }
    setStep((s) => Math.min(7, s + 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!consent) {
      setError('Please confirm consent to be contacted about this enquiry.');
      return;
    }
    if (preferredInspectionDate && preferredInspectionDate < today) {
      setError('Inspection date cannot be in the past.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        enquiryType: propertyCategory === 'Land' ? 'Land' : 'Purchase',
        fullName,
        phone,
        whatsapp,
        email,
        preferredContactMethod,
        address,
        occupation,
        customerType,
        propertyCategory,
        propertyType: propertyType || propertyCategory,
        phase: phase || 'Other',
        preferredLocation,
        propertyId: property?.id ?? null,
        propertyRef,
        plotSize,
        bedrooms: bedrooms ? Number(bedrooms) : null,
        minBudget: selectedBudgetObj ? selectedBudgetObj.min : null,
        maxBudget: selectedBudgetObj ? selectedBudgetObj.max : null,
        paymentPreference,
        instalmentDetails:
          paymentPreference === 'Instalment Payment' || paymentPreference === 'Initial Deposit + Balance'
            ? {
                initialDeposit: initialDeposit ? Number(initialDeposit) : undefined,
                durationMonths: durationMonths ? Number(durationMonths) : undefined,
                frequency,
                additionalInfo: additionalPaymentInfo,
              }
            : undefined,
        purpose,
        preferredInspectionDate,
        preferredInspectionTime,
        notes: [
          budgetRange ? `Budget Range: ${budgetRange}` : '',
          notes.trim(),
        ]
          .filter(Boolean)
          .join('\n'),
        source,
        consentAccepted: true,
      };
      const res = await apiRequest<{ ok: boolean; enquiryRef: string }>('/api/public/enquiries', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSubmittedRef(res.enquiryRef);
      notify(`Enquiry submitted! Ref: ${res.enquiryRef}`, 'success');
      onSuccess?.(res.enquiryRef);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRef) {
    const waNum = (settings?.whatsappNumber || '2348000000000').replace(/\D/g, '');
    const waUrl = `https://wa.me/${waNum}?text=${encodeURIComponent(
      `Hello Pinnacle Garden Estate, my enquiry reference is ${submittedRef}. I enquired about ${property?.title || propertyType || propertyCategory}.`
    )}`;
    return (
      <div className="rounded-2xl bg-[#F3F6FC] border border-[#2F6BFF]/30 p-6 text-center">
        <div className="w-12 h-12 rounded-full bg-[#EBF1FF] text-[#2F6BFF] flex items-center justify-center mx-auto mb-3">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-[#0B1530]">Property Enquiry Saved</h3>
        <p className="mt-1 text-sm text-[#334155]">
          Your reference number is{' '}
          <span className="font-mono font-semibold text-[#0B1530]">{submittedRef}</span>.
        </p>
        <p className="mt-2 text-xs text-[#64748B]">
          Our team has received your enquiry in the CRM pipeline and will reach out via {preferredContactMethod}. Any requested inspection date remains pending confirmation.
        </p>
        <div className="mt-5 flex flex-col sm:flex-row gap-3 justify-center">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1530] text-white text-sm font-semibold hover:bg-[#2F6BFF]"
          >
            <MessageCircle className="w-4 h-4" />
            Continue on WhatsApp
          </a>
          <Button variant="outline" onClick={() => { setSubmittedRef(null); setStep(1); setConsent(false); }}>
            Submit Another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Progress rail */}
      <div>
        <div className="flex items-center justify-between text-xs font-medium text-[#64748B] mb-2">
          <span>Step {step} of 7</span>
          <span>
            {['Customer Info', 'Property Interest', 'Estate Details', 'Budget', 'Payment Plan', 'Preferences', 'Confirm'][step - 1]}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
          <div
            className="h-full bg-[#2F6BFF] transition-all duration-200"
            style={{ width: `${(step / 7) * 100}%` }}
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {step === 1 && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel required>Full Name</FieldLabel>
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter your full name" required />
          </div>
          <div>
            <FieldLabel required>Phone Number</FieldLabel>
            <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+234 800 000 0000" required />
          </div>
          <div>
            <FieldLabel>WhatsApp Number</FieldLabel>
            <TextInput value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="Same as phone if blank" />
          </div>
          <div>
            <FieldLabel>Email Address</FieldLabel>
            <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <div>
            <FieldLabel>Preferred Contact Method</FieldLabel>
            <SelectInput value={preferredContactMethod} onChange={(e) => setPreferredContactMethod(e.target.value as typeof preferredContactMethod)}>
              <option>Phone</option>
              <option>WhatsApp</option>
              <option>Email</option>
              <option>In-Person</option>
            </SelectInput>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Residential Address</FieldLabel>
            <TextInput value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, city, state" />
          </div>
          <div>
            <FieldLabel>Occupation</FieldLabel>
            <SelectInput value={occupation} onChange={(e) => setOccupation(e.target.value)}>
              <option value="">Select occupation</option>
              {OCCUPATION_OPTIONS.map((occ) => (
                <option key={occ} value={occ}>{occ}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Customer Type</FieldLabel>
            <SelectInput value={customerType} onChange={(e) => setCustomerType(e.target.value as typeof customerType)}>
              <option>Individual</option>
              <option>Company</option>
              <option>Investor</option>
            </SelectInput>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Property Category</FieldLabel>
            <SelectInput
              value={propertyCategory}
              onChange={(e) => {
                const next = e.target.value;
                setPropertyCategory(next);
                setPropertyType('');
                setBudgetRange('');
                if (next === 'Land') setBedrooms('');
              }}
            >
              <option value="House">House</option>
              <option value="Land">Land</option>
              <option value="Apartment">Apartment</option>
              <option value="Commercial">Commercial Property</option>
              <option value="Other">Other</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel required>Property Type</FieldLabel>
            <SelectInput value={propertyType} onChange={(e) => setPropertyType(e.target.value)} required>
              <option value="">Select property type</option>
              {typeOptions.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </SelectInput>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel>Estate Phase</FieldLabel>
            <SelectInput value={phase} onChange={(e) => setPhase(e.target.value as EstatePhase)}>
              <option value="">Select estate phase</option>
              {ESTATE_PHASE_OPTIONS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Preferred Location</FieldLabel>
            <SelectInput value={preferredLocation} onChange={(e) => setPreferredLocation(e.target.value)}>
              {LOCATION_OPTIONS.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Property Reference</FieldLabel>
            <TextInput value={propertyRef} onChange={(e) => setPropertyRef(e.target.value)} placeholder="Optional e.g. PGE-P1-HD01" />
          </div>
          <div>
            <FieldLabel>{propertyCategory === 'Land' ? 'Land Size' : 'Plot Size'}</FieldLabel>
            <SelectInput value={plotSize} onChange={(e) => setPlotSize(e.target.value)}>
              <option value="">Select land size</option>
              {LAND_SIZE_OPTIONS.map((sz) => (
                <option key={sz} value={sz}>{sz}</option>
              ))}
            </SelectInput>
          </div>
          {(propertyCategory === 'House' || propertyCategory === 'Apartment') && (
            <div>
              <FieldLabel>Number of Bedrooms</FieldLabel>
              <SelectInput value={bedrooms} onChange={(e) => setBedrooms(e.target.value)}>
                <option value="">Select bedrooms</option>
                {BEDROOM_OPTIONS.map((b) => (
                  <option key={b.value} value={b.value}>{b.label}</option>
                ))}
              </SelectInput>
            </div>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-3">
          <div>
            <FieldLabel required>Budget Range</FieldLabel>
            <SelectInput value={budgetRange} onChange={(e) => setBudgetRange(e.target.value)} required>
              <option value="">Select your budget range</option>
              {budgetOptions.map((r) => (
                <option key={r.label} value={r.label}>
                  {r.label}
                </option>
              ))}
            </SelectInput>
            <p className="mt-1.5 text-xs text-[#64748B]">
              {propertyCategory === 'Land'
                ? 'Showing standard serviced land budget bands for Pinnacle Garden Estate.'
                : 'Showing standard house and property budget bands for Pinnacle Garden Estate.'}
            </p>
          </div>
        </div>
      )}

      {step === 5 && (
        <div className="space-y-4">
          <div>
            <FieldLabel>Payment Preference</FieldLabel>
            <SelectInput value={paymentPreference} onChange={(e) => setPaymentPreference(e.target.value)}>
              <option>Full Payment</option>
              <option>Initial Deposit + Balance</option>
              <option>Instalment Payment</option>
              <option>Pay Now</option>
              <option>Request Payment Plan</option>
              <option>Not Sure</option>
            </SelectInput>
            <p className="mt-1.5 text-[11px] text-[#64748B]">
              Availability of instalment plans is subject to official approval by management.
              {approvedPlanNames.length > 0 && ` Currently configured: ${approvedPlanNames.join(', ')}.`}
            </p>
          </div>
          {(paymentPreference === 'Instalment Payment' || paymentPreference === 'Initial Deposit + Balance') && (
            <div className="grid sm:grid-cols-2 gap-4 rounded-xl bg-[#F3F6FC] p-4 border border-[#EBF1FF]">
              <div>
                <FieldLabel>Preferred Initial Deposit (₦)</FieldLabel>
                <TextInput type="number" min={0} value={initialDeposit} onChange={(e) => setInitialDeposit(e.target.value)} />
              </div>
              <div>
                <FieldLabel>Desired Duration</FieldLabel>
                <SelectInput value={durationMonths} onChange={(e) => setDurationMonths(e.target.value)}>
                  <option value="6">6 Months</option>
                  <option value="12">12 Months</option>
                  <option value="18">18 Months</option>
                  <option value="24">24 Months</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Payment Frequency</FieldLabel>
                <SelectInput value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
                  <option>Monthly</option>
                  <option>Quarterly</option>
                  <option>Other</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Additional Payment Notes</FieldLabel>
                <TextInput value={additionalPaymentInfo} onChange={(e) => setAdditionalPaymentInfo(e.target.value)} placeholder="Optional" />
              </div>
            </div>
          )}
        </div>
      )}

      {step === 6 && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel>Purpose of Purchase</FieldLabel>
            <SelectInput value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              <option>Primary Residence</option>
              <option>Investment / Capital Growth</option>
              <option>Commercial Development</option>
              <option>Family / Future Build</option>
              <option>Other</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel>How did you hear about us?</FieldLabel>
            <SelectInput value={source} onChange={(e) => setSource(e.target.value as (typeof SOURCES)[number])}>
              {SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Preferred Inspection Date (Optional)</FieldLabel>
            <TextInput
              type="date"
              min={today}
              value={preferredInspectionDate}
              onChange={(e) => setPreferredInspectionDate(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel>Preferred Time</FieldLabel>
            <TextInput type="time" value={preferredInspectionTime} onChange={(e) => setPreferredInspectionTime(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Additional Notes</FieldLabel>
            <TextAreaInput rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any specific questions or requirements..." />
          </div>
        </div>
      )}

      {step === 7 && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#F3F6FC] border border-[#E2E8F0] p-4 text-sm space-y-2">
            <div className="flex justify-between gap-4"><span className="text-[#64748B]">Applicant</span><span className="font-medium text-right">{fullName} · {phone}</span></div>
            <div className="flex justify-between gap-4"><span className="text-[#64748B]">Interest</span><span className="font-medium text-right">{propertyCategory} — {propertyType || '—'} ({phase || 'Other'})</span></div>
            {plotSize && <div className="flex justify-between gap-4"><span className="text-[#64748B]">Size</span><span className="font-medium text-right">{plotSize}</span></div>}
            <div className="flex justify-between gap-4"><span className="text-[#64748B]">Budget</span><span className="font-medium text-right tabular-nums">{budgetRange || '—'}</span></div>
            <div className="flex justify-between gap-4"><span className="text-[#64748B]">Payment Plan</span><span className="font-medium text-right">{paymentPreference}</span></div>
            {preferredInspectionDate && (
              <div className="flex justify-between gap-4"><span className="text-[#64748B]">Requested Inspection</span><span className="font-medium text-right">{preferredInspectionDate} · {preferredInspectionTime} (pending review)</span></div>
            )}
          </div>
          <label className="flex items-start gap-3 text-xs text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[#2F6BFF] w-4 h-4 rounded"
            />
            <span>
              I consent to Pinnacle Garden Estate contacting me via phone, WhatsApp, or email regarding this enquiry. I understand submitted details are saved to the estate CRM for follow-up.
            </span>
          </label>
        </div>
      )}

      <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0]">
        <Button type="button" variant="ghost" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
          <ChevronLeft className="w-4 h-4" />
          Back
        </Button>
        {step < 7 ? (
          <Button type="button" onClick={nextStep}>
            Next Step
            <ChevronRight className="w-4 h-4" />
          </Button>
        ) : (
          <Button type="submit" disabled={submitting || !consent}>
            {submitting ? 'Submitting...' : 'Submit Property Enquiry'}
          </Button>
        )}
      </div>
    </form>
  );
}

export function RentalEnquiryForm({
  property,
  rentalDurations,
  onSuccess,
}: {
  property?: PropertyRecord | null;
  rentalDurations?: string[];
  onSuccess?: (ref: string) => void;
}) {
  const { notify } = useToast();
  const today = getTodayIso();
  const [submitting, setSubmitting] = useState(false);
  const [ref, setRef] = useState<string | null>(null);
  const [error, setError] = useState('');

  const durationChoices = useMemo(() => {
    const base = [...RENTAL_DURATION_OPTIONS];
    if (rentalDurations && rentalDurations.length > 0) {
      rentalDurations.forEach((d) => {
        if (!base.includes(d as (typeof RENTAL_DURATION_OPTIONS)[number])) base.splice(base.length - 1, 0, d as (typeof RENTAL_DURATION_OPTIONS)[number]);
      });
    }
    return base;
  }, [rentalDurations]);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [preferredContactMethod, setPreferredContactMethod] = useState<'Phone' | 'WhatsApp' | 'Email' | 'In-Person'>('Phone');
  const [phase, setPhase] = useState<EstatePhase>(property?.phase || ('' as EstatePhase));
  const [bedrooms, setBedrooms] = useState(property?.bedrooms != null ? String(Math.min(6, property.bedrooms)) : '');
  const [budgetRange, setBudgetRange] = useState(
    property ? findMatchingBudgetLabel(property.price, RENTAL_BUDGET_OPTIONS) : ''
  );
  const [moveInDate, setMoveInDate] = useState('');
  const [rentalDuration, setRentalDuration] = useState('');
  const [occupation, setOccupation] = useState('');
  const [occupants, setOccupants] = useState('');
  const [purpose, setPurpose] = useState('Residential');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!consent) {
      setError('Please consent to be contacted regarding this rental request.');
      return;
    }
    if (moveInDate && moveInDate < today) {
      setError('Preferred move-in date cannot be in the past.');
      return;
    }
    const parsedBudget = parseBudgetRange(budgetRange, RENTAL_BUDGET_OPTIONS);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; enquiryRef: string }>('/api/public/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          enquiryType: 'Rental',
          fullName,
          phone,
          whatsapp,
          email,
          preferredContactMethod,
          occupation,
          propertyCategory: 'Rental',
          propertyType: property?.propertyType || 'Apartment',
          phase: phase || 'Other',
          preferredLocation: property?.location || 'Ikeja, Lagos',
          propertyId: property?.id ?? null,
          propertyRef: property?.referenceCode || '',
          bedrooms: bedrooms ? Number(bedrooms) : null,
          minBudget: parsedBudget ? parsedBudget.min : null,
          maxBudget: parsedBudget ? parsedBudget.max : null,
          rentalMoveInDate: moveInDate,
          rentalDuration: rentalDuration || '1 Year',
          occupants: occupants ? Number(occupants) : null,
          purpose,
          notes: [budgetRange ? `Annual Budget: ${budgetRange}` : '', notes.trim()].filter(Boolean).join('\n'),
          source: 'Website',
          consentAccepted: true,
        }),
      });
      setRef(res.enquiryRef);
      notify(`Rental enquiry sent! Ref: ${res.enquiryRef}`, 'success');
      onSuccess?.(res.enquiryRef);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit rental enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (ref) {
    return (
      <div className="rounded-2xl bg-[#F3F6FC] border border-[#2F6BFF]/30 p-6 text-center">
        <CheckCircle2 className="w-8 h-8 text-[#2F6BFF] mx-auto mb-2" />
        <h3 className="text-base font-bold text-[#0B1530]">Rental Enquiry Submitted</h3>
        <p className="mt-1 text-sm text-[#334155]">Reference: <span className="font-mono font-semibold">{ref}</span></p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">{error}</div>}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2"><FieldLabel required>Full Name</FieldLabel><TextInput required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter your full name" /></div>
        <div><FieldLabel required>Phone</FieldLabel><TextInput required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+234 800 000 0000" /></div>
        <div><FieldLabel>WhatsApp</FieldLabel><TextInput value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="Same as phone if blank" /></div>
        <div><FieldLabel>Email</FieldLabel><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></div>
        <div>
          <FieldLabel>Contact Method</FieldLabel>
          <SelectInput value={preferredContactMethod} onChange={(e) => setPreferredContactMethod(e.target.value as typeof preferredContactMethod)}>
            <option>Phone</option><option>WhatsApp</option><option>Email</option><option>In-Person</option>
          </SelectInput>
        </div>
        <div>
          <FieldLabel>Estate Phase</FieldLabel>
          <SelectInput value={phase} onChange={(e) => setPhase(e.target.value as EstatePhase)}>
            <option value="">Select estate phase</option>
            {ESTATE_PHASE_OPTIONS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </SelectInput>
        </div>
        <div>
          <FieldLabel required>Annual Budget</FieldLabel>
          <SelectInput value={budgetRange} onChange={(e) => setBudgetRange(e.target.value)} required>
            <option value="">Select your budget range</option>
            {RENTAL_BUDGET_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.label}>{opt.label}</option>
            ))}
          </SelectInput>
        </div>
        <div>
          <FieldLabel>Bedrooms</FieldLabel>
          <SelectInput value={bedrooms} onChange={(e) => setBedrooms(e.target.value)}>
            <option value="">Select bedrooms</option>
            {BEDROOM_OPTIONS.map((b) => (
              <option key={b.value} value={b.value}>{b.label}</option>
            ))}
          </SelectInput>
        </div>
        <div>
          <FieldLabel>Preferred Move-in Date</FieldLabel>
          <TextInput type="date" min={today} value={moveInDate} onChange={(e) => setMoveInDate(e.target.value)} />
        </div>
        <div>
          <FieldLabel required>Rental Duration</FieldLabel>
          <SelectInput value={rentalDuration} onChange={(e) => setRentalDuration(e.target.value)} required>
            <option value="">Select rental duration</option>
            {durationChoices.map((d) => <option key={d} value={d}>{d}</option>)}
          </SelectInput>
        </div>
        <div>
          <FieldLabel>Number of Occupants</FieldLabel>
          <SelectInput value={occupants} onChange={(e) => setOccupants(e.target.value)}>
            <option value="">Select occupants</option>
            {OCCUPANT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </SelectInput>
        </div>
        <div>
          <FieldLabel>Occupation Category</FieldLabel>
          <SelectInput value={occupation} onChange={(e) => setOccupation(e.target.value)}>
            <option value="">Select occupation</option>
            {OCCUPATION_OPTIONS.map((occ) => (
              <option key={occ} value={occ}>{occ}</option>
            ))}
          </SelectInput>
        </div>
        <div><FieldLabel>Purpose</FieldLabel><SelectInput value={purpose} onChange={(e) => setPurpose(e.target.value)}><option>Residential</option><option>Corporate Lease</option><option>Other</option></SelectInput></div>
        <div className="sm:col-span-2"><FieldLabel>Additional Notes</FieldLabel><TextAreaInput rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      <label className="flex items-start gap-2.5 text-xs text-[#334155]">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#2F6BFF] w-4 h-4" />
        <span>I consent to Pinnacle Garden Estate contacting me about this rental enquiry.</span>
      </label>
      <Button type="submit" disabled={submitting} className="w-full">
        {submitting ? 'Submitting...' : 'Submit Rental Enquiry'}
      </Button>
    </form>
  );
}
