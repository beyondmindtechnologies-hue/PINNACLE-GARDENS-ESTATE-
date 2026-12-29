import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  FileText,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AnimatedNumber,
  Button,
  FieldLabel,
  KpiCard,
  Modal,
  SelectInput,
  StatusText,
  TextAreaInput,
  TextInput,
} from '../../components/ui.tsx';
import { ReportDetailModal } from '../../components/FollowUpReportForms.tsx';
import { apiRequest } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import type { FollowUpReportRecord } from '../../shared/types.ts';
import type { WorkspacePayload } from './types.ts';

type ReviewActionType = 'confirm' | 'request_revision' | 'retain' | 'delete';

export function AdminReportsReviewView({
  data,
  onRefresh,
}: {
  data: WorkspacePayload;
  onRefresh: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [staffFilter, setStaffFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'All' | 'follow_up' | 'additional'>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [viewingReport, setViewingReport] = useState<FollowUpReportRecord | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    report: FollowUpReportRecord;
    action: ReviewActionType;
  } | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [busy, setBusy] = useState(false);

  const reports = useMemo(() => data.followUpReports || [], [data.followUpReports]);
  const reviews = useMemo(() => data.reportReviews || [], [data.reportReviews]);
  const today = new Date().toISOString().slice(0, 10);

  const stats = useMemo(() => {
    const active = reports.filter((r) => !r.deletedAt);
    return {
      total: active.length,
      pending: active.filter((r) => r.reviewStatus === 'Pending CEO Review').length,
      confirmed: active.filter((r) => r.reviewStatus === 'Confirmed by CEO').length,
      revision: active.filter((r) => r.reviewStatus === 'Requires Revision').length,
      additional: active.filter((r) => r.reportType === 'additional').length,
      today: active.filter((r) => r.createdAt.slice(0, 10) === today).length,
    };
  }, [reports, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (staffFilter !== 'All' && r.staffUserId !== staffFilter) return false;
      if (statusFilter === 'Active Only' && r.deletedAt) return false;
      if (statusFilter !== 'All' && statusFilter !== 'Active Only' && r.reviewStatus !== statusFilter) return false;
      if (typeFilter !== 'All' && r.reportType !== typeFilter) return false;
      const submittedDate = r.createdAt.slice(0, 10);
      if (dateFrom && submittedDate < dateFrom) return false;
      if (dateTo && submittedDate > dateTo) return false;
      if (!q) return true;
      return (
        r.reportRef.toLowerCase().includes(q) ||
        r.leadRef.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.staffName.toLowerCase().includes(q) ||
        r.interestedProperty.toLowerCase().includes(q)
      );
    });
  }, [reports, search, staffFilter, statusFilter, typeFilter, dateFrom, dateTo]);

  const openReviewModal = (report: FollowUpReportRecord, action: ReviewActionType) => {
    setReviewTarget({ report, action });
    setReviewComment('');
  };

  const executeReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/reports/${reviewTarget.report.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action: reviewTarget.action,
          reviewComment: reviewComment.trim(),
        }),
      });
      const labelMap: Record<ReviewActionType, string> = {
        confirm: 'Report confirmed by CEO.',
        request_revision: 'Revision requested and staff notified.',
        retain: 'Report retained for estate records.',
        delete: 'Report soft-deleted (audit history preserved).',
      };
      notify(labelMap[reviewTarget.action], 'success');
      setReviewTarget(null);
      setReviewComment('');
      setViewingReport(null);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to apply review action.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const actionMeta: Record<ReviewActionType, { title: string; subtitle: string; btnLabel: string; variant: 'primary' | 'danger' | 'outline' }> = {
    confirm: {
      title: 'Confirm Follow-up Report',
      subtitle: 'Marks this report as officially verified by the CEO and notifies the submitting staff.',
      btnLabel: 'Confirm Report',
      variant: 'primary',
    },
    request_revision: {
      title: 'Request Revision',
      subtitle: 'Returns this report to staff with your feedback so they can update and resubmit it.',
      btnLabel: 'Send Revision Request',
      variant: 'outline',
    },
    retain: {
      title: 'Retain for Estate Records',
      subtitle: 'Locks this report from staff editing or deletion for long-term record keeping.',
      btnLabel: 'Retain Report',
      variant: 'primary',
    },
    delete: {
      title: 'Delete Report (Audit Preserved)',
      subtitle: 'Soft-deletes this report from active queues while keeping its full history in the audit trail.',
      btnLabel: 'Confirm Delete',
      variant: 'danger',
    },
  };

  return (
    <div className="space-y-6">
      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <KpiCard label="Total Reports" value={<AnimatedNumber value={stats.total} />} icon={<FileText className="w-5 h-5" />} tone="slate" />
        <KpiCard label="Pending Review" value={<AnimatedNumber value={stats.pending} />} icon={<Clock className="w-5 h-5" />} tone="amber" />
        <KpiCard label="Confirmed" value={<AnimatedNumber value={stats.confirmed} />} icon={<CheckCircle2 className="w-5 h-5" />} tone="emerald" />
        <KpiCard label="Needs Revision" value={<AnimatedNumber value={stats.revision} />} icon={<RotateCcw className="w-5 h-5" />} tone="rose" />
        <KpiCard label="Additional" value={<AnimatedNumber value={stats.additional} />} icon={<FilePlus2 className="w-5 h-5" />} tone="blue" />
        <KpiCard label="Submitted Today" value={<AnimatedNumber value={stats.today} />} icon={<Archive className="w-5 h-5" />} tone="emerald" />
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search report ID, customer, lead, staff..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E2E8F0] focus:border-[#2F6BFF] focus:outline-none"
          />
        </div>
        <SelectInput value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} className="py-2 text-xs">
          <option value="All">All Staff</option>
          {data.staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
        </SelectInput>
        <SelectInput value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="py-2 text-xs">
          <option value="All">All Statuses (incl. Deleted)</option>
          <option value="Active Only">Active Only</option>
          <option value="Pending CEO Review">Pending CEO Review</option>
          <option value="Confirmed by CEO">Confirmed by CEO</option>
          <option value="Requires Revision">Requires Revision</option>
          <option value="Retained">Retained</option>
          <option value="Deleted">Deleted (Audit View)</option>
        </SelectInput>
        <SelectInput
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'All' | 'follow_up' | 'additional')}
          className="py-2 text-xs"
        >
          <option value="All">All Report Types</option>
          <option value="follow_up">Primary Follow-up</option>
          <option value="additional">Additional Report</option>
        </SelectInput>
        <div className="flex items-center gap-1.5">
          <TextInput
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="py-2 px-2 text-xs"
          />
          <TextInput
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="py-2 px-2 text-xs"
          />
        </div>
      </div>

      {/* Reports Table */}
      <section className="rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-4 py-3 font-semibold">Report ID</th>
                <th className="px-4 py-3 font-semibold">Staff Member</th>
                <th className="px-4 py-3 font-semibold">Customer &amp; Lead</th>
                <th className="px-4 py-3 font-semibold">Property</th>
                <th className="px-4 py-3 font-semibold">Dates</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">CEO Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-[#64748B]">
                    No follow-up reports match your current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className={`hover:bg-[#F3F6FC] ${r.deletedAt ? 'opacity-70 bg-slate-50/60' : ''}`}>
                    <td className="px-4 py-3 font-mono text-xs text-[#0B1530] whitespace-nowrap">
                      {r.reportRef}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-semibold text-[#0F172A] text-xs">{r.staffName}</p>
                      <p className="font-mono text-[11px] text-[#64748B]">{r.staffCode}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0F172A] text-xs">{r.customerName}</p>
                      <p className="font-mono text-[11px] text-[#2F6BFF]">{r.leadRef}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#334155] max-w-[180px] truncate">
                      {r.interestedProperty}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-[#475569] tabular-nums whitespace-nowrap">
                      <div>Contact: {r.lastContactedDate}</div>
                      <div className="text-[#94A3B8]">Sent: {r.createdAt.slice(0, 10)}</div>
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {r.reportType === 'additional' ? 'Additional' : 'Follow-up'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText status={r.reviewStatus} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setViewingReport(r)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1530] hover:underline cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                      {!r.deletedAt && (
                        <>
                          {r.reviewStatus !== 'Confirmed by CEO' && (
                            <button
                              type="button"
                              onClick={() => openReviewModal(r, 'confirm')}
                              className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
                            >
                              Confirm
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openReviewModal(r, 'request_revision')}
                            className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                          >
                            Revise
                          </button>
                          {r.reviewStatus !== 'Retained' && (
                            <button
                              type="button"
                              onClick={() => openReviewModal(r, 'retain')}
                              className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                            >
                              Retain
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openReviewModal(r, 'delete')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Report Detail Modal with CEO Action Bar */}
      <ReportDetailModal
        open={Boolean(viewingReport)}
        onClose={() => setViewingReport(null)}
        report={viewingReport}
        reviews={reviews}
        actions={
          viewingReport && !viewingReport.deletedAt ? (
            <>
              <Button variant="outline" onClick={() => openReviewModal(viewingReport, 'request_revision')}>
                Request Revision
              </Button>
              <Button variant="outline" onClick={() => openReviewModal(viewingReport, 'retain')}>
                Retain Record
              </Button>
              <Button variant="danger" onClick={() => openReviewModal(viewingReport, 'delete')}>
                Delete
              </Button>
              <Button onClick={() => openReviewModal(viewingReport, 'confirm')}>
                <CheckCircle2 className="w-4 h-4" /> Confirm Report
              </Button>
            </>
          ) : (
            <Button onClick={() => setViewingReport(null)}>Close</Button>
          )
        }
      />

      {/* Review Decision / Soft-Delete Confirmation Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget ? actionMeta[reviewTarget.action].title : 'Review Report'}
        subtitle={reviewTarget ? `${reviewTarget.report.reportRef} — ${actionMeta[reviewTarget.action].subtitle}` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={executeReview} className="space-y-4">
          <div className="rounded-xl bg-[#F3F6FC] border border-[#E2E8F0] p-3 text-xs space-y-1">
            <div>
              Staff: <strong>{reviewTarget?.report.staffName}</strong> ({reviewTarget?.report.staffCode})
            </div>
            <div>
              Customer: <strong>{reviewTarget?.report.customerName}</strong> ({reviewTarget?.report.leadRef})
            </div>
          </div>
          <div>
            <FieldLabel required={reviewTarget?.action === 'request_revision'}>
              {reviewTarget?.action === 'request_revision'
                ? 'Revision Feedback for Staff'
                : 'Optional Review Comment'}
            </FieldLabel>
            <TextAreaInput
              rows={3}
              required={reviewTarget?.action === 'request_revision'}
              placeholder={
                reviewTarget?.action === 'request_revision'
                  ? 'Explain what details need to be clarified or updated...'
                  : 'Optional note recorded in the audit history and shared with staff...'
              }
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy}
              variant={reviewTarget ? actionMeta[reviewTarget.action].variant : 'primary'}
            >
              {busy ? 'Processing...' : reviewTarget ? actionMeta[reviewTarget.action].btnLabel : 'Submit'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
