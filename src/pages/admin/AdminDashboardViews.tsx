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
  Inbox,
  List,
  Plus,
  Search,
  Table2,
  TrendingUp,
  UserCheck,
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
    const activeProps = data.properties.filter((p) => p.availability === 'Published').length;
    const pendingPayments = data.payments.filter((p) => p.verificationStatus === 'unverified' || p.status === 'Pending' || p.status === 'Partially Paid').length;
    const verifiedTotal = data.payments
      .filter((p) => p.verificationStatus === 'verified')
      .reduce((acc, p) => acc + p.amountPaid, 0);
    const overdueTasks = data.tasks.filter((t) => t.status === 'Open' && t.dueDate < today).length;
    const inspRequests = data.inspections.filter((i) => i.status === 'Requested').length;
    const upcomingInsp = data.inspections.filter((i) => ['Requested', 'Scheduled'].includes(i.status)).length;
    const activeStaff = data.staff.filter((s) => s.role === 'staff' && s.status === 'active').length;
    const totalStaff = data.staff.filter((s) => s.role === 'staff').length;
    const activeReports = (data.followUpReports || []).filter((r) => !r.deletedAt);
    const pendingReports = activeReports.filter((r) => r.reviewStatus === 'Pending CEO Review');
    const confirmedReports = activeReports.filter((r) => r.reviewStatus === 'Confirmed by CEO').length;
    const revisionReports = activeReports.filter((r) => r.reviewStatus === 'Requires Revision');

    return {
      totalLeads: data.leads.length,
      newLeads: data.leads.filter((l) => l.stage === 'New').length,
      customers: data.customers.length,
      activeProps,
      enquiries: data.leads.filter((l) => l.source === 'Website').length,
      sales: data.sales.length,
      pendingPayments,
      verifiedTotal,
      inspRequests,
      upcomingInsp,
      activeStaff,
      totalStaff,
      overdueTasks,
      pendingReports,
      confirmedReports,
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

  const phaseData = useMemo(
    () =>
      (['Phase 1', 'Phase 2', 'Phase 3'] as const).map((phase) => ({
        name: phase,
        properties: data.properties.filter((p) => p.phase === phase && p.availability === 'Published').length,
        leads: data.leads.filter((l) => l.phase === phase).length,
      })),
    [data.properties, data.leads]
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

  return (
    <div className="space-y-6">
      {/* Executive Welcome Banner */}
      <section className="rounded-3xl bg-gradient-to-r from-[#0B1530] via-[#132247] to-[#1D3B8B] text-white p-6 sm:p-7 shadow-[0_18px_42px_-22px_rgba(11,21,48,0.55)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#93C5FD]">Executive Overview</p>
          <h2 className="mt-1 pge-type-page text-white">Welcome, CEO</h2>
          <p className="mt-1.5 text-sm text-[#CBD5E1]">
            Monitor estate operations, leads, inspections, revenue verification, and staff accountability in real time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <Button size="sm" onClick={() => onNavigate('/admin/crm')}>
            View CRM Pipeline
          </Button>
          <button
            type="button"
            onClick={() => onNavigate('/admin/reports-review')}
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            Review Reports ({kpis.pendingReports.length})
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Leads" value={<AnimatedNumber value={kpis.totalLeads} />} hint={`${kpis.newLeads} new`} icon={<Users className="w-5 h-5" />} tone="blue" />
        <KpiCard label="Customers" value={<AnimatedNumber value={kpis.customers} />} hint={`${kpis.enquiries} website enquiries`} icon={<UserCheck className="w-5 h-5" />} tone="navy" />
        <KpiCard label="Published Properties" value={<AnimatedNumber value={kpis.activeProps} />} hint={`${data.properties.length} total inventory`} icon={<Building2 className="w-5 h-5" />} tone="blue" />
        <KpiCard label="Verified Payments" value={formatCompactNaira(kpis.verifiedTotal)} hint={`${kpis.pendingPayments} pending verification`} icon={<CreditCard className="w-5 h-5" />} tone="emerald" />
        <KpiCard label="Sales Records" value={<AnimatedNumber value={kpis.sales} />} icon={<TrendingUp className="w-5 h-5" />} tone="slate" />
        <KpiCard label="Inspection Requests" value={<AnimatedNumber value={kpis.inspRequests} />} hint={`${kpis.upcomingInsp} upcoming`} icon={<Calendar className="w-5 h-5" />} tone="amber" />
        <KpiCard label="Staff Team" value={<AnimatedNumber value={kpis.activeStaff} />} hint={`${kpis.totalStaff} total staff`} icon={<Inbox className="w-5 h-5" />} tone="blue" />
        <KpiCard label="Overdue Tasks" value={<AnimatedNumber value={kpis.overdueTasks} />} icon={<AlertTriangle className="w-5 h-5" />} tone="rose" />
        <KpiCard label="Pending Reports" value={<AnimatedNumber value={kpis.pendingReports.length} />} hint={`${kpis.revisionReports.length} need revision`} icon={<Clock className="w-5 h-5" />} tone="amber" />
        <KpiCard label="Confirmed Reports" value={<AnimatedNumber value={kpis.confirmedReports} />} hint="CEO verified" icon={<CheckCircle2 className="w-5 h-5" />} tone="emerald" />
      </div>

      {/* CEO Report Review Panels */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="pge-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[18px] font-semibold text-[#0B1530]">Pending Follow-up Reports</h2>
            <button type="button" onClick={() => onNavigate('/admin/reports-review')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">
              Review Queue
            </button>
          </div>
          {kpis.pendingReports.length === 0 ? (
            <p className="text-xs text-[#667085] py-4">No reports waiting for CEO review right now.</p>
          ) : (
            <div className="divide-y divide-[#EDF2F9]">
              {kpis.pendingReports.slice(0, 5).map((r) => (
                <div key={r.id} onClick={() => onNavigate('/admin/reports-review')} className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#F3F6FC] px-2 -mx-2 rounded-lg transition-colors">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B1530] truncate">
                      {r.customerName} <span className="font-mono font-normal text-[#667085]">{r.reportRef}</span>
                    </p>
                    <p className="text-[11px] text-[#667085] truncate">{r.staffName} · {r.decisionStage}</p>
                  </div>
                  <StatusText status={r.reviewStatus} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="pge-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[18px] font-semibold text-[#0B1530]">Reports Requiring Revision</h2>
            <button type="button" onClick={() => onNavigate('/admin/reports-review')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">
              Open Review
            </button>
          </div>
          {kpis.revisionReports.length === 0 ? (
            <p className="text-xs text-[#667085] py-4">No reports currently awaiting staff revision.</p>
          ) : (
            <div className="divide-y divide-[#EDF2F9]">
              {kpis.revisionReports.slice(0, 5).map((r) => (
                <div key={r.id} onClick={() => onNavigate('/admin/reports-review')} className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#F3F6FC] px-2 -mx-2 rounded-lg transition-colors">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B1530] truncate">
                      {r.customerName} <span className="font-mono font-normal text-[#667085]">{r.reportRef}</span>
                    </p>
                    <p className="text-[11px] text-[#667085] truncate">{r.staffName} · {r.reviewComment || 'Feedback sent'}</p>
                  </div>
                  <StatusText status={r.reviewStatus} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 pge-card p-5">
          <h2 className="text-[18px] font-semibold text-[#0B1530] mb-4">Leads by Source</h2>
          {sourceData.length === 0 ? (
            <EmptyState title="No leads recorded yet" description="Customer enquiries and staff-created leads will populate this chart live." />
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={sourceData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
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

        <section className="lg:col-span-7 pge-card p-5">
          <h2 className="text-[18px] font-semibold text-[#0B1530] mb-4">Enquiry Trend (Monthly)</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF6" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#667085' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#667085' }} />
                <Tooltip />
                <Area type="monotone" dataKey="leads" stroke="#2F6BFF" strokeWidth={2.5} fill="#DBEAFE" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 pge-card p-5">
          <h2 className="text-[18px] font-semibold text-[#0B1530] mb-4">Pipeline Stage Breakdown</h2>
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

        <section className="lg:col-span-6 pge-card p-5">
          <h2 className="text-[18px] font-semibold text-[#0B1530] mb-4">Phase Performance</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={phaseData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF6" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#667085' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#667085' }} />
                <Tooltip />
                <Bar dataKey="properties" name="Published Listings" fill="#2F6BFF" radius={[6, 6, 0, 0]} />
                <Bar dataKey="leads" name="Leads" fill="#0B1530" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Operational Lists */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[18px] font-semibold text-[#0F172A]">Recent Leads</h2>
            <button type="button" onClick={() => onNavigate('/admin/crm')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">Open CRM</button>
          </div>
          {data.leads.length === 0 ? (
            <EmptyState title="No leads yet" description="Enquiries from the customer portal and staff portal appear here instantly." />
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {data.leads.slice(0, 6).map((l) => (
                <div key={l.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0F172A] truncate">{l.customerName}</p>
                    <p className="text-xs text-[#64748B] truncate">{l.enquiryType} · {l.phase} · {l.source}</p>
                  </div>
                  <StatusText status={l.stage} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[18px] font-semibold text-[#0F172A]">Recent System &amp; Staff Activities</h2>
            <button type="button" onClick={() => onNavigate('/admin/staff')} className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer">Staff Spotter</button>
          </div>
          {data.activities.length === 0 ? (
            <EmptyState title="No activity recorded" description="System events and manually logged staff calls appear here with clear origin labels." />
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {data.activities.slice(0, 6).map((a) => (
                <div key={a.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] truncate">{a.type} — {a.staffName}</p>
                    <p className="text-xs text-[#64748B] truncate">{a.summary}</p>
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
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<LeadRecord | null>(null);
  const [assignId, setAssignId] = useState('');
  const [assignReason, setAssignReason] = useState('');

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
      if (!query) return true;
      return (
        l.customerName.toLowerCase().includes(query) ||
        l.enquiryRef.toLowerCase().includes(query) ||
        l.customerPhone.toLowerCase().includes(query) ||
        l.propertyCategory.toLowerCase().includes(query)
      );
    });
  }, [data.leads, q, stageFilter]);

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
      await onRefresh();
      if (selectedLead?.id === leadId) setSelectedLead((prev) => (prev ? { ...prev, stage } : null));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to change stage.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2E8F0] rounded-2xl p-4">
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search leads by name, ref or phone..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[#E2E8F0] focus:border-[#2F6BFF] focus:outline-none"
            />
          </div>
          <SelectInput className="w-36 py-2 text-xs" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
            <option value="All">All Stages</option>
            {STAGES.map((s) => <option key={s}>{s}</option>)}
          </SelectInput>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl">
            <button type="button" onClick={() => setView('kanban')} className={`p-1.5 rounded-lg cursor-pointer ${view === 'kanban' ? 'bg-white shadow-xs text-[#0B1530]' : 'text-[#64748B]'}`} aria-label="Kanban view"><Columns3 className="w-4 h-4" /></button>
            <button type="button" onClick={() => setView('table')} className={`p-1.5 rounded-lg cursor-pointer ${view === 'table' ? 'bg-white shadow-xs text-[#0B1530]' : 'text-[#64748B]'}`} aria-label="Table view"><Table2 className="w-4 h-4" /></button>
            <button type="button" onClick={() => setView('list')} className={`p-1.5 rounded-lg cursor-pointer ${view === 'list' ? 'bg-white shadow-xs text-[#0B1530]' : 'text-[#64748B]'}`} aria-label="List view"><List className="w-4 h-4" /></button>
          </div>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
            Create Lead
          </Button>
        </div>
      </div>

      {view === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-4 overflow-x-auto">
          {STAGES.map((stage) => {
            const items = filtered.filter((l) => l.stage === stage);
            return (
              <div key={stage} className="rounded-2xl bg-white border border-[#E2E8F0] p-3 flex flex-col min-h-[260px]">
                <div className="flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-[#F1F5F9]">
                  <span className="text-xs font-bold text-[#0B1530]">{stage}</span>
                  <span className="text-xs font-mono text-[#64748B] tabular-nums">{items.length}</span>
                </div>
                <div className="space-y-2.5 flex-1">
                  {items.map((l) => (
                    <div
                      key={l.id}
                      onClick={() => {
                        setSelectedLead(l);
                        setAssignId(l.assignedStaffId || '');
                      }}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F3F6FC] p-3 hover:border-[#2F6BFF] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#0F172A] truncate">{l.customerName}</p>
                      <p className="text-[11px] text-[#64748B] truncate mt-0.5">{l.enquiryType} · {l.phase}</p>
                      <p className="text-[11px] text-[#2F6BFF] font-mono mt-1.5">{l.enquiryRef}</p>
                      <p className="text-xs text-[#64748B] mt-1 truncate">Assignee: {staffNameById(l.assignedStaffId)}</p>
                    </div>
                  ))}
                  {items.length === 0 && <p className="text-[11px] text-[#94A3B8] text-center py-6">Empty</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === 'table' && (
        <div className="rounded-2xl bg-white border border-[#E2E8F0] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
              <tr><th className="px-4 py-3">Ref</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Interest</th><th className="px-4 py-3">Source</th><th className="px-4 py-3">Assigned</th><th className="px-4 py-3">Stage</th></tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((l) => (
                <tr key={l.id} onClick={() => { setSelectedLead(l); setAssignId(l.assignedStaffId || ''); }} className="hover:bg-[#F3F6FC] cursor-pointer">
                  <td className="px-4 py-3 font-mono text-xs text-[#0B1530]">{l.enquiryRef}</td>
                  <td className="px-4 py-3 font-semibold">{l.customerName}</td>
                  <td className="px-4 py-3 text-xs">{l.enquiryType} · {l.phase}</td>
                  <td className="px-4 py-3 text-xs text-[#64748B]">{l.source}</td>
                  <td className="px-4 py-3 text-xs">{staffNameById(l.assignedStaffId)}</td>
                  <td className="px-4 py-3"><StatusText status={l.stage} /></td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">No matching leads.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {view === 'list' && (
        <div className="space-y-2.5">
          {filtered.map((l) => (
            <div key={l.id} onClick={() => { setSelectedLead(l); setAssignId(l.assignedStaffId || ''); }} className="rounded-xl bg-white border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3 hover:border-[#2F6BFF] cursor-pointer">
              <div>
                <p className="text-sm font-bold text-[#0F172A]">{l.customerName} <span className="font-mono text-xs text-[#2F6BFF] font-normal">{l.enquiryRef}</span></p>
                <p className="text-xs text-[#64748B]">{l.customerPhone} · {l.enquiryType} · {l.phase} · Assigned: {staffNameById(l.assignedStaffId)}</p>
              </div>
              <StatusText status={l.stage} />
            </div>
          ))}
          {filtered.length === 0 && <EmptyState title="No leads found" description="Create a lead or submit an enquiry on the customer portal." />}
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

      {/* Lead Detail & Assignment Modal */}
      <Modal open={Boolean(selectedLead)} onClose={() => setSelectedLead(null)} title={selectedLead?.customerName || 'Lead'} subtitle={selectedLead?.enquiryRef}>
        {selectedLead && (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-3 text-xs bg-[#F3F6FC] border border-[#E2E8F0] rounded-xl p-4">
              <div><span className="text-[#64748B]">Phone:</span> <strong className="tabular-nums">{selectedLead.customerPhone}</strong></div>
              <div><span className="text-[#64748B]">Email:</span> <strong>{selectedLead.customerEmail || '—'}</strong></div>
              <div><span className="text-[#64748B]">Interest:</span> <strong>{selectedLead.enquiryType} ({selectedLead.phase})</strong></div>
              <div><span className="text-[#64748B]">Budget:</span> <strong className="tabular-nums">{selectedLead.maxBudget ? formatNaira(selectedLead.maxBudget) : '—'}</strong></div>
              <div><span className="text-[#64748B]">Payment Plan:</span> <strong>{selectedLead.paymentPreference || '—'}</strong></div>
              <div><span className="text-[#64748B]">Source:</span> <strong>{selectedLead.source}</strong></div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 items-end border-t border-[#E2E8F0] pt-4">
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

            {data.assignments.filter((a) => a.leadId === selectedLead.id).length > 0 && (
              <div className="border-t border-[#E2E8F0] pt-4">
                <h4 className="text-xs font-bold text-[#0F172A] mb-2">Assignment History</h4>
                <div className="space-y-1.5 text-xs text-[#64748B]">
                  {data.assignments.filter((a) => a.leadId === selectedLead.id).map((a) => (
                    <div key={a.id} className="flex justify-between">
                      <span>{staffNameById(a.fromStaffId)} → <strong className="text-[#0F172A]">{staffNameById(a.toStaffId)}</strong></span>
                      <span className="tabular-nums">{a.createdAt.slice(0, 10)}</span>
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
