import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, Paperclip, ShieldCheck, Upload, X } from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import type {
  FollowUpReportRecord,
  LeadRecord,
  ReportReviewRecord,
  SafeUser,
} from '../shared/types.ts';
import { Button, FieldLabel, Modal, SelectInput, StatusText, TextAreaInput, TextInput } from './ui.tsx';

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.docx'];
const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface AttachmentPayload {
  originalName: string;
  mimeType: string;
  base64Data: string;
}

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function readFileAsAttachment(file: File): Promise<AttachmentPayload> {
  return new Promise((resolve, reject) => {
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      reject(new Error('Unsupported file format. Please upload PDF, JPG, PNG, or DOCX.'));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      reject(new Error('Supporting file must be 5 MB or smaller.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve({
        originalName: file.name,
        mimeType: file.type || MIME_BY_EXT[ext] || 'application/octet-stream',
        base64Data: result,
      });
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function FollowUpReportModal({
  open,
  onClose,
  lead,
  user,
  existingReport,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  lead: LeadRecord | null;
  user: SafeUser;
  existingReport?: FollowUpReportRecord | null;
  onSaved: () => Promise<void> | void;
}) {
  const { notify } = useToast();
  const isEdit = Boolean(existingReport);
  const today = new Date().toISOString().slice(0, 10);

  const [contacted, setContacted] = useState<'Yes' | 'No'>('Yes');
  const [contactMethod, setContactMethod] = useState<FollowUpReportRecord['contactMethod']>('Phone Call');
  const [lastContactedDate, setLastContactedDate] = useState(today);
  const [lastContactedTime, setLastContactedTime] = useState('10:00');
  const [customerResponsiveness, setCustomerResponsiveness] =
    useState<FollowUpReportRecord['customerResponsiveness']>('Responsive');
  const [genuineInterest, setGenuineInterest] = useState<FollowUpReportRecord['genuineInterest']>('Undecided');
  const [interestLevel, setInterestLevel] = useState<FollowUpReportRecord['interestLevel']>('Moderate Interest');
  const [decisionStage, setDecisionStage] = useState<FollowUpReportRecord['decisionStage']>('Initial Enquiry');
  const [inspectionRequested, setInspectionRequested] = useState<'Yes' | 'No'>('No');
  const [expectedToVisit, setExpectedToVisit] =
    useState<FollowUpReportRecord['expectedToVisit']>('Not Yet Confirmed');
  const [expectedVisitDate, setExpectedVisitDate] = useState('');
  const [paymentTimeline, setPaymentTimeline] =
    useState<FollowUpReportRecord['paymentTimeline']>('Not Specified');
  const [discussionSummary, setDiscussionSummary] = useState('');
  const [customerResponse, setCustomerResponse] = useState('');
  const [nextAction, setNextAction] = useState<FollowUpReportRecord['nextAction']>('Call Again');
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [nextFollowUpTime, setNextFollowUpTime] = useState('10:00');
  const [additionalRemarks, setAdditionalRemarks] = useState('');
  const [attachment, setAttachment] = useState<AttachmentPayload | null>(null);
  const [removeExistingAttachment, setRemoveExistingAttachment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState('');

  useEffect(() => {
    if (!open) return;
    setFileError('');
    setAttachment(null);
    setRemoveExistingAttachment(false);
    if (existingReport) {
      setContacted(existingReport.contacted);
      setContactMethod(existingReport.contactMethod);
      setLastContactedDate(existingReport.lastContactedDate);
      setLastContactedTime(existingReport.lastContactedTime || '10:00');
      setCustomerResponsiveness(existingReport.customerResponsiveness);
      setGenuineInterest(existingReport.genuineInterest);
      setInterestLevel(existingReport.interestLevel);
      setDecisionStage(existingReport.decisionStage);
      setInspectionRequested(existingReport.inspectionRequested);
      setExpectedToVisit(existingReport.expectedToVisit);
      setExpectedVisitDate(existingReport.expectedVisitDate || '');
      setPaymentTimeline(existingReport.paymentTimeline);
      setDiscussionSummary(existingReport.discussionSummary);
      setCustomerResponse(existingReport.customerResponse);
      setNextAction(existingReport.nextAction);
      setNextFollowUpDate(existingReport.nextFollowUpDate || '');
      setNextFollowUpTime(existingReport.nextFollowUpTime || '10:00');
      setAdditionalRemarks(existingReport.additionalRemarks || '');
    } else {
      setContacted('Yes');
      setContactMethod('Phone Call');
      setLastContactedDate(today);
      setLastContactedTime('10:00');
      setCustomerResponsiveness('Responsive');
      setGenuineInterest('Undecided');
      setInterestLevel('Moderate Interest');
      setDecisionStage('Initial Enquiry');
      setInspectionRequested('No');
      setExpectedToVisit('Not Yet Confirmed');
      setExpectedVisitDate('');
      setPaymentTimeline('Not Specified');
      setDiscussionSummary('');
      setCustomerResponse('');
      setNextAction('Call Again');
      setNextFollowUpDate('');
      setNextFollowUpTime('10:00');
      setAdditionalRemarks('');
    }
  }, [open, existingReport, today]);

  if (!lead) return null;

  const interestedPropertyLabel = lead.propertyRef
    ? `${lead.propertyType || lead.propertyCategory} (${lead.propertyRef})`
    : `${lead.propertyType || lead.propertyCategory} — ${lead.phase}`;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const payload = await readFileAsAttachment(file);
      setAttachment(payload);
      setRemoveExistingAttachment(false);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Invalid file.');
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = {
        leadId: lead.id,
        reportType: existingReport?.reportType || 'follow_up',
        contacted,
        contactMethod,
        lastContactedDate,
        lastContactedTime,
        customerResponsiveness,
        genuineInterest,
        interestLevel,
        decisionStage,
        inspectionRequested,
        expectedToVisit,
        expectedVisitDate,
        paymentTimeline,
        discussionSummary,
        customerResponse,
        nextAction,
        nextFollowUpDate,
        nextFollowUpTime,
        additionalRemarks,
        ...(attachment ? { attachment } : {}),
        ...(removeExistingAttachment ? { removeAttachment: true } : {}),
      };
      if (isEdit && existingReport) {
        await apiRequest(`/api/reports/${existingReport.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        notify('Report updated and resubmitted for CEO review.', 'success');
      } else {
        await apiRequest('/api/reports', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        notify('Follow-up report submitted — awaiting CEO review.', 'success');
      }
      await onSaved();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save report.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Report ${existingReport?.reportRef}` : 'Submit Follow-up Report'}
      subtitle="All submitted reports start as Pending CEO Review and are marked as staff-recorded updates."
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {existingReport?.reviewStatus === 'Requires Revision' && existingReport.reviewComment && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <span className="font-semibold">CEO Revision Note:</span> {existingReport.reviewComment}
          </div>
        )}

        {/* Section A — Auto-populated */}
        <section className="rounded-xl bg-[#F3F6FC] border border-[#2F6BFF]/25 p-4">
          <h3 className="text-xs font-semibold text-[#0B1530] uppercase tracking-wider mb-3">
            Section A — Lead &amp; Staff Reference (Auto-Populated)
          </h3>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-[#64748B] block">Customer Name</span>
              <span className="font-semibold text-[#0F172A]">{lead.customerName}</span>
            </div>
            <div>
              <span className="text-[#64748B] block">Phone Number</span>
              <span className="font-semibold text-[#0F172A] tabular-nums">{lead.customerPhone}</span>
            </div>
            <div>
              <span className="text-[#64748B] block">Lead Reference ID</span>
              <span className="font-mono font-semibold text-[#0B1530]">{lead.enquiryRef}</span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-[#64748B] block">Interested Property</span>
              <span className="font-semibold text-[#0F172A]">{interestedPropertyLabel}</span>
            </div>
            <div>
              <span className="text-[#64748B] block">Submitting Staff</span>
              <span className="font-semibold text-[#0F172A]">
                {user.fullName} {user.staffId ? `(${user.staffId})` : ''}
              </span>
            </div>
          </div>
        </section>

        {/* Section B — Contact Status */}
        <section>
          <h3 className="text-xs font-semibold text-[#0B1530] uppercase tracking-wider mb-3">
            Section B — Contact Status
          </h3>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Customer Contacted?</FieldLabel>
              <SelectInput value={contacted} onChange={(e) => setContacted(e.target.value as 'Yes' | 'No')}>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel required>Contact Method</FieldLabel>
              <SelectInput
                value={contactMethod}
                onChange={(e) => setContactMethod(e.target.value as FollowUpReportRecord['contactMethod'])}
              >
                <option value="Phone Call">Phone Call</option>
                <option value="WhatsApp">WhatsApp</option>
                <option value="Email">Email</option>
                <option value="Physical Meeting">Physical Meeting</option>
                <option value="SMS">SMS</option>
                <option value="Other">Other</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel required>Last Contacted Date</FieldLabel>
              <TextInput
                type="date"
                required
                value={lastContactedDate}
                onChange={(e) => setLastContactedDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Last Contacted Time</FieldLabel>
              <TextInput
                type="time"
                value={lastContactedTime}
                onChange={(e) => setLastContactedTime(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel required>Customer Responsiveness</FieldLabel>
              <SelectInput
                value={customerResponsiveness}
                onChange={(e) =>
                  setCustomerResponsiveness(e.target.value as FollowUpReportRecord['customerResponsiveness'])
                }
              >
                <option value="Very Responsive">Very Responsive</option>
                <option value="Responsive">Responsive</option>
                <option value="Not Responsive">Not Responsive</option>
                <option value="Yet to Respond">Yet to Respond</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel required>Genuine Interest Shown?</FieldLabel>
              <SelectInput
                value={genuineInterest}
                onChange={(e) => setGenuineInterest(e.target.value as FollowUpReportRecord['genuineInterest'])}
              >
                <option value="Yes">Yes</option>
                <option value="No">No</option>
                <option value="Undecided">Undecided</option>
              </SelectInput>
            </div>
          </div>
        </section>

        {/* Section C — Customer Progress */}
        <section>
          <h3 className="text-xs font-semibold text-[#0B1530] uppercase tracking-wider mb-3">
            Section C — Customer Progress
          </h3>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Interest Level</FieldLabel>
              <SelectInput
                value={interestLevel}
                onChange={(e) => setInterestLevel(e.target.value as FollowUpReportRecord['interestLevel'])}
              >
                <option value="High Interest">High Interest</option>
                <option value="Moderate Interest">Moderate Interest</option>
                <option value="Low Interest">Low Interest</option>
                <option value="Not Interested">Not Interested</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel required>Customer Decision Stage</FieldLabel>
              <SelectInput
                value={decisionStage}
                onChange={(e) => setDecisionStage(e.target.value as FollowUpReportRecord['decisionStage'])}
              >
                <option value="Initial Enquiry">Initial Enquiry</option>
                <option value="Information Requested">Information Requested</option>
                <option value="Considering Purchase">Considering Purchase</option>
                <option value="Ready for Inspection">Ready for Inspection</option>
                <option value="Negotiation">Negotiation</option>
                <option value="Payment Discussion">Payment Discussion</option>
                <option value="Purchase Completed">Purchase Completed</option>
                <option value="Not Proceeding">Not Proceeding</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel required>Inspection Requested?</FieldLabel>
              <SelectInput
                value={inspectionRequested}
                onChange={(e) => setInspectionRequested(e.target.value as 'Yes' | 'No')}
              >
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel required>Expected to Visit Estate?</FieldLabel>
              <SelectInput
                value={expectedToVisit}
                onChange={(e) => setExpectedToVisit(e.target.value as FollowUpReportRecord['expectedToVisit'])}
              >
                <option value="Not Yet Confirmed">Not Yet Confirmed</option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel>Expected Visit Date</FieldLabel>
              <TextInput
                type="date"
                value={expectedVisitDate}
                onChange={(e) => setExpectedVisitDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel required>Payment Timeline</FieldLabel>
              <SelectInput
                value={paymentTimeline}
                onChange={(e) => setPaymentTimeline(e.target.value as FollowUpReportRecord['paymentTimeline'])}
              >
                <option value="Immediately">Immediately</option>
                <option value="Within 7 Days">Within 7 Days</option>
                <option value="Within 30 Days">Within 30 Days</option>
                <option value="Within 3 Months">Within 3 Months</option>
                <option value="Later">Later</option>
                <option value="Not Specified">Not Specified</option>
              </SelectInput>
            </div>
          </div>
        </section>

        {/* Section D — Follow-up Report Details */}
        <section>
          <h3 className="text-xs font-semibold text-[#0B1530] uppercase tracking-wider mb-3">
            Section D — Follow-up Report Summary &amp; Next Steps
          </h3>
          <div className="space-y-4">
            <div>
              <FieldLabel required>Discussion Summary</FieldLabel>
              <TextAreaInput
                rows={3}
                required
                minLength={5}
                placeholder="Summarize what was discussed with the customer..."
                value={discussionSummary}
                onChange={(e) => setDiscussionSummary(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel required>Customer Response</FieldLabel>
              <TextAreaInput
                rows={2}
                required
                minLength={2}
                placeholder="Record the customer's exact feedback, objections, or questions..."
                value={customerResponse}
                onChange={(e) => setCustomerResponse(e.target.value)}
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <FieldLabel required>Next Action Required</FieldLabel>
                <SelectInput
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value as FollowUpReportRecord['nextAction'])}
                >
                  <option value="Call Again">Call Again</option>
                  <option value="Send Property Details">Send Property Details</option>
                  <option value="Schedule Inspection">Schedule Inspection</option>
                  <option value="Arrange Meeting">Arrange Meeting</option>
                  <option value="Follow Up on Payment">Follow Up on Payment</option>
                  <option value="Await Customer Response">Await Customer Response</option>
                  <option value="Other">Other</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Next Follow-up Date</FieldLabel>
                <TextInput
                  type="date"
                  value={nextFollowUpDate}
                  onChange={(e) => setNextFollowUpDate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>Next Follow-up Time</FieldLabel>
                <TextInput
                  type="time"
                  value={nextFollowUpTime}
                  onChange={(e) => setNextFollowUpTime(e.target.value)}
                />
              </div>
            </div>
            <div>
              <FieldLabel>Additional Remarks</FieldLabel>
              <TextAreaInput
                rows={2}
                placeholder="Optional internal notes or context for CEO review..."
                value={additionalRemarks}
                onChange={(e) => setAdditionalRemarks(e.target.value)}
              />
            </div>

            <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#0F172A] flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-[#2F6BFF]" />
                    Supporting Document (Optional)
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    PDF, JPG, PNG, or DOCX — maximum 5 MB. Stored privately for authorized download only.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#0B1530]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#0B1530] hover:bg-[#F3F6FC] cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>{attachment ? 'Replace File' : 'Attach File'}</span>
                  <input
                    type="file"
                    className="sr-only"
                    accept=".pdf,.jpg,.jpeg,.png,.docx"
                    onChange={handleFileChange}
                  />
                </label>
              </div>
              {fileError && <p className="mt-2 text-xs font-medium text-red-600">{fileError}</p>}
              {attachment && (
                <div className="mt-3 flex items-center justify-between rounded-lg bg-white border border-[#E2E8F0] px-3 py-2 text-xs">
                  <span className="truncate font-medium text-[#0B1530]">{attachment.originalName}</span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="text-red-600 hover:underline ml-2 shrink-0 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}
              {!attachment && existingReport?.attachment && !removeExistingAttachment && (
                <div className="mt-3 flex items-center justify-between rounded-lg bg-white border border-[#E2E8F0] px-3 py-2 text-xs">
                  <span className="truncate text-[#334155]">
                    Current file: <strong>{existingReport.attachment.originalName}</strong> (
                    {formatFileSize(existingReport.attachment.sizeBytes)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setRemoveExistingAttachment(true)}
                    className="text-red-600 hover:underline ml-2 shrink-0 cursor-pointer inline-flex items-center gap-1"
                  >
                    <X className="w-3 h-3" /> Remove
                  </button>
                </div>
              )}
            </div>

            <p className="text-[11px] text-[#64748B]">
              Submission Date: <strong className="text-[#0F172A]">{new Date().toLocaleDateString('en-NG')}</strong> (auto-recorded on server).
            </p>
          </div>
        </section>

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Submitting...' : isEdit ? 'Save & Resubmit Report' : 'Submit Follow-up Report'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AdditionalReportModal({
  open,
  onClose,
  lead,
  user,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  lead: LeadRecord | null;
  user: SafeUser;
  onSaved: () => Promise<void> | void;
}) {
  const { notify } = useToast();
  const today = new Date().toISOString().slice(0, 10);

  const [reportDate, setReportDate] = useState(today);
  const [contactMethod, setContactMethod] = useState<FollowUpReportRecord['contactMethod']>('Phone Call');
  const [discussionSummary, setDiscussionSummary] = useState('');
  const [customerResponse, setCustomerResponse] = useState('');
  const [decisionStage, setDecisionStage] =
    useState<FollowUpReportRecord['decisionStage']>('Considering Purchase');
  const [nextAction, setNextAction] = useState<FollowUpReportRecord['nextAction']>('Call Again');
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [additionalRemarks, setAdditionalRemarks] = useState('');
  const [attachment, setAttachment] = useState<AttachmentPayload | null>(null);
  const [fileError, setFileError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReportDate(today);
    setContactMethod('Phone Call');
    setDiscussionSummary('');
    setCustomerResponse('');
    setDecisionStage('Considering Purchase');
    setNextAction('Call Again');
    setNextFollowUpDate('');
    setAdditionalRemarks('');
    setAttachment(null);
    setFileError('');
  }, [open, today]);

  if (!lead) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setAttachment(await readFileAsAttachment(file));
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Invalid file.');
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          leadId: lead.id,
          reportType: 'additional',
          contacted: 'Yes',
          contactMethod,
          lastContactedDate: reportDate,
          lastContactedTime: new Date().toTimeString().slice(0, 5),
          customerResponsiveness: 'Responsive',
          genuineInterest: 'Undecided',
          interestLevel: 'Moderate Interest',
          decisionStage,
          inspectionRequested: nextAction === 'Schedule Inspection' ? 'Yes' : 'No',
          expectedToVisit: 'Not Yet Confirmed',
          paymentTimeline: 'Not Specified',
          discussionSummary,
          customerResponse,
          nextAction,
          nextFollowUpDate,
          additionalRemarks,
          ...(attachment ? { attachment } : {}),
        }),
      });
      notify('Additional follow-up report submitted — pending CEO review.', 'success');
      await onSaved();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit additional report.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Additional Follow-up Report"
      subtitle={`${lead.enquiryRef} — ${lead.customerName} • Adds a new chronological entry without overwriting earlier reports`}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl bg-[#F3F6FC] border border-[#2F6BFF]/25 p-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
          <div>
            <span className="text-[#64748B] block">Lead Ref</span>
            <span className="font-mono font-semibold text-[#0B1530]">{lead.enquiryRef}</span>
          </div>
          <div>
            <span className="text-[#64748B] block">Customer</span>
            <span className="font-semibold text-[#0F172A]">{lead.customerName}</span>
          </div>
          <div>
            <span className="text-[#64748B] block">Staff</span>
            <span className="font-semibold text-[#0F172A]">{user.fullName}</span>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Report / Contact Date</FieldLabel>
            <TextInput
              type="date"
              required
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel required>Contact Method</FieldLabel>
            <SelectInput
              value={contactMethod}
              onChange={(e) => setContactMethod(e.target.value as FollowUpReportRecord['contactMethod'])}
            >
              <option value="Phone Call">Phone Call</option>
              <option value="WhatsApp">WhatsApp</option>
              <option value="Email">Email</option>
              <option value="Physical Meeting">Physical Meeting</option>
              <option value="SMS">SMS</option>
              <option value="Other">Other</option>
            </SelectInput>
          </div>
        </div>

        <div>
          <FieldLabel required>Brief Discussion Summary</FieldLabel>
          <TextAreaInput
            rows={3}
            required
            minLength={5}
            placeholder="Describe this follow-up conversation..."
            value={discussionSummary}
            onChange={(e) => setDiscussionSummary(e.target.value)}
          />
        </div>

        <div>
          <FieldLabel required>Customer Response</FieldLabel>
          <TextAreaInput
            rows={2}
            required
            placeholder="How did the customer respond?"
            value={customerResponse}
            onChange={(e) => setCustomerResponse(e.target.value)}
          />
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel>Progress Update</FieldLabel>
            <SelectInput
              value={decisionStage}
              onChange={(e) => setDecisionStage(e.target.value as FollowUpReportRecord['decisionStage'])}
            >
              <option value="Initial Enquiry">Initial Enquiry</option>
              <option value="Information Requested">Information Requested</option>
              <option value="Considering Purchase">Considering Purchase</option>
              <option value="Ready for Inspection">Ready for Inspection</option>
              <option value="Negotiation">Negotiation</option>
              <option value="Payment Discussion">Payment Discussion</option>
              <option value="Purchase Completed">Purchase Completed</option>
              <option value="Not Proceeding">Not Proceeding</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Next Action</FieldLabel>
            <SelectInput
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value as FollowUpReportRecord['nextAction'])}
            >
              <option value="Call Again">Call Again</option>
              <option value="Send Property Details">Send Property Details</option>
              <option value="Schedule Inspection">Schedule Inspection</option>
              <option value="Arrange Meeting">Arrange Meeting</option>
              <option value="Follow Up on Payment">Follow Up on Payment</option>
              <option value="Await Customer Response">Await Customer Response</option>
              <option value="Other">Other</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Next Follow-up Date</FieldLabel>
            <TextInput
              type="date"
              value={nextFollowUpDate}
              onChange={(e) => setNextFollowUpDate(e.target.value)}
            />
          </div>
        </div>

        <div>
          <FieldLabel>Additional Remarks</FieldLabel>
          <TextAreaInput
            rows={2}
            value={additionalRemarks}
            onChange={(e) => setAdditionalRemarks(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#CBD5E1] px-3.5 py-2.5 bg-slate-50/70">
          <span className="text-xs text-[#64748B] truncate">
            {attachment ? `Attached: ${attachment.originalName}` : 'Optional file (PDF/JPG/PNG/DOCX, max 5 MB)'}
          </span>
          <label className="text-xs font-medium text-[#0B1530] hover:underline cursor-pointer shrink-0">
            {attachment ? 'Change File' : 'Attach File'}
            <input
              type="file"
              className="sr-only"
              accept=".pdf,.jpg,.jpeg,.png,.docx"
              onChange={handleFileChange}
            />
          </label>
        </div>
        {fileError && <p className="text-xs font-medium text-red-600">{fileError}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Submitting...' : 'Submit Additional Report'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ReportDetailModal({
  open,
  onClose,
  report,
  reviews,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  report: FollowUpReportRecord | null;
  reviews: ReportReviewRecord[];
  actions?: React.ReactNode;
}) {
  const { notify } = useToast();
  if (!report) return null;

  const history = reviews.filter((rv) => rv.reportId === report.id);
  const confirmedDate = report.reviewedAt ? new Date(report.reviewedAt) : null;

  const handleDownload = async () => {
    if (!report.attachment) return;
    try {
      await downloadAuthenticatedFile(
        `/api/reports/${report.id}/attachment`,
        report.attachment.originalName
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download attachment.', 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${report.reportType === 'additional' ? 'Additional Report' : 'Follow-up Report'} — ${report.reportRef}`}
      subtitle={`Lead ${report.leadRef} • ${report.customerName} • Staff-recorded submission`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* CEO Verification Indicator */}
        {report.reviewStatus === 'Confirmed by CEO' && (
          <div className="rounded-xl bg-[#0B1530] text-white p-4 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#2F6BFF]/25 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#93C5FD]" />
              </div>
              <div>
                <p className="text-xs font-bold tracking-wider uppercase text-[#93C5FD]">
                  Confirmed by CEO
                </p>
                <p className="text-sm font-semibold mt-0.5">{report.reviewedByName || 'CEO Administrator'}</p>
                {confirmedDate && (
                  <p className="text-xs text-[#EBF1FF]/85 tabular-nums mt-0.5">
                    {confirmedDate.toLocaleDateString('en-NG')} at {confirmedDate.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                )}
                {report.reviewComment && (
                  <p className="mt-2 text-xs text-[#F3F6FC] bg-white/10 rounded-lg px-3 py-2">
                    &ldquo;{report.reviewComment}&rdquo;
                  </p>
                )}
              </div>
            </div>
            <CheckCircle2 className="w-6 h-6 text-[#93C5FD] shrink-0" />
          </div>
        )}

        {report.reviewStatus === 'Requires Revision' && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-red-800">
            <p className="font-semibold text-sm">Requires Revision</p>
            <p className="mt-1">
              {report.reviewComment || 'The CEO requested updates to this report before confirmation.'}
            </p>
          </div>
        )}

        {report.reviewStatus === 'Retained' && (
          <div className="rounded-xl bg-sky-50 border border-sky-200 p-4 text-xs text-sky-900">
            <p className="font-semibold">Retained for Estate Records</p>
            {report.reviewComment && <p className="mt-1">{report.reviewComment}</p>}
          </div>
        )}

        {report.deletedAt && (
          <div className="rounded-xl bg-slate-100 border border-slate-300 p-3 text-xs text-slate-700">
            Soft-deleted by <strong>{report.deletedByName || 'User'}</strong> on{' '}
            {new Date(report.deletedAt).toLocaleString('en-NG')}. Audit history preserved.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
          <div className="flex flex-wrap items-center gap-2">
            <StatusText status={report.reviewStatus} />
            <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-[#475569] font-medium">
              {report.reportType === 'additional' ? 'Additional Follow-up' : 'Primary Follow-up'}
            </span>
          </div>
          <span className="text-xs text-[#64748B] tabular-nums">
            Submitted {new Date(report.createdAt).toLocaleString('en-NG')}
          </span>
        </div>

        {/* Details Grid */}
        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-[#64748B] block">Customer</span>
            <p className="font-semibold text-[#0F172A] mt-0.5">{report.customerName}</p>
            <p className="text-[#475569] tabular-nums">{report.customerPhone}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-[#64748B] block">Property &amp; Lead</span>
            <p className="font-semibold text-[#0F172A] mt-0.5">{report.interestedProperty}</p>
            <p className="font-mono text-[#0B1530]">{report.leadRef}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-[#64748B] block">Submitted By</span>
            <p className="font-semibold text-[#0F172A] mt-0.5">{report.staffName}</p>
            <p className="font-mono text-[#475569]">{report.staffCode}</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs border border-[#E2E8F0] rounded-xl p-4">
          <div>
            <span className="text-[#64748B]">Contacted:</span>{' '}
            <strong className="text-[#0F172A]">{report.contacted}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Method:</span>{' '}
            <strong className="text-[#0F172A]">{report.contactMethod}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Contact Date:</span>{' '}
            <strong className="text-[#0F172A] tabular-nums">
              {report.lastContactedDate} {report.lastContactedTime}
            </strong>
          </div>
          <div>
            <span className="text-[#64748B]">Responsiveness:</span>{' '}
            <strong className="text-[#0F172A]">{report.customerResponsiveness}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Genuine Interest:</span>{' '}
            <strong className="text-[#0F172A]">{report.genuineInterest}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Interest Level:</span>{' '}
            <strong className="text-[#0F172A]">{report.interestLevel}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Decision Stage:</span>{' '}
            <strong className="text-[#0F172A]">{report.decisionStage}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Inspection Req.:</span>{' '}
            <strong className="text-[#0F172A]">{report.inspectionRequested}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Visit Expected:</span>{' '}
            <strong className="text-[#0F172A]">
              {report.expectedToVisit}
              {report.expectedVisitDate ? ` (${report.expectedVisitDate})` : ''}
            </strong>
          </div>
          <div>
            <span className="text-[#64748B]">Payment Timeline:</span>{' '}
            <strong className="text-[#0F172A]">{report.paymentTimeline}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Next Action:</span>{' '}
            <strong className="text-[#0F172A]">{report.nextAction}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Next Follow-up:</span>{' '}
            <strong className="text-[#0F172A] tabular-nums">
              {report.nextFollowUpDate ? `${report.nextFollowUpDate} ${report.nextFollowUpTime || ''}` : 'Not set'}
            </strong>
          </div>
        </div>

        <div className="space-y-3 text-sm">
          <div>
            <h4 className="text-xs font-semibold text-[#64748B] uppercase tracking-wider mb-1">
              Discussion Summary
            </h4>
            <p className="rounded-xl bg-white border border-[#E2E8F0] p-3.5 text-[#0F172A] whitespace-pre-line">
              {report.discussionSummary}
            </p>
          </div>
          <div>
            <h4 className="text-xs font-semibold text-[#64748B] uppercase tracking-wider mb-1">
              Customer Response
            </h4>
            <p className="rounded-xl bg-white border border-[#E2E8F0] p-3.5 text-[#0F172A] whitespace-pre-line">
              {report.customerResponse}
            </p>
          </div>
          {report.additionalRemarks && (
            <div>
              <h4 className="text-xs font-semibold text-[#64748B] uppercase tracking-wider mb-1">
                Additional Remarks
              </h4>
              <p className="rounded-xl bg-slate-50 border border-[#E2E8F0] p-3 text-xs text-[#334155] whitespace-pre-line">
                {report.additionalRemarks}
              </p>
            </div>
          )}
        </div>

        {report.attachment && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F3F6FC] border border-[#2F6BFF]/25 p-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-5 h-5 text-[#0B1530] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F172A] truncate">
                  {report.attachment.originalName}
                </p>
                <p className="text-[11px] text-[#64748B]">
                  {formatFileSize(report.attachment.sizeBytes)} • Authorized Download
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={handleDownload}>
              <Download className="w-3.5 h-3.5" /> Download
            </Button>
          </div>
        )}

        {/* Review Audit Timeline */}
        {history.length > 0 && (
          <div className="pt-2 border-t border-[#E2E8F0]">
            <h4 className="text-xs font-semibold text-[#64748B] uppercase tracking-wider mb-2.5">
              Review &amp; Status History
            </h4>
            <div className="space-y-2">
              {history.map((rv) => (
                <div
                  key={rv.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#0F172A]">{rv.reviewerName}</span>{' '}
                    <span className="text-[#64748B]">({rv.reviewAction.replace(/_/g, ' ')})</span>
                    {rv.reviewComment && <p className="text-[#334155] mt-0.5">{rv.reviewComment}</p>}
                  </div>
                  <span className="text-[11px] text-[#64748B] tabular-nums shrink-0">
                    {new Date(rv.createdAt).toLocaleString('en-NG')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {actions && (
          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
            {actions}
          </div>
        )}
      </div>
    </Modal>
  );
}
