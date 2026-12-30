import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { CustomerLayout } from '../components/PortalLayout.tsx';
import { Button, FieldLabel, SafeImage, TextAreaInput, TextInput } from '../components/ui.tsx';
import { apiRequest } from '../lib/api.ts';
import { fetchPublicConfig } from '../lib/publicConfigCache.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { PublicConfigResponse } from '../shared/types.ts';

const ABOUT_HERO = '/src/assets/images/hero_estate_welcome_1798451445167.jpg';

export function AboutPage() {
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  useEffect(() => {
    fetchPublicConfig().then(setConfig).catch(() => {});
  }, []);

  return (
    <CustomerLayout whatsappNumber={config?.settings.whatsappNumber}>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
        <div className="grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2F6BFF] mb-2">About Pinnacle Gardens Estate</p>
            <h1 className="pge-type-page text-[#0B1530]">
              Structured Living &amp; Estate Development in Ikeja, Lagos
            </h1>
            <p className="mt-4 pge-type-body text-[#475467]">
              Pinnacle Gardens Estate is organized into three progressive phases—Phase 1, Phase 2, and Phase 3—serving homeowners, corporate tenants, and real estate investors through one transparent digital platform connecting public discovery, dedicated staff advisory, and executive oversight.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/properties" className="inline-flex items-center px-6 py-3 rounded-xl bg-[#2F6BFF] text-white text-sm font-semibold hover:bg-[#1E56E0] shadow-[0_8px_20px_-10px_rgba(47,107,255,0.7)] transition-colors">
                Explore Properties
              </Link>
              <Link to="/consultation" className="inline-flex items-center px-6 py-3 rounded-xl border border-[rgba(47,107,255,0.22)] bg-white text-[#0B1530] text-sm font-semibold hover:bg-[#F3F6FC] hover:text-[#2F6BFF] transition-colors">
                Book Consultation
              </Link>
            </div>
          </div>
          <div className="rounded-3xl overflow-hidden border border-[rgba(47,107,255,0.16)] aspect-[16/10] bg-[#E5ECF6] shadow-lg">
            <SafeImage
              src={ABOUT_HERO}
              alt="Pinnacle Gardens Estate boulevard"
              loading="eager"
              fetchPriority="high"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {[
            { num: '01.', title: 'Phase 1 — Established Core', body: 'Signature detached duplexes, semi-detached residences, and boutique garden apartments positioned along the primary green boulevard.' },
            { num: '02.', title: 'Phase 2 — Balanced Growth', body: 'Family terrace duplexes, serviced 600 sqm residential plots, and select commercial frontage parcels for offices and retail.' },
            { num: '03.', title: 'Phase 3 — Future Expansion', body: 'Accessible starter residential plots, off-plan apartment entries, and long-term strategic parcels configured for instalment planning.' },
          ].map((item) => (
            <div key={item.num} className="pge-card p-6">
              <p className="text-sm font-mono font-semibold text-[#2F6BFF]">{item.num}</p>
              <h2 className="mt-2 text-lg font-bold text-[#0B1530]">{item.title}</h2>
              <p className="mt-2 text-sm text-[#667085] leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>
    </CustomerLayout>
  );
}

export function ContactPage() {
  const { notify } = useToast();
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState<string | null>(null);

  useEffect(() => {
    fetchPublicConfig().then(setConfig).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) {
      notify('Please confirm consent to be contacted.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; enquiryRef: string }>('/api/public/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          enquiryType: 'General',
          fullName,
          phone,
          email,
          preferredContactMethod: 'Phone',
          propertyCategory: 'General Enquiry',
          propertyType: 'Contact Form',
          phase: 'Not Sure',
          notes,
          source: 'Website',
          consentAccepted: true,
        }),
      });
      setRef(res.enquiryRef);
      notify(`Message received (${res.enquiryRef}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send message.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const waHref = `https://wa.me/${(config?.settings.whatsappNumber || '2348000000000').replace(/\D/g, '')}`;

  return (
    <CustomerLayout whatsappNumber={config?.settings.whatsappNumber}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2F6BFF] mb-2">Contact Us</p>
            <h1 className="pge-type-page text-[#0B1530]">Speak With Our Estate Office</h1>
            <p className="mt-3 pge-type-body text-[#667085]">
              Reach out for property availability, plot inspections, or partnership enquiries across Ikeja, Lagos.
            </p>
          </div>

          <div className="space-y-4 pge-card p-6 text-sm">
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#2F6BFF] shrink-0 mt-1" />
              <div><p className="font-semibold text-[#0B1530]">Office Address</p><p className="text-[#667085] text-xs mt-0.5">{config?.settings.officeAddress || 'Ikeja, Lagos State, Nigeria'}</p></div>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-[#2F6BFF] shrink-0 mt-1" />
              <div><p className="font-semibold text-[#0B1530]">Telephone</p><p className="text-[#667085] text-xs mt-0.5 tabular-nums">{config?.settings.contactPhone || '+234 800 000 0000'}</p></div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-[#2F6BFF] shrink-0 mt-1" />
              <div><p className="font-semibold text-[#0B1530]">Email</p><p className="text-[#667085] text-xs mt-0.5">{config?.settings.contactEmail || 'info@pinnaclegardenestate.ng'}</p></div>
            </div>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1530] text-white text-xs font-semibold hover:bg-[#152447] transition-colors"
            >
              <MessageCircle className="w-4 h-4 text-[#93C5FD]" />
              Open WhatsApp Chat
            </a>
          </div>
        </div>

        <div className="lg:col-span-7 pge-card p-6 sm:p-8">
          {ref ? (
            <div className="py-12 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#2F6BFF] mx-auto mb-3" />
              <h2 className="text-xl font-bold text-[#0B1530]">Enquiry Sent</h2>
              <p className="mt-1 text-sm">Reference: <span className="font-mono font-semibold">{ref}</span></p>
              <Button variant="outline" className="mt-5" onClick={() => setRef(null)}>Send Another Message</Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="pge-type-section text-[#0B1530]">Send an Enquiry</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2"><FieldLabel required>Full Name</FieldLabel><TextInput required value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
                <div><FieldLabel required>Phone Number</FieldLabel><TextInput required value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                <div><FieldLabel>Email Address</FieldLabel><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
                <div className="sm:col-span-2"><FieldLabel required>Message</FieldLabel><TextAreaInput required rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-[#344054]">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#2F6BFF] w-4 h-4" />
                <span>I consent to Pinnacle Gardens Estate contacting me about this enquiry.</span>
              </label>
              <Button type="submit" disabled={busy} className="w-full" size="lg">
                {busy ? 'Sending...' : 'Send Enquiry'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </CustomerLayout>
  );
}
