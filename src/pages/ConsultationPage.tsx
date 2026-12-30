import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock } from 'lucide-react';
import { CustomerLayout } from '../components/PortalLayout.tsx';
import { Button, FieldLabel, SelectInput, TextAreaInput, TextInput } from '../components/ui.tsx';
import { apiRequest } from '../lib/api.ts';
import { fetchPublicConfig } from '../lib/publicConfigCache.ts';
import { useToast } from '../context/ToastContext.tsx';
import { CONSULTATION_TYPE_OPTIONS, getTodayIso } from '../shared/formOptions.ts';
import { formatNaira, type PublicConfigResponse } from '../shared/types.ts';

export function ConsultationPage() {
  const { notify } = useToast();
  const today = getTodayIso();
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [consultationType, setConsultationType] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('11:00');
  const [preferredContactMethod, setPreferredContactMethod] = useState<'Phone' | 'WhatsApp' | 'Email' | 'In-Person'>('Phone');
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [bookingRef, setBookingRef] = useState<string | null>(null);

  useEffect(() => {
    fetchPublicConfig().then(setConfig).catch(() => {});
  }, []);

  const feeMode = config?.settings.consultationMode || 'Free';
  const feeAmount = config?.settings.consultationFee || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; bookingRef: string }>('/api/public/consultations', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          phone,
          email,
          consultationType,
          preferredDate,
          preferredTime,
          preferredContactMethod,
          topic,
          message,
        }),
      });
      setBookingRef(res.bookingRef);
      notify(`Consultation requested (${res.bookingRef}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to book consultation.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <CustomerLayout whatsappNumber={config?.settings.whatsappNumber}>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2F6BFF]">Advisory Desk</p>
          <h1 className="pge-type-page text-[#0B1530]">Book a Real Estate Consultation</h1>
          <p className="pge-type-body text-[#667085]">
            Speak directly with our advisory team regarding property purchase, land acquisition, rentals, or investment planning across Phase 1, Phase 2, and Phase 3.
          </p>

          <div className="rounded-2xl bg-[#0B1530] text-white p-6 space-y-4 shadow-[0_14px_34px_-16px_rgba(11,21,48,0.4)]">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <span className="text-xs text-[#CBD5E1]">Consultation Fee</span>
              <span className="text-lg font-bold tabular-nums">
                {feeMode === 'Paid' ? formatNaira(feeAmount) : 'Free Session'}
              </span>
            </div>
            <div className="flex items-start gap-3 text-xs text-[#E2E8F0]">
              <Calendar className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
              <span>Submit your preferred date and time without creating an account.</span>
            </div>
            <div className="flex items-start gap-3 text-xs text-[#E2E8F0]">
              <Clock className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
              <span>Booking requests are reviewed and confirmed by our office team.</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 pge-card p-6 sm:p-8">
          {bookingRef ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#2F6BFF] mx-auto mb-3" />
              <h2 className="text-xl font-bold text-[#0B1530]">Consultation Request Saved</h2>
              <p className="mt-1 text-sm text-[#344054]">Booking Reference: <span className="font-mono font-semibold">{bookingRef}</span></p>
              <p className="mt-2 text-xs text-[#667085]">Status: Pending Review. No payment has been processed online.</p>
              <Button variant="outline" className="mt-6" onClick={() => setBookingRef(null)}>Book Another Session</Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2"><FieldLabel required>Full Name</FieldLabel><TextInput required value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
                <div><FieldLabel required>Phone Number</FieldLabel><TextInput required value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                <div><FieldLabel required>Email Address</FieldLabel><TextInput type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
                <div>
                  <FieldLabel required>Consultation Type</FieldLabel>
                  <SelectInput required value={consultationType} onChange={(e) => setConsultationType(e.target.value)}>
                    <option value="">Select consultation type</option>
                    {CONSULTATION_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Preferred Contact Method</FieldLabel>
                  <SelectInput value={preferredContactMethod} onChange={(e) => setPreferredContactMethod(e.target.value as typeof preferredContactMethod)}>
                    <option>Phone</option><option>WhatsApp</option><option>Email</option><option>In-Person</option>
                  </SelectInput>
                </div>
                <div><FieldLabel required>Preferred Date</FieldLabel><TextInput type="date" min={today} required value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} /></div>
                <div><FieldLabel required>Preferred Time</FieldLabel><TextInput type="time" required value={preferredTime} onChange={(e) => setPreferredTime(e.target.value)} /></div>
                <div className="sm:col-span-2"><FieldLabel required>Topic</FieldLabel><TextInput required placeholder="e.g. Phase 2 600 sqm plot payment plan" value={topic} onChange={(e) => setTopic(e.target.value)} /></div>
                <div className="sm:col-span-2"><FieldLabel>Additional Message</FieldLabel><TextAreaInput rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
              </div>
              <Button type="submit" disabled={busy} className="w-full" size="lg">
                {busy ? 'Submitting...' : 'Request Consultation'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </CustomerLayout>
  );
}
