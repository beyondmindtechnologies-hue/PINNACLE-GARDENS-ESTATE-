import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Columns3,
  CreditCard,
  List,
  Plus,
  RotateCcw,
  Search,
  Table2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  AnimatedNumber,
  Button,
  EmptyState,
  FieldLabel,
  KpiCard,
  Modal,
  SelectInput,
  StatusText,
  TextAreaInput,
  TextInput,
} from '../../components/ui.tsx';
import { apiRequest } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import {
  ESTATE_PHASE_OPTIONS,
  getBudgetOptionsForCategory,
  parseBudgetRange,
} from '../../shared/formOptions.ts';
import { formatCompactNaira, formatNaira, type EstatePhase, type LeadRecord, type LeadStage } from '../../shared/types.ts';
import type { WorkspacePayload } from './types.ts';

const CHART_COLORS = ['#2F6BFF', '#0B1530', '#0EA5E9', '#12B76A', '#F59E0B', '#64748B'];
const STAGES: LeadStage[] = ['New', 'Contacted', 'Inspection', 'Negotiation', 'Converted', 'Lost'];

export function AdminOverviewView({
  data,
  onNavigate,
}: {
  data: WorkspacePayload;
  onNavigate: (path: string) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);

  const kpis = useMemo(() => {
    const activeProps = data.properties.filter((p) => p.availability !== 'Archived' && p.availability !== 'Draft').length;
    const publishedProps = data.properties.filter((p) => p.availability === 'Published').length;
    const newLeads = data.leads.filter((l) => l.stage === 'New').length;
    const followUpLeads = data.leads.filter((l) => ['Contacted', 'Inspection', 'Negotiation'].includes(l.stage)).length;
    const convertedLeads = data.leads.filter((l) => l.stage === 'Converted').length;
    const lostLeads = data.leads.filter((l) => l.stage === 'Lost').length;
    const upcomingInspectionsList = data.inspections
      .filter((i) => ['Requested', 'Scheduled', 'Rescheduled'].includes(i.status))
      .sort((a, b) => a.preferredDate.localeCompare(b.preferredDate));
    const openTasksList = data.tasks
      .filter((t) => t.status === 'Open')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const overdueTasks = openTasksList.filter((t) => t.dueDate < today).length;
    const pendingPayments = data.payments.filter(
      (p) => p.verificationStatus === 'unverified' || p.status === 'Pending' || p.status === 'Partially Paid'
    ).length;
    const verifiedTotal = data.payments
      .filter((p) => p.verificationStatus === 'verified')
      .reduce((acc, p) => acc + p.amountPaid, 0);
    const activeStaff = data.staff.filter((s) => s.role === 'staff' && s.status === 'active').length;
    const totalStaff = data.staff.filter((s) => s.role === 'staff').length;
    const activeReports = (data.followUpReports || []).filter((r) => !r.deletedAt);
    const pendingReports = activeReports.filter((r) => r.reviewStatus === 'Pending CEO Review');
    const revisionReports = activeReports.filter((r) => r.reviewStatus === 'Requires Revision');

    return {
      activeProps,
      publishedProps,
      totalLeads: data.leads.length,
      newLeads,
      followUpLeads,
      convertedLeads,
      lostLeads,
      upcomingInspectionsList,
      openTasksList,
      overdueTasks,
      pendingPayments,
      verifiedTotal,
      activeStaff,
      totalStaff,
      pendingReports,
      revisionReports,
    };
  }, [data, today]);

  const sourceData = useMemo(() => {
    const counts = new Map<string, number>();
    data.leads.forEach((l) => counts.set(l.source, (counts.get(l.source) || 0) + 1));
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [data.leads]);

  const stageData = useMemo(
    () => STAGES.map((stage) => ({ name: stage, count: data.leads.filter((l) => l.stage === stage).length })),
    [data.leads]
  );

  const trendData = useMemo(() => {
    const map = new Map<string, number>();
    data.leads.forEach((l) => {
      const m = l.createdAt.slice(0, 7);
      map.set(m, (map.get(m) || 0) + 1);
    });
    const sorted = Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    return sorted.length > 0 ? sorted.map(([month, leads]) => ({ month, leads })) : [{ month: today.slice(0, 7), leads: 0 }];
  }, [data.leads, today]);

  const staffNameById = (id: string | null) =>
    id ? data.staff.find((s) => s.id === id)?.fullName || 'Assigned' : 'Unassigned';

  return (
    <div className="space-y-6">
      {/* Executive Welcome Strip */}
      <section className="rounded-2xl bg-[#0B1530] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#93C5FD]">Executive Summary</p>
          <h2 className="mt-1 text-2xl font-semibold text-white">Welcome back, {data.user.fullName}</h2>
          <p className="mt-1 text-sm text-[#CBD5E1]">
            {kpis.newLeads} new lead{kpis.newLeads === 1 ? '' : 's'} · {kpis.upcomingInspectionsList.length} upcoming inspection{kpis.upcomingInspectionsList.length === 1 ? '' : 's'} · {kpis.pendingReports.length} report{kpis.pendingReports.length === 1 ? '' : 's'} awaiting review
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <Button size="sm" onClick={() => onNavigate('/admin/crm')}>
            Open Leads &amp; CRM
          </Button>
          <button
            type="button"
            onClick={() => onNavigate('/admin/properties')}
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-white border border-white/18 text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            Manage Properties
          </button>
        </div>
      </section>

      {/* 8 Focused, Clickable Database-Backed KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Available Properties"
          value={<AnimatedNumber value={kpis.publishedProps} />}
          hint={`${kpis.activeProps} active · ${data.properties.length} total`}
          icon={<Building2 className="w-4 h-4" />}
          tone="blue"
          onClick={() => onNavigate('/admin/properties')}
        />
        <KpiCard
          label="Total Leads"
          value={<AnimatedNumber value={kpis.totalLeads} />}
          hint={`${kpis.newLeads} new · ${kpis.followUpLeads} in follow-up`}
          icon={<Users className="w-4 h-4" />}
          tone="navy"
          onClick={() => onNavigate('/admin/crm')}
        />
        <KpiCard
          label="Converted Leads"
          value={<AnimatedNumber value={kpis.convertedLeads} />}
          hint={`${kpis.lostLeads} lost`}
          icon={<TrendingUp className="w-4 h-4" />}
          tone="emerald"
          onClick={() => onNavigate('/admin/crm')}
        />
        <KpiCard
          label="Upcoming Inspections"
          value={<AnimatedNumber value={kpis.upcomingInspectionsList.length} />}
          hint={`${data.inspections.filter((i) => i.status === 'Requested').length} awaiting confirmation`}
          icon={<Calendar className="w-4 h-4" />}
          tone="amber"
          onClick={() => onNavigate('/admin/inspections')}
        />
        <KpiCard
          label="Verified Payments"
          value={formatCompactNaira(kpis.verifiedTotal)}
          hint={`${kpis.pendingPayments} pending verification`}
          icon={<CreditCard className="w-4 h-4" />}
          tone="emerald"
          onClick={() => onNavigate('/admin/payments')}
        />
        <KpiCard
          label="Pending Reports"
          value={<AnimatedNumber value={kpis.pendingReports.length} />}
          hint={`${kpis.revisionReports.length} need revision`}
          icon={<Clock className="w-4 h-4" />}
          tone="amber"
          onClick={() => onNavigate('/admin/reports-review')}
        />
        <KpiCard
          label="Active Staff"
          value={<AnimatedNumber value={kpis.activeStaff} />}
          hint={`${kpis.totalStaff} total staff`}
          icon={<CheckCircle2 className="w-4 h-4" />}
          tone="blue"
          onClick={() => onNavigate('/admin/staff')}
        />
        <KpiCard
          label="Overdue Tasks"
          value={<AnimatedNumber value={kpis.overdueTasks} />}
          hint={`${kpis.openTasksList.length} open follow-ups`}
          icon={<AlertTriangle className="w-4 h-4" />}
          tone={kpis.overdueTasks > 0 ? 'rose' : 'slate'}
          onClick={() => onNavigate('/admin/crm')}
        />
      </div>

      {/* Action Queues: Upcoming Inspections, Follow-up Tasks & Pending Reports */}
      <div className="grid lg:grid-cols-3 gap-5">
        <section className="rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-[#0B1530]">Upcoming Inspections</h3>
            <button type="button" onClick={() => onNavigate('/admin/inspections')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">
              View All
            </button>
          </div>
          {kpis.upcomingInspectionsList.length === 0 ? (
            <p className="text-xs text-[#667085] py-6">No upcoming inspections scheduled.</p>
          ) : (
            <div className="divide-y divide-[#EDF2F9]">
              {kpis.upcomingInspectionsList.slice(0, 5).map((insp) => (
                <div key={insp.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B1530] truncate">{insp.customerName}</p>
                    <p className="text-[11px] text-[#667085] truncate tabular-nums">
                      {insp.preferredDate} · {insp.preferredTime} · {staffNameById(insp.assignedStaffId)}
                    </p>
                  </div>
                  <StatusText status={insp.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-[#0B1530]">Pending Follow-up Reports</h3>
            <button type="button" onClick={() => onNavigate('/admin/reports-review')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">
              Review Queue
            </button>
          </div>
          {kpis.pendingReports.length === 0 ? (
            <p className="text-xs text-[#667085] py-6">No reports waiting for review.</p>
          ) : (
            <div className="divide-y divide-[#EDF2F9]">
              {kpis.pendingReports.slice(0, 5).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate('/admin/reports-review')}
                  className="w-full text-left py-2.5 flex items-center justify-between gap-2 hover:bg-[#F8FAFF] px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B1530] truncate">
                      {r.customerName} <span className="font-mono font-normal text-[#667085]">{r.reportRef}</span>
                    </p>
                    <p className="text-[11px] text-[#667085] truncate">{r.staffName} · {r.decisionStage}</p>
                  </div>
                  <StatusText status={r.reviewStatus} />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-[#0B1530]">Follow-up Tasks</h3>
            <button type="button" onClick={() => onNavigate('/admin/crm')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">
              Open CRM
            </button>
          </div>
          {kpis.openTasksList.length === 0 ? (
            <p className="text-xs text-[#667085] py-6">No open follow-up tasks right now.</p>
          ) : (
            <div className="divide-y divide-[#EDF2F9]">
              {kpis.openTasksList.slice(0, 5).map((t) => {
                const isOverdue = t.dueDate < today;
                return (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0B1530] truncate">{t.title}</p>
                      <p className="text-[11px] text-[#667085] truncate tabular-nums">
                        Due {t.dueDate} · {staffNameById(t.assignedStaffId)}
                      </p>
                    </div>
                    <StatusText status={isOverdue ? 'Overdue' : 'Open'} />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Live Database Charts */}
      <div className="grid lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <h3 className="text-base font-semibold text-[#0B1530] mb-4">Pipeline Stage Breakdown</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF6" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#667085' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#667085' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0B1530" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-4 rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <h3 className="text-base font-semibold text-[#0B1530] mb-4">Enquiry Trend</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF6" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#667085' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#667085' }} />
                <Tooltip />
                <Area type="monotone" dataKey="leads" stroke="#2F6BFF" strokeWidth={2} fill="#DBEAFE" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-3 rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <h3 className="text-base font-semibold text-[#0B1530] mb-4">Leads by Source</h3>
          {sourceData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-[#667085] text-center px-3">
              Lead sources appear here once enquiries arrive.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={sourceData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                    {sourceData.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Recent Leads & Activity */}
      <div className="grid lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-[#0B1530]">Recent Leads</h3>
            <button type="button" onClick={() => onNavigate('/admin/crm')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">
              Open CRM
            </button>
          </div>
          {data.leads.length === 0 ? (
            <EmptyState title="No leads yet" description="Website enquiries and staff-logged leads appear here automatically." />
          ) : (
            <div className="divide-y divide-[#EDF2F9]">
              {data.leads.slice(0, 6).map((l) => (
                <div key={l.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B1530] truncate">{l.customerName}</p>
                    <p className="text-xs text-[#667085] truncate">{l.enquiryType} · {l.phase} · {l.source}</p>
                  </div>
                  <StatusText status={l.stage} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-[#0B1530]">Recent Activity</h3>
            <button type="button" onClick={() => onNavigate('/admin/staff')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">
              Staff Overview
            </button>
          </div>
          {data.activities.length === 0 ? (
            <EmptyState title="No activity recorded" description="Staff actions and system updates appear here with clear origin labels." />
          ) : (
            <div className="divide-y divide-[#EDF2F9]">
              {data.activities.slice(0, 6).map((a) => (
                <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0B1530] truncate">{a.type} · {a.staffName}</p>
                    <p className="text-xs text-[#667085] truncate">{a.summary}</p>
                  </div>
                  <StatusText status={a.origin === 'manual' ? 'Manual' : 'System'} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function AdminCrmView({
  data,
  onRefresh,
}: {
  data: WorkspacePayload;
  onRefresh: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [view, setView] = useState<'kanban' | 'table' | 'list'>('kanban');
  const [q, setQ] = useState('');
  const [stageFilter, setStageFilter] = useState('All');
  const [staffFilter, setStaffFilter] = useState('All');
  const [propertyFilter, setPropertyFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<LeadRecord | null>(null);
  const [assignId, setAssignId] = useState('');
  const [assignReason, setAssignReason] = useState('');
  const [leadNotesDraft, setLeadNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // Create lead fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [type, setType] = useState<'Purchase' | 'Land' | 'Rental' | 'Investment' | 'Consultation'>('Land');
  const [phase, setPhase] = useState<EstatePhase>('Phase 2');
  const [budget, setBudget] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return data.leads.filter((l) => {
      if (stageFilter !== 'All' && l.stage !== stageFilter) return false;
      if (staffFilter === 'Unassigned' && l.assignedStaffId) return false;
      if (staffFilter !== 'All' && staffFilter !== 'Unassigned' && l.assignedStaffId !== staffFilter) return false;
      if (propertyFilter !== 'All' && l.propertyId !== propertyFilter) return false;
      const createdDate = l.createdAt.slice(0, 10);
      if (dateFrom && createdDate < dateFrom) return false;
      if (dateTo && createdDate > dateTo) return false;
      if (!query) return true;
      return (
        l.customerName.toLowerCase().includes(query) ||
        l.enquiryRef.toLowerCase().includes(query) ||
        l.customerPhone.toLowerCase().includes(query) ||
        l.propertyCategory.toLowerCase().includes(query)
      );
    });
  }, [data.leads, q, stageFilter, staffFilter, propertyFilter, dateFrom, dateTo]);

  const hasFilters = Boolean(q || stageFilter !== 'All' || staffFilter !== 'All' || propertyFilter !== 'All' || dateFrom || dateTo);

  const resetFilters = () => {
    setQ('');
    setStageFilter('All');
    setStaffFilter('All');
    setPropertyFilter('All');
    setDateFrom('');
    setDateTo('');
  };

  const openLeadModal = (l: LeadRecord) => {
    setSelectedLead(l);
    setAssignId(l.assignedStaffId || '');
    setLeadNotesDraft(l.notes || '');
  };

  const activeStaff = data.staff.filter((s) => s.status === 'active');
  const staffNameById = (id: string | null) =>
    id ? data.staff.find((s) => s.id === id)?.fullName || 'Unknown' : 'Unassigned';

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const budgetOpts = getBudgetOptionsForCategory(type === 'Purchase' ? 'House' : type);
    const parsedBudget = parseBudgetRange(budget, budgetOpts);
    try {
      await apiRequest('/api/leads', {
        method: 'POST',
        body: JSON.stringify({
          fullName: name,
          phone,
          email,
          enquiryType: type,
          propertyCategory: type,
          propertyType: type,
          phase: phase || 'Other',
          minBudget: parsedBudget ? parsedBudget.min : null,
          maxBudget: parsedBudget ? parsedBudget.max : null,
          source: 'Walk-in',
          notes: [budget ? `Budget Range: ${budget}` : '', notes.trim()].filter(Boolean).join('\n'),
        }),
      });
      notify('Lead added to CRM.', 'success');
      setCreateOpen(false);
      setName(''); setPhone(''); setEmail(''); setBudget(''); setNotes('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to add lead.', 'error');
    }
  };

  const handleAssign = async () => {
    if (!selectedLead) return;
    try {
      await apiRequest(`/api/admin/leads/${selectedLead.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          assignedStaffId: assignId || null,
          reason: assignReason,
        }),
      });
      notify('Lead assignment updated.', 'success');
      setAssignReason('');
      await onRefresh();
      setSelectedLead((prev) => (prev ? { ...prev, assignedStaffId: assignId || null } : null));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Assignment failed.', 'error');
    }
  };

  const handleStage = async (leadId: string, stage: LeadStage) => {
    try {
      await apiRequest(`/api/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      notify(`Lead moved to ${stage}.`, 'success');
      await onRefresh();
      if (selectedLead?.id === leadId) setSelectedLead((prev) => (prev ? { ...prev, stage } : null));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to change stage.', 'error');
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedLead) return;
    setSavingNotes(true);
    try {
      await apiRequest(`/api/leads/${selectedLead.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ notes: leadNotesDraft }),
      });
      notify('Lead notes updated.', 'success');
      setSelectedLead((prev) => (prev ? { ...prev, notes: leadNotesDraft } : null));
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save notes.', 'error');
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E5ECF6] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search leads by name, ref, or phone..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[#DCE5F4] focus:border-[#2F6BFF] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#F2F4F7] rounded-xl">
              <button type="button" onClick={() => setView('kanban')} className={`p-1.5 rounded-lg cursor-pointer ${view === 'kanban' ? 'bg-white shadow-xs text-[#0B1530]' : 'text-[#667085]'}`} aria-label="Kanban view"><Columns3 className="w-4 h-4" /></button>
              <button type="button" onClick={() => setView('table')} className={`p-1.5 rounded-lg cursor-pointer ${view === 'table' ? 'bg-white shadow-xs text-[#0B1530]' : 'text-[#667085]'}`} aria-label="Table view"><Table2 className="w-4 h-4" /></button>
              <button type="button" onClick={() => setView('list')} className={`p-1.5 rounded-lg cursor-pointer ${view === 'list' ? 'bg-white shadow-xs text-[#0B1530]' : 'text-[#667085]'}`} aria-label="List view"><List className="w-4 h-4" /></button>
            </div>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4" />
              Create Lead
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EDF2F9]">
          <SelectInput className="w-36 py-1.5 text-xs" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
            <option value="All">All Stages</option>
            {STAGES.map((s) => <option key={s}>{s}</option>)}
          </SelectInput>
          <SelectInput className="w-44 py-1.5 text-xs" value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)}>
            <option value="All">All Staff</option>
            <option value="Unassigned">Unassigned</option>
            {data.staff.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
          </SelectInput>
          <SelectInput className="w-48 py-1.5 text-xs" value={propertyFilter} onChange={(e) => setPropertyFilter(e.target.value)}>
            <option value="All">All Properties</option>
            {data.properties.map((p) => <option key={p.id} value={p.id}>{p.referenceCode} · {p.title}</option>)}
          </SelectInput>
          <input
            type="date"
            aria-label="Filter leads from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-xl border border-[#DCE5F4] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
          />
          <input
            type="date"
            aria-label="Filter leads to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-xl border border-[#DCE5F4] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
          />
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#475467] hover:text-[#0B1530] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          )}
          <span className="ml-auto text-xs text-[#667085] tabular-nums">
            {filtered.length} of {data.leads.length} lead{data.leads.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {view === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-3.5 overflow-x-auto">
          {STAGES.map((stage) => {
            const items = filtered.filter((l) => l.stage === stage);
            return (
              <div key={stage} className="rounded-2xl bg-white border border-[#E5ECF6] p-3 flex flex-col min-h-[240px]">
                <div className="flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-[#EDF2F9]">
                  <span className="text-xs font-semibold text-[#0B1530]">{stage}</span>
                  <span className="text-xs font-mono text-[#667085] tabular-nums">{items.length}</span>
                </div>
                <div className="space-y-2 flex-1">
                  {items.map((l) => (
                    <button
                      type="button"
                      key={l.id}
                      onClick={() => openLeadModal(l)}
                      className="w-full text-left rounded-xl border border-[#E5ECF6] bg-[#F8FAFC] p-3 hover:border-[#2F6BFF] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#0B1530] truncate">{l.customerName}</p>
                      <p className="text-[11px] text-[#667085] truncate mt-0.5">{l.enquiryType} · {l.phase}</p>
                      <p className="text-[11px] text-[#2F6BFF] font-mono mt-1">{l.enquiryRef}</p>
                      <p className="text-[11px] text-[#667085] mt-1 truncate">{staffNameById(l.assignedStaffId)}</p>
                    </button>
                  ))}
                  {items.length === 0 && <p className="text-[11px] text-[#98A2B3] text-center py-6">No leads</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === 'table' && (
        <div className="rounded-2xl bg-white border border-[#E5ECF6] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F8FAFC] text-xs text-[#667085] border-b border-[#E5ECF6]">
              <tr>
                <th className="px-4 py-3 font-medium">Ref</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Interest</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium">Assigned</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium">Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F9]">
              {filtered.map((l) => (
                <tr key={l.id} onClick={() => openLeadModal(l)} className="hover:bg-[#F8FAFF] cursor-pointer">
                  <td className="px-4 py-3 font-mono text-xs text-[#0B1530] whitespace-nowrap">{l.enquiryRef}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0B1530]">{l.customerName}</div>
                    <div className="text-xs text-[#667085] tabular-nums">{l.customerPhone}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{l.enquiryType} · {l.phase}</td>
                  <td className="px-4 py-3 text-xs text-[#667085]">{l.source}</td>
                  <td className="px-4 py-3 text-xs">{staffNameById(l.assignedStaffId)}</td>
                  <td className="px-4 py-3 text-xs tabular-nums text-[#667085] whitespace-nowrap">{l.createdAt.slice(0, 10)}</td>
                  <td className="px-4 py-3"><StatusText status={l.stage} /></td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-[#667085]">No matching leads.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {view === 'list' && (
        <div className="space-y-2.5">
          {filtered.map((l) => (
            <button
              type="button"
              key={l.id}
              onClick={() => openLeadModal(l)}
              className="w-full text-left rounded-xl bg-white border border-[#E5ECF6] p-4 flex flex-wrap items-center justify-between gap-3 hover:border-[#2F6BFF] cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold text-[#0B1530]">{l.customerName} <span className="font-mono text-xs text-[#2F6BFF] font-normal">{l.enquiryRef}</span></p>
                <p className="text-xs text-[#667085] tabular-nums">{l.customerPhone} · {l.enquiryType} · {l.phase} · {staffNameById(l.assignedStaffId)}</p>
              </div>
              <StatusText status={l.stage} />
            </button>
          ))}
          {filtered.length === 0 && <EmptyState title="No leads found" description="Try clearing your filters or create a new lead." />}
        </div>
      )}

      {/* Create Lead Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create CRM Lead">
        <form onSubmit={handleCreateLead} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><FieldLabel required>Customer Full Name</FieldLabel><TextInput required value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><FieldLabel required>Phone</FieldLabel><TextInput required value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><FieldLabel>Email</FieldLabel><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><FieldLabel>Enquiry Type</FieldLabel><SelectInput value={type} onChange={(e) => { setType(e.target.value as typeof type); setBudget(''); }}><option>Land</option><option>Purchase</option><option>Rental</option><option>Investment</option><option>Consultation</option></SelectInput></div>
          <div><FieldLabel>Phase</FieldLabel><SelectInput value={phase} onChange={(e) => setPhase(e.target.value as EstatePhase)}><option value="">Select estate phase</option>{ESTATE_PHASE_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}</SelectInput></div>
          <div className="sm:col-span-2">
            <FieldLabel>Estimated Budget Range</FieldLabel>
            <SelectInput value={budget} onChange={(e) => setBudget(e.target.value)}>
              <option value="">Select budget range</option>
              {getBudgetOptionsForCategory(type === 'Purchase' ? 'House' : type).map((b) => (
                <option key={b.label} value={b.label}>{b.label}</option>
              ))}
            </SelectInput>
          </div>
          <div className="sm:col-span-2"><FieldLabel>Notes</FieldLabel><TextAreaInput rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <div className="sm:col-span-2"><Button type="submit" className="w-full">Add Lead</Button></div>
        </form>
      </Modal>

      {/* Lead Detail, Notes & Assignment Modal */}
      <Modal open={Boolean(selectedLead)} onClose={() => setSelectedLead(null)} title={selectedLead?.customerName || 'Lead'} subtitle={selectedLead?.enquiryRef}>
        {selectedLead && (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-3 text-xs bg-[#F8FAFC] border border-[#E5ECF6] rounded-xl p-4">
              <div><span className="text-[#667085]">Phone:</span> <strong className="tabular-nums">{selectedLead.customerPhone}</strong></div>
              <div><span className="text-[#667085]">Email:</span> <strong>{selectedLead.customerEmail || '—'}</strong></div>
              <div><span className="text-[#667085]">Interest:</span> <strong>{selectedLead.enquiryType} ({selectedLead.phase})</strong></div>
              <div><span className="text-[#667085]">Budget:</span> <strong className="tabular-nums">{selectedLead.maxBudget ? formatNaira(selectedLead.maxBudget) : '—'}</strong></div>
              <div><span className="text-[#667085]">Payment Plan:</span> <strong>{selectedLead.paymentPreference || '—'}</strong></div>
              <div><span className="text-[#667085]">Source:</span> <strong>{selectedLead.source}</strong></div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 items-end border-t border-[#EDF2F9] pt-4">
              <div>
                <FieldLabel>Pipeline Stage</FieldLabel>
                <SelectInput value={selectedLead.stage} onChange={(e) => handleStage(selectedLead.id, e.target.value as LeadStage)}>
                  {STAGES.map((s) => <option key={s}>{s}</option>)}
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Assign Staff Member</FieldLabel>
                <SelectInput value={assignId} onChange={(e) => setAssignId(e.target.value)}>
                  <option value="">Unassigned</option>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.fullName} ({s.role})</option>
                  ))}
                </SelectInput>
              </div>
              <div className="sm:col-span-2 flex gap-2">
                <TextInput placeholder="Optional reassignment reason..." value={assignReason} onChange={(e) => setAssignReason(e.target.value)} />
                <Button onClick={handleAssign}>Assign</Button>
              </div>
            </div>

            <div className="border-t border-[#EDF2F9] pt-4 space-y-2">
              <FieldLabel>Enquiry &amp; Follow-up Notes</FieldLabel>
              <TextAreaInput
                rows={3}
                value={leadNotesDraft}
                onChange={(e) => setLeadNotesDraft(e.target.value)}
                placeholder="Record management notes for this lead..."
              />
              <Button size="sm" variant="outline" disabled={savingNotes} onClick={handleSaveNotes}>
                {savingNotes ? 'Saving...' : 'Save Notes'}
              </Button>
            </div>

            {data.assignments.filter((a) => a.leadId === selectedLead.id).length > 0 && (
              <div className="border-t border-[#EDF2F9] pt-4">
                <h4 className="text-xs font-semibold text-[#0B1530] mb-2">Assignment History</h4>
                <div className="space-y-1.5 text-xs text-[#667085]">
                  {data.assignments.filter((a) => a.leadId === selectedLead.id).map((a) => (
                    <div key={a.id} className="flex justify-between">
                      <span>{staffNameById(a.fromStaffId)} → <strong className="text-[#0B1530]">{staffNameById(a.toStaffId)}</strong></span>
                      <span className="tabular-nums">{a.createdAt.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.activities.filter((a) => a.leadId === selectedLead.id).length > 0 && (
              <div className="border-t border-[#EDF2F9] pt-4">
                <h4 className="text-xs font-semibold text-[#0B1530] mb-2">Lead Activity</h4>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pge-scroll text-xs">
                  {data.activities.filter((a) => a.leadId === selectedLead.id).map((a) => (
                    <div key={a.id} className="flex items-start justify-between gap-2 py-1 border-b border-[#F2F4F7]">
                      <span className="text-[#344054]"><strong>{a.type}</strong> · {a.summary}</span>
                      <span className="font-mono text-[11px] text-[#98A2B3] shrink-0">{a.createdAt.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
