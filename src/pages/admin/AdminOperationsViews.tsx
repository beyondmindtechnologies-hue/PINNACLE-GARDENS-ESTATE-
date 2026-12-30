import React, { useRef, useState } from 'react';
import { ImagePlus, Link2, Plus, RefreshCw, Star, Trash2, Upload, Video, X } from 'lucide-react';
import {
  Button,
  EmptyState,
  FieldLabel,
  Modal,
  SafeImage,
  SelectInput,
  StatusText,
  TextAreaInput,
  TextInput,
} from '../../components/ui.tsx';
import { PropertyVideoPlayer } from '../../components/PropertyVideo.tsx';
import { apiRequest } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import {
  BATHROOM_OPTIONS,
  BEDROOM_OPTIONS,
  getPropertyTypeOptions,
} from '../../shared/formOptions.ts';
import {
  ALLOWED_VIDEO_MIME_BY_EXT,
  getVideoSourceLabel,
  MAX_PROPERTY_VIDEO_BYTES,
  parseAndNormalizeVideoUrl,
} from '../../shared/propertyMedia.ts';
import {
  formatNaira,
  type CustomerRecord,
  type EstatePhase,
  type ListingType,
  type PropertyCategory,
  type PropertyRecord,
  type PropertyStatus,
  type PropertyVideoItem,
} from '../../shared/types.ts';
import type { WorkspacePayload } from './types.ts';

const IMG_CHOICES = [
  { label: 'Detached Duplex', url: '/src/assets/images/prop_detached_duplex_1798451445249.jpg' },
  { label: 'Semi-Detached Duplex', url: '/src/assets/images/prop_semi_duplex_1798451446572.jpg' },
  { label: 'Modern Apartment', url: '/src/assets/images/prop_modern_apartment_1798451445979.jpg' },
  { label: 'Serviced Land Plot', url: '/src/assets/images/prop_residential_land_1798451446698.jpg' },
  { label: 'Executive Interior', url: '/src/assets/images/prop_executive_interior_1798451447188.jpg' },
  { label: 'Estate Boulevard', url: '/src/assets/images/hero_estate_welcome_1798451445167.jpg' },
];

export function AdminPropertiesView({ data, onRefresh }: { data: WorkspacePayload; onRefresh: () => Promise<void> }) {
  const { notify, confirm } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PropertyRecord | null>(null);

  const [ref, setRef] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PropertyCategory>('House');
  const [propertyType, setPropertyType] = useState('Detached Duplex');
  const [listingType, setListingType] = useState<ListingType>('Sale');
  const [phase, setPhase] = useState<'Phase 1' | 'Phase 2' | 'Phase 3'>('Phase 1');
  const [price, setPrice] = useState('150000000');
  const [plotSizeSqm, setPlotSizeSqm] = useState('500');
  const [bedrooms, setBedrooms] = useState('4');
  const [bathrooms, setBathrooms] = useState('4');
  const [availability, setAvailability] = useState<PropertyStatus>('Draft');
  const [isDemoRecord, setIsDemoRecord] = useState(false);
  const [images, setImages] = useState<string[]>([IMG_CHOICES[0].url]);
  const [videos, setVideos] = useState<PropertyVideoItem[]>([]);
  const [videoTab, setVideoTab] = useState<'upload' | 'url'>('upload');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoTitleInput, setVideoTitleInput] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [replaceImageIdx, setReplaceImageIdx] = useState<number | null>(null);
  const [presetToAdd, setPresetToAdd] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [description, setDescription] = useState('');

  const typeOptions = getPropertyTypeOptions(category);
  const standardPlotChoices = ['300', '450', '600', '900'];

  const startCreate = () => {
    setEditing(null);
    setRef(`PGE-${Date.now().toString().slice(-4)}`);
    setTitle('');
    setCategory('House');
    setPropertyType('Detached House');
    setListingType('Sale');
    setPhase('Phase 1');
    setPrice('150000000');
    setPlotSizeSqm('450');
    setBedrooms('4');
    setBathrooms('4');
    setAvailability('Published');
    setIsDemoRecord(false);
    setImages([IMG_CHOICES[0].url]);
    setVideos([]);
    setVideoUrlInput('');
    setVideoTitleInput('');
    setVideoError('');
    setReplaceImageIdx(null);
    setPresetToAdd('');
    setUploadError('');
    setDescription('');
    setOpen(true);
  };

  const startEdit = (p: PropertyRecord) => {
    setEditing(p);
    setRef(p.referenceCode);
    setTitle(p.title);
    setCategory(p.category);
    setPropertyType(p.propertyType);
    setListingType(p.listingType);
    setPhase(p.phase);
    setPrice(String(p.price));
    setPlotSizeSqm(String(p.plotSizeSqm));
    setBedrooms(p.bedrooms != null ? String(p.bedrooms) : '');
    setBathrooms(p.bathrooms != null ? String(p.bathrooms) : '');
    setAvailability(p.availability);
    setIsDemoRecord(p.isDemoRecord);
    setImages(Array.isArray(p.images) ? [...p.images] : []);
    setVideos(Array.isArray(p.videos) ? [...p.videos] : []);
    setVideoUrlInput('');
    setVideoTitleInput('');
    setVideoError('');
    setReplaceImageIdx(null);
    setPresetToAdd('');
    setUploadError('');
    setDescription(p.description);
    setOpen(true);
  };

  const uploadSingleImageFile = async (file: File): Promise<string> => {
    const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowedMimes.has(file.type)) {
      throw new Error(`"${file.name}" is not supported. Use JPG, JPEG, PNG, or WebP.`);
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error(`"${file.name}" exceeds the 5 MB limit.`);
    }
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
      reader.readAsDataURL(file);
    });
    const res = await apiRequest<{ ok: boolean; url: string }>('/api/admin/properties/upload-image', {
      method: 'POST',
      body: JSON.stringify({
        originalName: file.name,
        mimeType: file.type,
        base64Data,
      }),
    });
    return res.url;
  };

  const handleImageFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadError('');
    setUploadingImages(true);
    const uploadedUrls: string[] = [];
    try {
      for (const file of files) {
        uploadedUrls.push(await uploadSingleImageFile(file));
      }
      setImages((prev) => [...prev, ...uploadedUrls]);
      notify(`Uploaded ${uploadedUrls.length} image${uploadedUrls.length === 1 ? '' : 's'}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image upload failed.';
      setUploadError(msg);
      notify(msg, 'error');
    } finally {
      setUploadingImages(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReplaceImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetIdx = replaceImageIdx;
    if (!file || targetIdx === null) return;
    setUploadError('');
    setUploadingImages(true);
    try {
      const nextUrl = await uploadSingleImageFile(file);
      setImages((prev) => prev.map((url, idx) => (idx === targetIdx ? nextUrl : url)));
      notify(`Replaced image ${targetIdx + 1}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not replace image.';
      setUploadError(msg);
      notify(msg, 'error');
    } finally {
      setUploadingImages(false);
      setReplaceImageIdx(null);
      if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
    }
  };

  const handleAddVideoUrl = () => {
    setVideoError('');
    const parsed = parseAndNormalizeVideoUrl(videoUrlInput);
    if (!parsed.ok) {
      setVideoError(parsed.error);
      return;
    }
    if (videos.length >= 10) {
      setVideoError('Maximum of 10 videos per property.');
      return;
    }
    if (videos.some((v) => v.url === parsed.normalizedUrl)) {
      setVideoError('This video URL is already added.');
      return;
    }
    const item: PropertyVideoItem = {
      id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: 'url',
      provider: parsed.provider,
      url: parsed.normalizedUrl,
      title: videoTitleInput.trim() || `${title.trim() || 'Property'} Video Tour`,
      createdAt: new Date().toISOString(),
    };
    setVideos((prev) => [...prev, item]);
    setVideoUrlInput('');
    setVideoTitleInput('');
    notify(`Added ${getVideoSourceLabel(item)}.`, 'success');
  };

  const handleVideoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoError('');
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    const expectedMime = ALLOWED_VIDEO_MIME_BY_EXT[ext];
    if (!expectedMime || (file.type && file.type !== expectedMime)) {
      setVideoError('Unsupported video format. Please upload an MP4, WebM, or MOV file.');
      if (videoFileInputRef.current) videoFileInputRef.current.value = '';
      return;
    }
    if (file.size <= 0 || file.size > MAX_PROPERTY_VIDEO_BYTES) {
      setVideoError('Video must be 50 MB or smaller.');
      if (videoFileInputRef.current) videoFileInputRef.current.value = '';
      return;
    }
    if (videos.length >= 10) {
      setVideoError('Maximum of 10 videos per property.');
      if (videoFileInputRef.current) videoFileInputRef.current.value = '';
      return;
    }

    setUploadingVideo(true);
    try {
      const signed = await apiRequest<{
        ok: boolean;
        signedUrl: string;
        path: string;
        publicUrl: string;
        mimeType: string;
      }>('/api/admin/properties/video-upload-url', {
        method: 'POST',
        body: JSON.stringify({
          originalName: file.name,
          mimeType: expectedMime,
          sizeBytes: file.size,
        }),
      });

      const putRes = await fetch(signed.signedUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': expectedMime,
          'cache-control': 'max-age=3600',
          'x-upsert': 'false',
        },
        body: file,
      });

      if (!putRes.ok) {
        throw new Error(`Direct upload to storage failed (${putRes.status}). Check Supabase Storage permissions and try again.`);
      }

      const item: PropertyVideoItem = {
        id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        source: 'upload',
        provider: 'supabase',
        url: signed.publicUrl,
        title: videoTitleInput.trim() || file.name.replace(/\.[^.]+$/, ''),
        mimeType: expectedMime,
        sizeBytes: file.size,
        storage: 'supabase',
        storagePath: signed.path,
        createdAt: new Date().toISOString(),
      };
      setVideos((prev) => [...prev, item]);
      setVideoTitleInput('');
      notify('Video uploaded to persistent Supabase Storage.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video upload failed.';
      setVideoError(msg);
      notify(msg, 'error');
    } finally {
      setUploadingVideo(false);
      if (videoFileInputRef.current) videoFileInputRef.current.value = '';
    }
  };

  const removeVideo = (index: number) => {
    const target = videos[index];
    setVideos((prev) => prev.filter((_, i) => i !== index));
    // Clean up only newly uploaded unsaved files; saved references stay untouched until property save
    const savedOnProperty = (editing?.videos || []).some((v) => v.storagePath === target?.storagePath);
    if (target?.storagePath && !savedOnProperty) {
      void apiRequest('/api/admin/properties/video', {
        method: 'DELETE',
        body: JSON.stringify({ storagePath: target.storagePath }),
      }).catch(() => {});
    }
  };

  const addPresetImage = (url: string) => {
    if (!url) return;
    setImages((prev) => (prev.includes(url) ? prev : [...prev, url]));
    setPresetToAdd('');
  };

  const setCoverImage = (index: number) => {
    setImages((prev) => {
      if (index <= 0 || index >= prev.length) return prev;
      const next = [...prev];
      const [picked] = next.splice(index, 1);
      next.unshift(picked);
      return next;
    });
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (images.length + videos.length === 0) {
      notify('Please add at least one property photo or one property video before saving.', 'error');
      return;
    }
    const payload = {
      referenceCode: ref,
      title,
      category,
      propertyType,
      listingType,
      phase,
      location: `Ikeja, Lagos · ${phase}`,
      price: Number(price),
      pricePeriod: listingType === 'Rent' ? 'per year' : 'total',
      bedrooms: bedrooms ? Number(bedrooms) : null,
      bathrooms: bathrooms ? Number(bathrooms) : null,
      plotSizeSqm: Number(plotSizeSqm || 0),
      summary: description.slice(0, 140),
      description,
      features: editing?.features || ['Gated Security', 'Paved Access Road', 'Estate Drainage'],
      images,
      videos,
      paymentOptionIds: editing?.paymentOptionIds || ['plan-outright', 'plan-deposit-balance'],
      availability,
      featured: editing?.featured || false,
      isDemoRecord,
      titleDocumentNote: isDemoRecord ? 'Demo record' : 'Verified by management',
    };
    try {
      if (editing) {
        await apiRequest(`/api/admin/properties/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Property updated.', 'success');
      } else {
        await apiRequest('/api/admin/properties', { method: 'POST', body: JSON.stringify(payload) });
        notify('Property added to inventory.', 'success');
      }
      setOpen(false);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save property.', 'error');
    }
  };

  const handleDelete = async (p: PropertyRecord) => {
    const ok = await confirm({
      title: `Delete ${p.title}?`,
      message: 'This removes the property from inventory permanently. Consider switching availability to Archived instead.',
      confirmLabel: 'Delete Property',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/admin/properties/${p.id}`, { method: 'DELETE' });
      notify('Property removed.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-[#64748B]">
            {data.properties.length} properties total · {data.properties.filter((p) => p.isDemoRecord).length} marked as demonstration records
          </p>
        </div>
        <Button size="sm" onClick={startCreate}>
          <Plus className="w-4 h-4" />
          Add Property
        </Button>
      </div>

      <div className="rounded-2xl bg-white border border-[#E2E8F0] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
            <tr>
              <th className="px-4 py-3">Ref</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Phase</th>
              <th className="px-4 py-3 text-right">Price</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Record</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {data.properties.map((p) => (
              <tr key={p.id} className="hover:bg-[#F3F6FC]">
                <td className="px-4 py-3 font-mono text-xs text-[#0B1530] whitespace-nowrap">{p.referenceCode}</td>
                <td className="px-4 py-3">
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-xs text-[#64748B]">
                    {p.propertyType} · {p.listingType} · {p.images.length} photo{p.images.length === 1 ? '' : 's'}
                    {p.videos && p.videos.length > 0 ? ` · ${p.videos.length} video${p.videos.length === 1 ? '' : 's'}` : ''}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs">{p.phase}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatNaira(p.price)}</td>
                <td className="px-4 py-3"><StatusText status={p.availability} /></td>
                <td className="px-4 py-3 text-xs text-[#64748B]">{p.isDemoRecord ? 'Demo' : 'Verified'}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                  <button type="button" onClick={() => startEdit(p)} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">Edit</button>
                  <button type="button" onClick={() => handleDelete(p)} className="text-xs font-semibold text-red-600 hover:underline cursor-pointer inline-flex items-center gap-0.5"><Trash2 className="w-3.5 h-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.referenceCode}` : 'Add Property Listing'}
        subtitle="Upload multiple property images from your device and manage cover framing."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="grid sm:grid-cols-2 gap-4">
          <div><FieldLabel required>Reference Code</FieldLabel><TextInput required value={ref} onChange={(e) => setRef(e.target.value)} /></div>
          <div><FieldLabel required>Availability Status</FieldLabel>
            <SelectInput value={availability} onChange={(e) => setAvailability(e.target.value as PropertyStatus)}>
              {(['Draft', 'Published', 'Reserved', 'Sold', 'Rented', 'Unavailable', 'Archived'] as PropertyStatus[]).map((s) => <option key={s}>{s}</option>)}
            </SelectInput>
          </div>
          <div className="sm:col-span-2"><FieldLabel required>Property Title</FieldLabel><TextInput required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div>
            <FieldLabel>Category</FieldLabel>
            <SelectInput
              value={category}
              onChange={(e) => {
                const next = e.target.value as PropertyCategory;
                setCategory(next);
                const opts = getPropertyTypeOptions(next);
                if (!opts.includes(propertyType)) setPropertyType(opts[0]);
              }}
            >
              <option>House</option><option>Land</option><option>Apartment</option><option>Commercial</option><option>Investment</option>
            </SelectInput>
          </div>
          <div><FieldLabel>Listing Type</FieldLabel><SelectInput value={listingType} onChange={(e) => setListingType(e.target.value as ListingType)}><option>Sale</option><option>Rent</option><option>Land</option><option>Investment</option></SelectInput></div>
          <div>
            <FieldLabel required>Property Type</FieldLabel>
            <SelectInput required value={propertyType} onChange={(e) => setPropertyType(e.target.value)}>
              {!typeOptions.includes(propertyType) && propertyType && (
                <option value={propertyType}>{propertyType}</option>
              )}
              {typeOptions.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </SelectInput>
          </div>
          <div><FieldLabel>Phase</FieldLabel><SelectInput value={phase} onChange={(e) => setPhase(e.target.value as typeof phase)}><option>Phase 1</option><option>Phase 2</option><option>Phase 3</option></SelectInput></div>
          <div><FieldLabel required>Price (₦)</FieldLabel><TextInput type="number" min={0} required value={price} onChange={(e) => setPrice(e.target.value)} /></div>
          <div>
            <FieldLabel required>Plot Size (m²)</FieldLabel>
            <SelectInput
              value={standardPlotChoices.includes(plotSizeSqm) ? plotSizeSqm : 'custom'}
              onChange={(e) => {
                if (e.target.value !== 'custom') setPlotSizeSqm(e.target.value);
              }}
            >
              <option value="300">300 sqm</option>
              <option value="450">450 sqm</option>
              <option value="600">600 sqm</option>
              <option value="900">900 sqm</option>
              <option value="custom">Custom ({plotSizeSqm} sqm)</option>
            </SelectInput>
            {!standardPlotChoices.includes(plotSizeSqm) && (
              <TextInput
                type="number"
                min={0}
                className="mt-2"
                placeholder="Enter exact sqm"
                value={plotSizeSqm}
                onChange={(e) => setPlotSizeSqm(e.target.value)}
              />
            )}
          </div>
          <div>
            <FieldLabel>Bedrooms</FieldLabel>
            <SelectInput value={bedrooms} onChange={(e) => setBedrooms(e.target.value)}>
              <option value="">Not Applicable</option>
              {BEDROOM_OPTIONS.map((b) => (
                <option key={b.value} value={b.value}>{b.label}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Bathrooms</FieldLabel>
            <SelectInput value={bathrooms} onChange={(e) => setBathrooms(e.target.value)}>
              <option value="">Not Applicable</option>
              {BATHROOM_OPTIONS.map((b) => (
                <option key={b.value} value={b.value}>{b.label}</option>
              ))}
            </SelectInput>
          </div>

          {/* Multi-Image Upload & Gallery Manager */}
          <div className="sm:col-span-2 space-y-3 rounded-xl bg-[#F3F6FC] border border-[#E2E8F0] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImagePlus className="w-4 h-4 text-[#2F6BFF]" />
                <span className="text-xs font-semibold text-[#0F172A]">
                  Property Images ({images.length})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleImageFilesSelected}
                  className="hidden"
                />
                <input
                  ref={replaceFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleReplaceImageFile}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingImages}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingImages ? 'Uploading...' : 'Upload Images'}
                </Button>
              </div>
            </div>

            <p className="text-[11px] text-[#475569] leading-relaxed">
              Recommended image size: <strong>1200 × 900 pixels (4:3)</strong>. Main gallery: <strong>1600 × 1200 px</strong>. Banner: <strong>1920 × 1080 px (16:9)</strong>. Accepts JPG, JPEG, PNG, or WebP (max 5 MB each). Save photos only, video only, or both.
            </p>

            {uploadError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {uploadError}
              </div>
            )}

            {images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {images.map((url, idx) => (
                  <div
                    key={url + idx}
                    className={`rounded-xl overflow-hidden border bg-white ${
                      idx === 0 ? 'border-[#2F6BFF] ring-1 ring-[#2F6BFF]/30' : 'border-[#E2E8F0]'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-slate-100">
                      <SafeImage src={url} alt={`Property image ${idx + 1}`} variant="thumb" loading="lazy" className="w-full h-full object-cover" />
                      {idx === 0 && (
                        <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-[#0B1530] text-white text-xs font-medium">
                          Cover
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label="Remove image"
                        onClick={() => removeImage(idx)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-white/90 text-red-600 hover:bg-red-50 flex items-center justify-center shadow-xs cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex divide-x divide-[#E2E8F0]">
                      {idx !== 0 && (
                        <button
                          type="button"
                          onClick={() => setCoverImage(idx)}
                          className="flex-1 py-1.5 text-[11px] font-semibold text-[#2F6BFF] hover:bg-[#F3F6FC] flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Star className="w-3 h-3" /> Cover
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={uploadingImages}
                        onClick={() => {
                          setReplaceImageIdx(idx);
                          replaceFileInputRef.current?.click();
                        }}
                        className="flex-1 py-1.5 text-[11px] font-semibold text-[#334155] hover:bg-[#F3F6FC] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3 h-3" /> Replace
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#64748B]">Or add estate preset:</span>
              <SelectInput
                value={presetToAdd}
                onChange={(e) => addPresetImage(e.target.value)}
                className="flex-1 min-w-[180px] py-1.5 text-xs"
              >
                <option value="">Choose a preset photo...</option>
                {IMG_CHOICES.map((c) => (
                  <option key={c.url} value={c.url}>{c.label}</option>
                ))}
              </SelectInput>
            </div>
          </div>

          {/* Optional Property Videos Manager (Upload via Signed Supabase URL or External Video Link) */}
          <div className="sm:col-span-2 space-y-3 rounded-xl bg-[#F3F6FC] border border-[#E2E8F0] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#2F6BFF]" />
                <span className="text-xs font-semibold text-[#0F172A]">
                  Property Videos ({videos.length})
                </span>
                <span className="text-[11px] text-[#64748B]">Optional</span>
              </div>
              <div className="inline-flex rounded-lg bg-white border border-[#DCE5F4] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setVideoTab('upload');
                    setVideoError('');
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    videoTab === 'upload' ? 'bg-[#2F6BFF] text-white' : 'text-[#475467] hover:text-[#0B1530]'
                  }`}
                >
                  Upload Video
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVideoTab('url');
                    setVideoError('');
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    videoTab === 'url' ? 'bg-[#2F6BFF] text-white' : 'text-[#475467] hover:text-[#0B1530]'
                  }`}
                >
                  Video URL
                </button>
              </div>
            </div>

            <TextInput
              value={videoTitleInput}
              onChange={(e) => setVideoTitleInput(e.target.value)}
              placeholder="Optional video label (e.g. Exterior Walkthrough)"
              className="py-2 text-xs"
            />

            {videoTab === 'upload' ? (
              <div className="space-y-2">
                <input
                  ref={videoFileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleVideoFileSelected}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadingVideo}
                    onClick={() => videoFileInputRef.current?.click()}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingVideo ? 'Uploading Video...' : 'Choose Video File'}
                  </Button>
                  <span className="text-[11px] text-[#475569]">
                    MP4, WebM, or MOV · max 50 MB · stored in Supabase Storage (property-videos)
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <TextInput
                  type="url"
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                  placeholder="https://youtube.com/watch?v=... or Vimeo or direct .mp4 URL"
                  className="flex-1 py-2 text-xs"
                />
                <Button type="button" size="sm" variant="outline" onClick={handleAddVideoUrl}>
                  <Link2 className="w-3.5 h-3.5" />
                  Add Link
                </Button>
              </div>
            )}

            {videoError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {videoError}
              </div>
            )}

            {videos.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3">
                {videos.map((v, idx) => (
                  <div key={v.id} className="rounded-xl overflow-hidden border border-[#E2E8F0] bg-white">
                    <div className="aspect-video bg-[#0B1530]">
                      <PropertyVideoPlayer video={v} title={v.title || title} className="w-full h-full" />
                    </div>
                    <div className="p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0B1530] truncate">
                          {v.title || `Video ${idx + 1}`}
                        </p>
                        <p className="text-[11px] text-[#2F6BFF] font-medium">
                          {getVideoSourceLabel(v)}
                          {v.sizeBytes ? ` · ${(v.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove video"
                        onClick={() => removeVideo(idx)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sm:col-span-2"><FieldLabel>Description</FieldLabel><TextAreaInput rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#334155]">
            <input type="checkbox" checked={isDemoRecord} onChange={(e) => setIsDemoRecord(e.target.checked)} className="accent-[#2F6BFF]" />
            Mark as demonstration record (uncheck when verified company inventory)
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={uploadingImages || uploadingVideo} className="w-full">
              {editing ? 'Save Changes' : 'Create Property'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminCustomersView({ data }: { data: WorkspacePayload }) {
  const [selected, setSelected] = useState<CustomerRecord | null>(null);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-[#E2E8F0] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
            <tr><th className="px-4 py-3">Customer ID</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Source</th><th className="px-4 py-3 text-right">History</th></tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {data.customers.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">No customers yet. Enquiries and staff leads automatically build customer profiles.</td></tr>
            ) : (
              data.customers.map((c) => (
                <tr key={c.id} className="hover:bg-[#F3F6FC]">
                  <td className="px-4 py-3 font-mono text-xs text-[#0B1530]">{c.customerCode}</td>
                  <td className="px-4 py-3"><div className="font-semibold">{c.fullName}</div><div className="text-xs text-[#64748B]">{c.email || '—'}</div></td>
                  <td className="px-4 py-3 tabular-nums text-xs">{c.phone}</td>
                  <td className="px-4 py-3 text-xs">{c.customerType}</td>
                  <td className="px-4 py-3 text-xs text-[#64748B]">{c.leadSource}</td>
                  <td className="px-4 py-3 text-right"><button type="button" onClick={() => setSelected(c)} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">View Profile</button></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.fullName || 'Customer'} subtitle={selected?.customerCode}>
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="grid sm:grid-cols-2 gap-3 text-xs bg-[#F3F6FC] border border-[#E2E8F0] rounded-xl p-4">
              <div><span className="text-[#64748B]">Phone:</span> <strong>{selected.phone}</strong></div>
              <div><span className="text-[#64748B]">WhatsApp:</span> <strong>{selected.whatsapp || '—'}</strong></div>
              <div><span className="text-[#64748B]">Email:</span> <strong>{selected.email || '—'}</strong></div>
              <div><span className="text-[#64748B]">Type:</span> <strong>{selected.customerType}</strong></div>
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#0F172A] mb-2">Enquiries &amp; Leads</h4>
              {data.leads.filter((l) => l.customerId === selected.id).map((l) => (
                <div key={l.id} className="flex justify-between items-center py-2 border-b border-[#F1F5F9] text-xs">
                  <span>{l.enquiryRef} · {l.enquiryType} ({l.phase})</span>
                  <StatusText status={l.stage} />
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminInspectionsView({ data, onRefresh }: { data: WorkspacePayload; onRefresh: () => Promise<void> }) {
  const { notify } = useToast();
  const activeStaff = data.staff.filter((s) => s.status === 'active');

  const updateInspection = async (id: string, patch: { status?: string; assignedStaffId?: string | null }) => {
    try {
      await apiRequest(`/api/inspections/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      notify('Inspection updated.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update inspection.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#64748B]">Public inspection requests arrive as <strong>Requested</strong> and are never automatically confirmed.</p>
      <div className="rounded-2xl bg-white border border-[#E2E8F0] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
            <tr><th className="px-4 py-3">Client</th><th className="px-4 py-3">Property</th><th className="px-4 py-3">Requested Slot</th><th className="px-4 py-3">Assign Staff</th><th className="px-4 py-3">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {data.inspections.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-[#64748B]">No inspection requests yet.</td></tr>
            ) : (
              data.inspections.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-3"><div className="font-semibold">{i.customerName}</div><div className="text-xs text-[#64748B]">{i.customerPhone}</div></td>
                  <td className="px-4 py-3 text-xs">{i.propertyTitle} ({i.phase})</td>
                  <td className="px-4 py-3 text-xs tabular-nums">{i.preferredDate} · {i.preferredTime}</td>
                  <td className="px-4 py-3">
                    <SelectInput className="py-1.5 text-xs w-40" value={i.assignedStaffId || ''} onChange={(e) => updateInspection(i.id, { assignedStaffId: e.target.value || null })}>
                      <option value="">Unassigned</option>
                      {activeStaff.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
                    </SelectInput>
                  </td>
                  <td className="px-4 py-3">
                    <SelectInput className="py-1.5 text-xs w-36" value={i.status} onChange={(e) => updateInspection(i.id, { status: e.target.value })}>
                      {['Requested', 'Scheduled', 'Completed', 'Rescheduled', 'Cancelled'].map((s) => <option key={s}>{s}</option>)}
                    </SelectInput>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminPaymentsView({ data, onRefresh }: { data: WorkspacePayload; onRefresh: () => Promise<void> }) {
  const { notify } = useToast();
  const [payModal, setPayModal] = useState(false);
  const [pCustomer, setPCustomer] = useState('');
  const [pProp, setPProp] = useState('');
  const [pPhase, setPPhase] = useState<EstatePhase>('Phase 1');
  const [pPrice, setPPrice] = useState('');
  const [pAmount, setPAmount] = useState('');
  const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));

  const verifyPayment = async (id: string, verificationStatus: 'verified' | 'rejected') => {
    try {
      await apiRequest(`/api/admin/payments/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus }),
      });
      notify(`Payment marked ${verificationStatus}.`, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verification failed.', 'error');
    }
  };

  const togglePlanApproval = async (planId: string) => {
    const updated = data.paymentPlans.map((p) => (p.id === planId ? { ...p, approved: !p.approved, isDemoPlan: false } : p));
    try {
      await apiRequest('/api/admin/payment-plans', { method: 'PUT', body: JSON.stringify(updated) });
      notify('Payment plan status updated.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update plans.', 'error');
    }
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          customerName: pCustomer,
          propertyTitle: pProp,
          phase: pPhase,
          propertyPrice: Number(pPrice),
          initialDeposit: Number(pAmount),
          amountPaid: Number(pAmount),
          paymentDate: pDate,
        }),
      });
      notify('Payment recorded as Unverified.', 'success');
      setPayModal(false);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <p className="text-xs text-[#64748B]">Only the CEO can verify or reject recorded payments. No external payment processor is live yet.</p>
        <Button size="sm" onClick={() => setPayModal(true)}><Plus className="w-4 h-4" /> Record Payment</Button>
      </div>

      <div className="rounded-2xl bg-white border border-[#E2E8F0] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
            <tr><th className="px-4 py-3">Ref</th><th className="px-4 py-3">Customer / Property</th><th className="px-4 py-3 text-right">Amount Paid</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">Verification</th><th className="px-4 py-3 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {data.payments.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">No payment records yet.</td></tr>
            ) : (
              data.payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs">{p.paymentRef}</td>
                  <td className="px-4 py-3"><div className="font-semibold">{p.customerName}</div><div className="text-xs text-[#64748B]">{p.propertyTitle} · {p.phase}</div></td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatNaira(p.amountPaid)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-xs">{formatNaira(p.outstandingBalance)}</td>
                  <td className="px-4 py-3"><StatusText status={p.verificationStatus} /></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button type="button" onClick={() => verifyPayment(p.id, 'verified')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">Verify</button>
                    <button type="button" onClick={() => verifyPayment(p.id, 'rejected')} className="text-xs font-semibold text-red-600 hover:underline cursor-pointer">Reject</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-3">
        <h3 className="text-[18px] font-semibold text-[#0F172A]">Officially Approved Payment Plans</h3>
        <div className="grid md:grid-cols-2 gap-3">
          {data.paymentPlans.map((plan) => (
            <div key={plan.id} className="rounded-xl border border-[#E2E8F0] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">{plan.name}</p>
                <p className="text-xs text-[#64748B]">Min {plan.minInitialDepositPercent}% deposit · {plan.durationMonths || 'One-time'} {plan.durationMonths ? 'months' : ''} · {plan.frequency}</p>
              </div>
              <Button size="sm" variant={plan.approved ? 'secondary' : 'outline'} onClick={() => togglePlanApproval(plan.id)}>
                {plan.approved ? 'Approved' : 'Approve'}
              </Button>
            </div>
          ))}
        </div>
      </section>

      <Modal open={payModal} onClose={() => setPayModal(false)} title="Record Payment Entry">
        <form onSubmit={handleRecord} className="grid sm:grid-cols-2 gap-4">
          <div><FieldLabel required>Customer Name</FieldLabel><TextInput required value={pCustomer} onChange={(e) => setPCustomer(e.target.value)} /></div>
          <div><FieldLabel required>Property</FieldLabel><TextInput required value={pProp} onChange={(e) => setPProp(e.target.value)} /></div>
          <div><FieldLabel>Phase</FieldLabel><SelectInput value={pPhase} onChange={(e) => setPPhase(e.target.value as EstatePhase)}><option>Phase 1</option><option>Phase 2</option><option>Phase 3</option></SelectInput></div>
          <div><FieldLabel required>Payment Date</FieldLabel><TextInput type="date" required value={pDate} onChange={(e) => setPDate(e.target.value)} /></div>
          <div><FieldLabel required>Property Price (₦)</FieldLabel><TextInput type="number" min={0} required value={pPrice} onChange={(e) => setPPrice(e.target.value)} /></div>
          <div><FieldLabel required>Amount Paid (₦)</FieldLabel><TextInput type="number" min={0} required value={pAmount} onChange={(e) => setPAmount(e.target.value)} /></div>
          <div className="sm:col-span-2"><Button type="submit" className="w-full">Save Entry</Button></div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminInvestmentsView({ data, onRefresh }: { data: WorkspacePayload; onRefresh: () => Promise<void> }) {
  const { notify } = useToast();

  const toggleApprove = async (id: string, current: boolean) => {
    try {
      await apiRequest(`/api/admin/investments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ approved: !current, isIllustrativeDemo: current }),
      });
      notify('Investment model approval updated.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-[#0F172A]">Configured Investment Planning Models</h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.investments.map((inv) => (
            <div key={inv.id} className="rounded-2xl bg-white border border-[#E2E8F0] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-[#64748B]">{inv.phase}</span>
                  <StatusText status={inv.approved ? 'Approved' : 'Illustrative Demo'} />
                </div>
                <h3 className="text-sm font-bold text-[#0F172A]">{inv.title}</h3>
                <p className="text-xs text-[#64748B] mt-2 tabular-nums">
                  Min: {formatNaira(inv.minAmount)} · Rate: {inv.illustrativeRatePercent}% · {inv.defaultDurationMonths} mos
                </p>
              </div>
              <Button size="sm" variant={inv.approved ? 'outline' : 'primary'} className="mt-4" onClick={() => toggleApprove(inv.id, inv.approved)}>
                {inv.approved ? 'Revert to Illustrative' : 'Approve Official Plan'}
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5">
        <h2 className="text-[18px] font-semibold text-[#0F172A] mb-3">Investment Enquiries</h2>
        {data.investmentEnquiries.length === 0 ? (
          <EmptyState title="No investment enquiries yet" description="Enquiries submitted on /investment automatically appear here and in the CRM." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
                <tr><th className="px-4 py-3">Ref</th><th className="px-4 py-3">Investor</th><th className="px-4 py-3">Plan</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Projected Value</th></tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {data.investmentEnquiries.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-mono text-xs">{e.enquiryRef}</td>
                    <td className="px-4 py-3"><div className="font-semibold">{e.fullName}</div><div className="text-xs text-[#64748B]">{e.phone}</div></td>
                    <td className="px-4 py-3 text-xs">{e.investmentTitle}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatNaira(e.amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#2F6BFF]">{formatNaira(e.projectedValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5">
        <h2 className="text-[18px] font-semibold text-[#0F172A] mb-3">Consultation Bookings</h2>
        {data.consultations.length === 0 ? (
          <EmptyState title="No consultation bookings yet" description="Requests from /consultation appear here for review." />
        ) : (
          <div className="space-y-2">
            {data.consultations.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5 text-xs">
                <div>
                  <p className="font-semibold text-[#0F172A]">{c.fullName} · {c.consultationType}</p>
                  <p className="text-[#64748B]">{c.topic} · {c.preferredDate} {c.preferredTime} ({c.feeMode})</p>
                </div>
                <StatusText status={c.status} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
