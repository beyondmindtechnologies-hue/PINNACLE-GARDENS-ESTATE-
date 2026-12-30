import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bath, BedDouble, Calendar, Check, MapPin, Maximize2 } from 'lucide-react';
import { CustomerLayout } from '../components/PortalLayout.tsx';
import { Button, FieldLabel, SafeImage, StatusText, TextAreaInput, TextInput } from '../components/ui.tsx';
import { PropertyVideoPlayer, PropertyVideoPoster } from '../components/PropertyVideo.tsx';
import { PurchaseEnquiryWizard, RentalEnquiryForm } from '../components/EnquiryWizard.tsx';
import { apiRequest } from '../lib/api.ts';
import { fetchPublicConfig } from '../lib/publicConfigCache.ts';
import { useToast } from '../context/ToastContext.tsx';
import { getTodayIso } from '../shared/formOptions.ts';
import { formatNaira, type PropertyRecord, type PropertyVideoItem, type PublicConfigResponse } from '../shared/types.ts';

export function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { notify } = useToast();
  const [property, setProperty] = useState<PropertyRecord | null>(null);
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [activeImg, setActiveImg] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'enquire' | 'inspect'>('enquire');

  // Inspection form state
  const [insName, setInsName] = useState('');
  const [insPhone, setInsPhone] = useState('');
  const [insEmail, setInsEmail] = useState('');
  const [insDate, setInsDate] = useState('');
  const [insTime, setInsTime] = useState('10:00');
  const [insNotes, setInsNotes] = useState('');
  const [insBusy, setInsBusy] = useState(false);
  const [insRef, setInsRef] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiRequest<{ property: PropertyRecord }>(`/api/public/properties/${id}`),
      fetchPublicConfig(),
    ])
      .then(([pRes, cRes]) => {
        setProperty(pRes.property);
        setConfig(cRes);
        setActiveImg(0);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Property unavailable.'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!property) return;
    setInsBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; reference: string }>('/api/public/inspections', {
        method: 'POST',
        body: JSON.stringify({
          fullName: insName,
          phone: insPhone,
          email: insEmail,
          propertyId: property.id,
          propertyTitle: property.title,
          phase: property.phase,
          preferredDate: insDate,
          preferredTime: insTime,
          notes: insNotes,
        }),
      });
      setInsRef(res.reference);
      notify(`Inspection request received (${res.reference}). Pending confirmation.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to request inspection.', 'error');
    } finally {
      setInsBusy(false);
    }
  };

  return (
    <CustomerLayout whatsappNumber={config?.settings.whatsappNumber}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/properties" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2F6BFF] hover:underline mb-6">
          <ArrowLeft className="w-4 h-4" />
          Back to Properties
        </Link>

        {loading ? (
          <div className="h-96 rounded-2xl pge-skeleton border border-[rgba(47,107,255,0.14)]" />
        ) : error || !property ? (
          <div className="rounded-2xl bg-[#FEF3F2] border border-[#FECDCA] p-8 text-center">
            <h2 className="text-lg font-bold text-[#B42318]">{error || 'Listing not found'}</h2>
            <Link to="/properties" className="mt-4 inline-block text-sm font-semibold text-[#0B1530] underline">
              Browse available properties
            </Link>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Left Gallery & Details */}
            <div className="lg:col-span-7 space-y-6">
              {(() => {
                const propertyVideos: PropertyVideoItem[] = Array.isArray(property.videos) ? property.videos : [];
                const mediaItems: Array<
                  | { kind: 'image'; src: string; imageIndex: number }
                  | { kind: 'video'; video: PropertyVideoItem }
                > = [
                  ...property.images.map((src, imageIndex) => ({ kind: 'image' as const, src, imageIndex })),
                  ...propertyVideos.map((video) => ({ kind: 'video' as const, video })),
                ];
                const safeIdx = activeImg < mediaItems.length ? activeImg : 0;
                const activeMedia = mediaItems[safeIdx];

                return (
                  <div className="pge-card overflow-hidden">
                    <div className="aspect-[4/3] bg-[#0B1530]">
                      {activeMedia?.kind === 'video' ? (
                        <PropertyVideoPlayer
                          video={activeMedia.video}
                          title={property.title}
                          className="w-full h-full"
                        />
                      ) : activeMedia?.kind === 'image' ? (
                        <SafeImage
                          src={activeMedia.src}
                          fallbackSrcs={property.images.filter((_, i) => i !== activeMedia.imageIndex)}
                          alt={property.title}
                          loading="eager"
                          fetchPriority="high"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <SafeImage src="" alt={property.title} className="w-full h-full" />
                      )}
                    </div>
                    {mediaItems.length > 1 && (
                      <div className="p-3 flex gap-2.5 overflow-x-auto">
                        {mediaItems.map((item, i) => (
                          <button
                            key={item.kind === 'image' ? `img-${item.src}-${i}` : `vid-${item.video.id}`}
                            type="button"
                            onClick={() => setActiveImg(i)}
                            className={`w-24 aspect-[4/3] rounded-lg overflow-hidden shrink-0 border-2 transition-colors cursor-pointer ${
                              safeIdx === i ? 'border-[#2F6BFF]' : 'border-transparent opacity-80 hover:opacity-100'
                            }`}
                          >
                            {item.kind === 'image' ? (
                              <SafeImage
                                src={item.src}
                                alt={`${property.title} view ${i + 1}`}
                                variant="thumb"
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <PropertyVideoPoster
                                video={item.video}
                                title={item.video.title || `${property.title} video`}
                                compact
                                className="w-full h-full"
                              />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="pge-card p-6 sm:p-8 space-y-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#667085] mb-2">
                    <span className="font-mono font-semibold text-[#2F6BFF]">{property.referenceCode}</span>
                    <span>·</span>
                    <span>{property.category}</span>
                    <span>·</span>
                    <span>{property.phase}</span>
                    <StatusText status={property.availability} />
                  </div>
                  <h1 className="pge-type-page text-[#0B1530]">{property.title}</h1>
                  <p className="mt-2 flex items-center gap-1.5 text-sm text-[#667085]">
                    <MapPin className="w-4 h-4 text-[#2F6BFF]" />
                    {property.location}
                  </p>
                  <p className="mt-4 text-2xl sm:text-3xl font-bold text-[#0B1530] tabular-nums">
                    {formatNaira(property.price)}
                    {property.pricePeriod === 'per year' && <span className="text-sm font-medium text-[#667085]"> / year</span>}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[#E5ECF6] text-sm">
                  <div>
                    <p className="text-xs text-[#667085]">Type</p>
                    <p className="font-semibold text-[#0B1530] mt-0.5">{property.propertyType}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#667085]">Plot Size</p>
                    <p className="font-semibold text-[#0B1530] mt-0.5 flex items-center gap-1 tabular-nums">
                      <Maximize2 className="w-3.5 h-3.5 text-[#2F6BFF]" />
                      {property.plotSizeSqm} m²
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#667085]">Bedrooms</p>
                    <p className="font-semibold text-[#0B1530] mt-0.5 flex items-center gap-1 tabular-nums">
                      <BedDouble className="w-3.5 h-3.5 text-[#2F6BFF]" />
                      {property.bedrooms ?? 'N/A'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#667085]">Bathrooms</p>
                    <p className="font-semibold text-[#0B1530] mt-0.5 flex items-center gap-1 tabular-nums">
                      <Bath className="w-3.5 h-3.5 text-[#2F6BFF]" />
                      {property.bathrooms ?? 'N/A'}
                    </p>
                  </div>
                </div>

                <div>
                  <h2 className="pge-type-card text-[#0B1530] mb-2">Overview</h2>
                  <p className="pge-type-body text-[#475467]">{property.description}</p>
                </div>

                <div>
                  <h2 className="pge-type-card text-[#0B1530] mb-3">Key Features</h2>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {property.features.map((f) => (
                      <div key={f} className="flex items-center gap-2 text-sm text-[#344054]">
                        <Check className="w-4 h-4 text-[#2F6BFF] shrink-0" />
                        <span>{f}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#EBF1FF] border border-[#C7D7FE] p-4 text-xs text-[#0B1530]">
                  <strong>Title &amp; Documentation Note:</strong> {property.titleDocumentNote}
                </div>
              </div>
            </div>

            {/* Right Interactive Enquiry / Inspection Panel */}
            <div className="lg:col-span-5 lg:sticky lg:top-24 pge-card overflow-hidden">
              <div className="grid grid-cols-2 border-b border-[#E5ECF6] bg-[#F3F6FC] p-1.5 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('enquire')}
                  className={`py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'enquire' ? 'bg-[#2F6BFF] text-white' : 'text-[#475467] hover:text-[#0B1530]'
                  }`}
                >
                  {property.listingType === 'Rent' ? 'Rental Enquiry' : 'Property Enquiry'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('inspect')}
                  className={`py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'inspect' ? 'bg-[#2F6BFF] text-white' : 'text-[#475467] hover:text-[#0B1530]'
                  }`}
                >
                  Book Inspection
                </button>
              </div>

              <div className="p-5 sm:p-6">
                {activeTab === 'enquire' ? (
                  property.listingType === 'Rent' ? (
                    <RentalEnquiryForm property={property} rentalDurations={config?.settings.rentalDurations} />
                  ) : (
                    <PurchaseEnquiryWizard property={property} settings={config?.settings} paymentPlans={config?.paymentPlans} />
                  )
                ) : insRef ? (
                  <div className="rounded-xl bg-[#EBF1FF] border border-[#C7D7FE] p-6 text-center">
                    <Calendar className="w-8 h-8 text-[#2F6BFF] mx-auto mb-2" />
                    <h3 className="text-base font-bold text-[#0B1530]">Inspection Request Submitted</h3>
                    <p className="mt-1 text-sm text-[#344054]">Ref: <span className="font-mono font-semibold">{insRef}</span></p>
                    <p className="mt-2 text-xs text-[#667085]">Status: Requested — not yet confirmed. Our team will reach out to schedule your exact visit time.</p>
                  </div>
                ) : (
                  <form onSubmit={handleInspection} className="space-y-4">
                    <p className="text-xs text-[#667085]">
                      Request a site visit for <strong className="text-[#0B1530]">{property.title}</strong>. All inspection requests require team confirmation before scheduling.
                    </p>
                    <div><FieldLabel required>Full Name</FieldLabel><TextInput required value={insName} onChange={(e) => setInsName(e.target.value)} /></div>
                    <div><FieldLabel required>Phone Number</FieldLabel><TextInput required value={insPhone} onChange={(e) => setInsPhone(e.target.value)} /></div>
                    <div><FieldLabel>Email Address</FieldLabel><TextInput type="email" value={insEmail} onChange={(e) => setInsEmail(e.target.value)} /></div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><FieldLabel required>Preferred Date</FieldLabel><TextInput type="date" min={getTodayIso()} required value={insDate} onChange={(e) => setInsDate(e.target.value)} /></div>
                      <div><FieldLabel required>Preferred Time</FieldLabel><TextInput type="time" required value={insTime} onChange={(e) => setInsTime(e.target.value)} /></div>
                    </div>
                    <div><FieldLabel>Notes</FieldLabel><TextAreaInput rows={2} value={insNotes} onChange={(e) => setInsNotes(e.target.value)} placeholder="Any questions for our site advisor..." /></div>
                    <Button type="submit" disabled={insBusy} className="w-full">
                      {insBusy ? 'Submitting Request...' : 'Request Site Inspection'}
                    </Button>
                  </form>
                )}

                <div className="mt-5 pt-4 border-t border-[#E5ECF6] text-center">
                  <Link to="/consultation" className="text-xs font-semibold text-[#2F6BFF] hover:underline">
                    Prefer to speak with an advisor first? Book a consultation →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
