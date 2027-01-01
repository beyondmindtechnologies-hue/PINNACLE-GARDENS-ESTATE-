import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  KanbanSquare,
  LayoutDashboard,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { DashboardShell, type SidebarNavItem } from '../components/PortalLayout.tsx';
import {
  AdditionalReportModal,
  FollowUpReportModal,
  ReportDetailModal,
} from '../components/FollowUpReportForms.tsx';
import {
  AnimatedNumber,
  Button,
  EmptyState,
  ErrorState,
  FieldLabel,
  KpiCard,
  Modal,
  SelectInput,
  StatusText,
  TextAreaInput,
  TextInput,
} from '../components/ui.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import {
  ESTATE_PHASE_OPTIONS,
  getBudgetOptionsForCategory,
  LAND_SIZE_OPTIONS,
  parseBudgetRange,
} from '../shared/formOptions.ts';
import {
  formatNaira,
  type EstatePhase,
  type FollowUpReportRecord,
  type InspectionRecord,
  type InspectionStatus,
  type LeadRecord,
  type LeadStage,
} from '../shared/types.ts';
import type { WorkspacePayload } from './admin/types.ts';

type StaffSection =
  | 'dashboard'
  | 'leads'
  | 'crm'
  | 'add-lead'
  | 'customers'
  | 'follow-up-reports'
  | 'additional-reports'
  | 'tasks'
  | 'inspections'
  | 'enquiries'
  | 'payments'
  | 'activity'
  | 'notifications'
  | 'profile';

const STAGES: LeadStage[] = ['New', 'Contacted', 'Inspection', 'Negotiation', 'Converted', 'Lost'];

function getInitials(name?: string): string {
  if (!name) return 'ST';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function StaffPortal() {
  const navigate = useNavigate();
  const { user, changePassword, clearSession } = useAuth();
  const { notify } = useToast();
  const [section, setSection] = useState<StaffSection>('dashboard');
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [crmStageFilter, setCrmStageFilter] = useState<'All' | LeadStage>('All');
  const [leadSearch, setLeadSearch] = useState('');
  const [leadStageFilter, setLeadStageFilter] = useState<'All' | LeadStage>('All');
  const [reportFilter, setReportFilter] = useState<string>('All');
  const [editingInspection, setEditingInspection] = useState<InspectionRecord | null>(null);
  const [inspStatus, setInspStatus] = useState<InspectionStatus>('Scheduled');
  const [inspDate, setInspDate] = useState('');
  const [inspTime, setInspTime] = useState('');
  const [inspNotes, setInspNotes] = useState('');
  const [inspSaving, setInspSaving] = useState(false);

  // Modals
  const [selectedLead, setSelectedLead] = useState<LeadRecord | null>(null);
  const [activityType, setActivityType] = useState<
    'Customer Called — Manually Recorded' | 'Meeting Recorded' | 'Note Added'
  >('Customer Called — Manually Recorded');
  const [activityText, setActivityText] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDate, setTaskDate] = useState('');
  const [payModal, setPayModal] = useState(false);

  // Report workflow modals
  const [reportFormLead, setReportFormLead] = useState<LeadRecord | null>(null);
  const [editingReport, setEditingReport] = useState<FollowUpReportRecord | null>(null);
  const [additionalFormLead, setAdditionalFormLead] = useState<LeadRecord | null>(null);
  const [viewingReport, setViewingReport] = useState<FollowUpReportRecord | null>(null);
  const [deletingReport, setDeletingReport] = useState<FollowUpReportRecord | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Add lead form
  const [lName, setLName] = useState('');
  const [lPhone, setLPhone] = useState('');
  const [lEmail, setLEmail] = useState('');
  const [lAddress, setLAddress] = useState('');
  const [lCustomerType, setLCustomerType] = useState<'Individual' | 'Company' | 'Investor'>('Individual');
  const [lInterest, setLInterest] = useState<'Land' | 'Purchase' | 'Rental' | 'Investment' | 'Consultation'>('Land');
  const [lPhase, setLPhase] = useState<EstatePhase>('Phase 2');
  const [lPlot, setLPlot] = useState('600 sqm');
  const [lBudget, setLBudget] = useState('');
  const [lPaymentPref, setLPaymentPref] = useState('Initial Deposit + Balance');
  const [lSource, setLSource] = useState<
    'Walk-in' | 'Referral' | 'WhatsApp' | 'Website' | 'Facebook' | 'Instagram' | 'Google' | 'Other'
  >('Walk-in');
  const [lFollowUp, setLFollowUp] = useState('');
  const [lNotes, setLNotes] = useState('');

  // Payment form
  const [pCustomer, setPCustomer] = useState('');
  const [pProperty, setPProperty] = useState('');
  const [pPhase, setPPhase] = useState<EstatePhase>('Phase 1');
  const [pPrice, setPPrice] = useState('');
  const [pDeposit, setPDeposit] = useState('');
  const [pAmount, setPAmount] = useState('');
  const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));
  const [pReceipt, setPReceipt] = useState('');
  const [pNotes, setPNotes] = useState('');

  // Profile password change
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<WorkspacePayload>('/api/workspace/bootstrap');
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        notify('Your session expired or could not be verified. Please sign in again.', 'error');
        navigate('/staff/login', { replace: true });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to load workspace.';
      setLoadError(message);
      notify(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [clearSession, navigate, notify]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const today = new Date().toISOString().slice(0, 10);

  const reports = useMemo(() => data?.followUpReports || [], [data]);
  const reviews = useMemo(() => data?.reportReviews || [], [data]);
  const followUpReports = useMemo(
    () => reports.filter((r) => r.reportType === 'follow_up'),
    [reports]
  );
  const additionalReports = useMemo(
    () => reports.filter((r) => r.reportType === 'additional'),
    [reports]
  );

  const metrics = useMemo(() => {
    const leads = data?.leads || [];
    const tasks = data?.tasks || [];
    const inspections = data?.inspections || [];
    return {
      totalLeads: leads.length,
      newLeads: leads.filter((l) => l.stage === 'New').length,
      inProgress: leads.filter((l) => ['Contacted', 'Inspection', 'Negotiation'].includes(l.stage)).length,
      convertedLeads: leads.filter((l) => l.stage === 'Converted').length,
      dueToday: tasks.filter((t) => t.status === 'Open' && t.dueDate === today).length,
      overdue: tasks.filter((t) => t.status === 'Open' && t.dueDate < today).length,
      confirmedReports: reports.filter((r) => r.reviewStatus === 'Confirmed by CEO').length,
      pendingReports: reports.filter((r) => r.reviewStatus === 'Pending CEO Review').length,
      revisionReports: reports.filter((r) => r.reviewStatus === 'Requires Revision').length,
      upcomingInspections: inspections.filter((i) => ['Requested', 'Scheduled', 'Rescheduled'].includes(i.status)).length,
      completedTasks: tasks.filter((t) => t.status === 'Completed').length,
    };
  }, [data, reports, today]);

  const unreadNotifs = (data?.notifications || []).filter(
    (n) => user && !n.readByUserIds.includes(user.id)
  ).length;

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return (data?.leads || []).filter((l) => {
      if (leadStageFilter !== 'All' && l.stage !== leadStageFilter) return false;
      if (!q) return true;
      return (
        l.customerName.toLowerCase().includes(q) ||
        l.customerPhone.toLowerCase().includes(q) ||
        l.enquiryRef.toLowerCase().includes(q) ||
        l.propertyCategory.toLowerCase().includes(q) ||
        l.phase.toLowerCase().includes(q)
      );
    });
  }, [data?.leads, leadSearch, leadStageFilter]);

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'leads', label: 'My Leads', icon: <Users className="w-4 h-4" />, badge: metrics.newLeads },
    { id: 'crm', label: 'CRM Pipeline', icon: <KanbanSquare className="w-4 h-4" /> },
    { id: 'customers', label: 'Customers', icon: <UserIcon className="w-4 h-4" /> },
    {
      id: 'follow-up-reports',
      label: 'Reports',
      icon: <FileText className="w-4 h-4" />,
      badge: metrics.revisionReports,
    },
    { id: 'tasks', label: 'My Tasks', icon: <ClipboardList className="w-4 h-4" />, badge: metrics.overdue },
    { id: 'inspections', label: 'Inspections', icon: <Calendar className="w-4 h-4" /> },
    { id: 'payments', label: 'Payments', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badge: unreadNotifs },
    { id: 'profile', label: 'Profile', icon: <UserIcon className="w-4 h-4" /> },
  ];

  const openInspectionEditor = (insp: InspectionRecord) => {
    setEditingInspection(insp);
    setInspStatus(insp.status);
    setInspDate(insp.preferredDate);
    setInspTime(insp.preferredTime);
    setInspNotes(insp.outcomeNotes || '');
  };

  const handleSaveInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInspection) return;
    setInspSaving(true);
    try {
      await apiRequest(`/api/inspections/${editingInspection.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: inspStatus,
          preferredDate: inspDate,
          preferredTime: inspTime,
          outcomeNotes: inspNotes,
        }),
      });
      notify('Inspection updated.', 'success');
      setEditingInspection(null);
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update inspection.', 'error');
    } finally {
      setInspSaving(false);
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const budgetOpts = getBudgetOptionsForCategory(lInterest === 'Purchase' ? 'House' : lInterest);
    const parsedBudget = parseBudgetRange(lBudget, budgetOpts);
    try {
      await apiRequest('/api/leads', {
        method: 'POST',
        body: JSON.stringify({
          fullName: lName,
          phone: lPhone,
          email: lEmail,
          address: lAddress,
          customerType: lCustomerType,
          enquiryType: lInterest,
          propertyCategory: lInterest === 'Purchase' ? 'House' : lInterest,
          propertyType: lInterest === 'Land' ? 'Residential Land' : lInterest,
          phase: lPhase || 'Other',
          plotSize: lPlot,
          minBudget: parsedBudget ? parsedBudget.min : null,
          maxBudget: parsedBudget ? parsedBudget.max : null,
          paymentPreference: lPaymentPref,
          source: lSource,
          followUpDate: lFollowUp,
          notes: [lBudget ? `Budget Range: ${lBudget}` : '', lNotes.trim()].filter(Boolean).join('\n'),
        }),
      });
      notify('Lead created and synced to CEO CRM.', 'success');
      setLName('');
      setLPhone('');
      setLEmail('');
      setLAddress('');
      setLBudget('');
      setLFollowUp('');
      setLNotes('');
      await loadWorkspace();
      setSection('leads');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create lead.', 'error');
    }
  };

  const updateLeadStage = async (leadId: string, stage: LeadStage) => {
    try {
      await apiRequest(`/api/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      notify(`Lead moved to ${stage}.`, 'success');
      await loadWorkspace();
      if (selectedLead?.id === leadId) setSelectedLead((prev) => (prev ? { ...prev, stage } : null));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update stage.', 'error');
    }
  };

  const submitManualActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !activityText.trim()) return;
    try {
      await apiRequest(`/api/leads/${selectedLead.id}/activities`, {
        method: 'POST',
        body: JSON.stringify({ type: activityType, summary: activityText.trim() }),
      });
      notify('Manual activity recorded.', 'success');
      setActivityText('');
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not record activity.', 'error');
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle,
          leadId: selectedLead?.id ?? null,
          dueDate: taskDate || today,
          priority: 'Normal',
        }),
      });
      notify('Follow-up task scheduled.', 'success');
      setTaskTitle('');
      setTaskDate('');
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not schedule task.', 'error');
    }
  };

  const toggleTask = async (id: string, done: boolean) => {
    try {
      await apiRequest(`/api/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: done ? 'Completed' : 'Open' }),
      });
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update task.', 'error');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          customerName: pCustomer,
          propertyTitle: pProperty,
          phase: pPhase,
          propertyPrice: Number(pPrice || 0),
          initialDeposit: Number(pDeposit || 0),
          amountPaid: Number(pAmount || 0),
          paymentDate: pDate,
          receiptRef: pReceipt,
          notes: pNotes,
        }),
      });
      notify('Payment recorded as Unverified — awaiting CEO approval.', 'success');
      setPayModal(false);
      setPCustomer('');
      setPProperty('');
      setPPrice('');
      setPDeposit('');
      setPAmount('');
      setPReceipt('');
      setPNotes('');
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to record payment.', 'error');
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update notification.', 'error');
    }
  };

  const handleConfirmDeleteReport = async () => {
    if (!deletingReport) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/reports/${deletingReport.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: deleteReason }),
      });
      notify('Pending report removed (audit history preserved).', 'success');
      setDeletingReport(null);
      setDeleteReason('');
      if (viewingReport?.id === deletingReport.id) setViewingReport(null);
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete report.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const openReportEditor = (report: FollowUpReportRecord) => {
    const matchedLead = (data?.leads || []).find((l) => l.id === report.leadId) || {
      id: report.leadId,
      enquiryRef: report.leadRef,
      customerId: report.customerId,
      customerName: report.customerName,
      customerPhone: report.customerPhone,
      customerEmail: '',
      enquiryType: 'General',
      propertyCategory: report.interestedProperty,
      propertyType: report.interestedProperty,
      phase: 'Not Sure',
      preferredLocation: 'Ikeja, Lagos',
      propertyId: null,
      propertyRef: '',
      purpose: '',
      source: 'Website',
      stage: 'Contacted',
      notes: '',
      createdById: user?.id || '',
      assignedStaffId: user?.id || null,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
    };
    setEditingReport(report);
    setReportFormLead(matchedLead as LeadRecord);
  };

  const canStaffEditReport = (r: FollowUpReportRecord) =>
    r.reviewStatus === 'Pending CEO Review' || r.reviewStatus === 'Requires Revision';

  const canStaffDeleteReport = (r: FollowUpReportRecord) =>
    r.reviewStatus === 'Pending CEO Review' || r.reviewStatus === 'Requires Revision';

  const selectedLeadReports = useMemo(() => {
    if (!selectedLead) return [];
    return reports.filter((r) => r.leadId === selectedLead.id);
  }, [reports, selectedLead]);

  const filteredReportList = (list: FollowUpReportRecord[]) => {
    if (reportFilter === 'All') return list;
    return list.filter((r) => r.reviewStatus === reportFilter);
  };

  return (
    <DashboardShell
      title="Staff Workspace"
      subtitle={`Daily pipeline, follow-up reports, and tasks for ${user?.fullName || 'Staff Member'}`}
      items={navItems}
      activeId={section === 'additional-reports' ? 'follow-up-reports' : section === 'enquiries' ? 'leads' : section}
      onSelect={(item) => setSection(item.id as StaffSection)}
      headerActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadWorkspace}
            className="inline-flex items-center justify-center p-1.5 rounded-lg bg-[#F3F6FC] text-[#0B1530] border border-[#E5ECF6] hover:bg-[#EBF1FF] cursor-pointer"
            aria-label="Refresh workspace"
            title="Refresh workspace"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setSection('notifications')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EBF1FF] text-[#0B1530] text-xs font-semibold cursor-pointer hover:bg-[#BFDBFE]"
            aria-label="Open notifications"
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadNotifs}
          </button>
          <Button size="sm" onClick={() => setSection('add-lead')}>
            <PlusCircle className="w-3.5 h-3.5" />
            New Lead
          </Button>
        </div>
      }
    >
      {loadError && !data ? (
        <ErrorState
          title="Unable to load staff workspace"
          message={loadError}
          onRetry={loadWorkspace}
        />
      ) : loading && !data ? (
        <div className="space-y-4">
          <div className="h-28 rounded-2xl pge-skeleton border border-[#E5ECF6]" />
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-24 rounded-2xl pge-skeleton border border-[#E5ECF6]" />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {section === 'dashboard' && (
            <>
              {/* Staff Welcome Section */}
              <div className="rounded-2xl bg-[#0B1530] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#2F6BFF]/25 border border-[#93C5FD]/35 flex items-center justify-center text-lg font-bold text-[#F3F6FC] shrink-0">
                    {getInitials(user?.fullName)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[#93C5FD] font-semibold">Welcome back</p>
                    <h2 className="pge-type-page text-white truncate">{user?.fullName}</h2>
                    <p className="text-xs text-[#EBF1FF]/85 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono">{user?.staffId || 'STAFF'}</span>
                      <span>·</span>
                      <span>{user?.jobPosition || 'Sales Officer'}</span>
                      <span>·</span>
                      <span>{user?.department}</span>
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3 py-1 rounded-lg bg-white/10 text-xs font-semibold text-[#F3F6FC]">
                    {metrics.convertedLeads} Converted
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setSection('activity')}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    Activity
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setSection('follow-up-reports')}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    My Reports
                  </Button>
                </div>
              </div>

              {metrics.revisionReports > 0 && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs font-medium text-red-800">
                    You have <strong>{metrics.revisionReports}</strong> report
                    {metrics.revisionReports > 1 ? 's' : ''} requiring revision from the CEO.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setReportFilter('Requires Revision');
                      setSection('follow-up-reports');
                    }}
                  >
                    Review &amp; Resubmit
                  </Button>
                </div>
              )}

              {/* 6 Focused Clickable KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                <KpiCard
                  label="My Total Leads"
                  value={<AnimatedNumber value={metrics.totalLeads} />}
                  hint={`${metrics.convertedLeads} converted`}
                  icon={<Users className="w-5 h-5" />}
                  tone="emerald"
                  onClick={() => {
                    setLeadStageFilter('All');
                    setSection('leads');
                  }}
                />
                <KpiCard
                  label="New Leads"
                  value={<AnimatedNumber value={metrics.newLeads} />}
                  hint="Ready for first contact"
                  icon={<PlusCircle className="w-5 h-5" />}
                  tone="blue"
                  onClick={() => {
                    setLeadStageFilter('New');
                    setSection('leads');
                  }}
                />
                <KpiCard
                  label="Leads in Progress"
                  value={<AnimatedNumber value={metrics.inProgress} />}
                  hint="Contacted, inspection or negotiation"
                  icon={<KanbanSquare className="w-5 h-5" />}
                  tone="slate"
                  onClick={() => setSection('crm')}
                />
                <KpiCard
                  label="Due / Overdue Tasks"
                  value={<AnimatedNumber value={metrics.dueToday + metrics.overdue} />}
                  hint={metrics.overdue > 0 ? `${metrics.overdue} overdue` : `${metrics.completedTasks} completed`}
                  icon={<AlertTriangle className="w-5 h-5" />}
                  tone={metrics.overdue > 0 ? 'rose' : 'amber'}
                  onClick={() => setSection('tasks')}
                />
                <KpiCard
                  label="Upcoming Inspections"
                  value={<AnimatedNumber value={metrics.upcomingInspections} />}
                  hint="Assigned site visits"
                  icon={<Calendar className="w-5 h-5" />}
                  tone="blue"
                  onClick={() => setSection('inspections')}
                />
                <KpiCard
                  label="Pending Reports"
                  value={<AnimatedNumber value={metrics.pendingReports} />}
                  hint={
                    metrics.revisionReports > 0
                      ? `${metrics.revisionReports} need revision`
                      : `${metrics.confirmedReports} confirmed by CEO`
                  }
                  icon={<Clock className="w-5 h-5" />}
                  tone="amber"
                  onClick={() => {
                    setReportFilter(metrics.revisionReports > 0 ? 'Requires Revision' : 'Pending CEO Review');
                    setSection('follow-up-reports');
                  }}
                />
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-[18px] font-semibold text-[#0F172A]">My Recent Leads</h2>
                    <button
                      type="button"
                      onClick={() => setSection('leads')}
                      className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
                    >
                      View All
                    </button>
                  </div>
                  {(data?.leads || []).length === 0 ? (
                    <EmptyState
                      title="No assigned leads yet"
                      description="Add a walk-in or referral lead, or wait for the CEO to assign website enquiries to you."
                      action={
                        <Button size="sm" onClick={() => setSection('add-lead')}>
                          Add First Lead
                        </Button>
                      }
                    />
                  ) : (
                    <div className="divide-y divide-[#F1F5F9]">
                      {(data?.leads || []).slice(0, 6).map((lead) => (
                        <div
                          key={lead.id}
                          onClick={() => setSelectedLead(lead)}
                          className="py-3 flex items-center justify-between gap-3 hover:bg-[#F3F6FC] px-2 -mx-2 rounded-lg cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] truncate">{lead.customerName}</p>
                            <p className="text-xs text-[#64748B] truncate">
                              {lead.propertyType} · {lead.phase} · {lead.enquiryRef}
                            </p>
                          </div>
                          <StatusText status={lead.stage} />
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-[18px] font-semibold text-[#0F172A]">Recent Follow-up Reports</h2>
                    <button
                      type="button"
                      onClick={() => setSection('follow-up-reports')}
                      className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
                    >
                      View All
                    </button>
                  </div>
                  {reports.length === 0 ? (
                    <EmptyState
                      title="No reports submitted yet"
                      description="Open any assigned lead and click Submit Follow-up Report to record updates for CEO review."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {reports.slice(0, 5).map((r) => (
                        <div
                          key={r.id}
                          onClick={() => setViewingReport(r)}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 hover:bg-[#F3F6FC] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] truncate">
                              {r.customerName}{' '}
                              <span className="font-mono text-xs font-normal text-[#64748B]">{r.reportRef}</span>
                            </p>
                            <p className="text-xs text-[#64748B] truncate">
                              {r.reportType === 'additional' ? 'Additional Report' : 'Follow-up Report'} ·{' '}
                              {r.lastContactedDate}
                            </p>
                          </div>
                          <StatusText status={r.reviewStatus} />
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {(section === 'leads' || section === 'enquiries') && (
            <section className="rounded-2xl bg-white border border-[#E5ECF6] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5ECF6] space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2 className="text-[18px] font-semibold text-[#0F172A]">
                      {section === 'enquiries' ? 'Assigned Property Enquiries' : 'My Leads'}
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Showing {filteredLeads.length} of {(data?.leads || []).length} assigned leads. Open any lead to log updates or submit a report.
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setSection('add-lead')}>
                    <PlusCircle className="w-3.5 h-3.5" />
                    Add Lead
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <TextInput
                      value={leadSearch}
                      onChange={(e) => setLeadSearch(e.target.value)}
                      placeholder="Search name, phone, ref, or phase..."
                      className="pl-9 py-2 text-xs"
                    />
                  </div>
                  <SelectInput
                    value={leadStageFilter}
                    onChange={(e) => setLeadStageFilter(e.target.value as 'All' | LeadStage)}
                    className="w-44 py-2 text-xs"
                  >
                    <option value="All">All Stages</option>
                    {STAGES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </SelectInput>
                  {(leadSearch || leadStageFilter !== 'All') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setLeadSearch('');
                        setLeadStageFilter('All');
                      }}
                    >
                      Reset
                    </Button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E5ECF6]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Ref</th>
                      <th className="px-4 py-3 font-semibold">Customer</th>
                      <th className="px-4 py-3 font-semibold">Interest</th>
                      <th className="px-4 py-3 font-semibold">Reports</th>
                      <th className="px-4 py-3 font-semibold">Stage</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredLeads.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                          {(data?.leads || []).length === 0
                            ? 'No leads assigned to you yet.'
                            : 'No leads match your current search or stage filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredLeads.map((l) => {
                        const count = reports.filter((r) => r.leadId === l.id).length;
                        return (
                          <tr key={l.id} className="hover:bg-[#F3F6FC]">
                            <td className="px-4 py-3 font-mono text-xs text-[#0B1530] whitespace-nowrap">
                              {l.enquiryRef}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-[#0F172A]">{l.customerName}</div>
                              <div className="text-xs text-[#64748B] tabular-nums">{l.customerPhone}</div>
                            </td>
                            <td className="px-4 py-3 text-xs text-[#334155]">
                              {l.propertyCategory} · {l.phase}
                            </td>
                            <td className="px-4 py-3 text-xs tabular-nums text-[#475569]">{count}</td>
                            <td className="px-4 py-3">
                              <StatusText status={l.stage} />
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReport(null);
                                  setReportFormLead(l);
                                }}
                                className="text-xs font-semibold text-[#0B1530] hover:underline cursor-pointer"
                              >
                                Submit Report
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedLead(l)}
                                className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
                              >
                                Open
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {section === 'crm' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-semibold text-[#0F172A]">My CRM Pipeline</h2>
                  <p className="text-xs text-[#64748B]">Track assigned prospects across every stage.</p>
                </div>
                <SelectInput
                  value={crmStageFilter}
                  onChange={(e) => setCrmStageFilter(e.target.value as 'All' | LeadStage)}
                  className="w-44 py-2 text-xs"
                >
                  <option value="All">All Stages</option>
                  {STAGES.map((st) => (
                    <option key={st}>{st}</option>
                  ))}
                </SelectInput>
              </div>
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {(crmStageFilter === 'All' ? STAGES : [crmStageFilter]).map((stage) => {
                  const stageLeads = (data?.leads || []).filter((l) => l.stage === stage);
                  return (
                    <div key={stage} className="rounded-2xl bg-white border border-[#E2E8F0] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <StatusText status={stage} />
                        <span className="text-xs font-semibold text-[#64748B] tabular-nums">
                          {stageLeads.length}
                        </span>
                      </div>
                      {stageLeads.length === 0 ? (
                        <p className="text-xs text-[#94A3B8] py-4 text-center">No leads in {stage}</p>
                      ) : (
                        <div className="space-y-2.5">
                          {stageLeads.map((l) => (
                            <div
                              key={l.id}
                              onClick={() => setSelectedLead(l)}
                              className="rounded-xl border border-[#E2E8F0] p-3 hover:border-[#2F6BFF] cursor-pointer transition-colors"
                            >
                              <p className="text-sm font-semibold text-[#0F172A]">{l.customerName}</p>
                              <p className="text-xs text-[#64748B] mt-0.5">
                                {l.propertyCategory} · {l.phase}
                              </p>
                              <p className="text-[11px] font-mono text-[#0B1530] mt-1">{l.enquiryRef}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(section === 'follow-up-reports' || section === 'additional-reports') && (
            <section className="rounded-2xl bg-white border border-[#E5ECF6] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5ECF6] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-semibold text-[#0F172A]">
                      {section === 'additional-reports' ? 'Additional Follow-up Reports' : 'Follow-up Reports'}
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Confirmed or retained reports are locked for record integrity. Pending and revision reports can be edited.
                    </p>
                  </div>
                  <SelectInput
                    value={reportFilter}
                    onChange={(e) => setReportFilter(e.target.value)}
                    className="w-48 py-2 text-xs"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Pending CEO Review">Pending CEO Review</option>
                    <option value="Confirmed by CEO">Confirmed by CEO</option>
                    <option value="Requires Revision">Requires Revision</option>
                    <option value="Retained">Retained</option>
                  </SelectInput>
                </div>
                <div className="inline-flex rounded-lg bg-[#F3F6FC] p-1 border border-[#E5ECF6]">
                  <button
                    type="button"
                    onClick={() => setSection('follow-up-reports')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      section === 'follow-up-reports'
                        ? 'bg-white text-[#0B1530] border border-[#E5ECF6]'
                        : 'text-[#64748B] hover:text-[#0B1530]'
                    }`}
                  >
                    Follow-up Reports ({followUpReports.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('additional-reports')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      section === 'additional-reports'
                        ? 'bg-white text-[#0B1530] border border-[#E5ECF6]'
                        : 'text-[#64748B] hover:text-[#0B1530]'
                    }`}
                  >
                    Additional Reports ({additionalReports.length})
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-3">Report ID</th>
                      <th className="px-4 py-3">Customer / Lead</th>
                      <th className="px-4 py-3">Contact Date</th>
                      <th className="px-4 py-3">Decision Stage</th>
                      <th className="px-4 py-3">Review Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredReportList(
                      section === 'additional-reports' ? additionalReports : followUpReports
                    ).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                          No reports match this view yet. Open a lead to submit a report.
                        </td>
                      </tr>
                    ) : (
                      filteredReportList(
                        section === 'additional-reports' ? additionalReports : followUpReports
                      ).map((r) => (
                        <tr key={r.id} className="hover:bg-[#F3F6FC]">
                          <td className="px-4 py-3 font-mono text-xs text-[#0B1530] whitespace-nowrap">
                            {r.reportRef}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#0F172A]">{r.customerName}</p>
                            <p className="text-xs text-[#64748B] font-mono">{r.leadRef}</p>
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums">{r.lastContactedDate}</td>
                          <td className="px-4 py-3 text-xs text-[#334155]">{r.decisionStage}</td>
                          <td className="px-4 py-3">
                            <StatusText status={r.reviewStatus} />
                            {r.reviewStatus === 'Confirmed by CEO' && r.reviewedByName && (
                              <p className="text-[11px] text-[#2F6BFF] mt-0.5">
                                Verified by {r.reviewedByName}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => setViewingReport(r)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> View
                            </button>
                            {canStaffEditReport(r) && (
                              <button
                                type="button"
                                onClick={() => openReportEditor(r)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" /> Edit
                              </button>
                            )}
                            {canStaffDeleteReport(r) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeletingReport(r);
                                  setDeleteReason('');
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {section === 'add-lead' && (
            <section className="max-w-3xl rounded-2xl bg-white border border-[#E2E8F0] p-6 sm:p-8">
              <h2 className="text-lg font-bold text-[#0F172A]">Internal Customer Acquisition Form</h2>
              <p className="text-xs text-[#64748B] mt-1">
                New leads automatically appear inside the CEO CRM board.
              </p>
              <form onSubmit={handleCreateLead} className="mt-6 grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <FieldLabel required>Customer Full Name</FieldLabel>
                  <TextInput required value={lName} onChange={(e) => setLName(e.target.value)} />
                </div>
                <div>
                  <FieldLabel required>Phone Number</FieldLabel>
                  <TextInput required value={lPhone} onChange={(e) => setLPhone(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Email Address</FieldLabel>
                  <TextInput type="email" value={lEmail} onChange={(e) => setLEmail(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel>Address</FieldLabel>
                  <TextInput value={lAddress} onChange={(e) => setLAddress(e.target.value)} />
                </div>
                <div>
                  <FieldLabel>Customer Type</FieldLabel>
                  <SelectInput
                    value={lCustomerType}
                    onChange={(e) => setLCustomerType(e.target.value as typeof lCustomerType)}
                  >
                    <option>Individual</option>
                    <option>Company</option>
                    <option>Investor</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel required>Interest Category</FieldLabel>
                  <SelectInput
                    value={lInterest}
                    onChange={(e) => {
                      setLInterest(e.target.value as typeof lInterest);
                      setLBudget('');
                    }}
                  >
                    <option value="Land">Land</option>
                    <option value="Purchase">House</option>
                    <option value="Rental">Rental</option>
                    <option value="Investment">Investment</option>
                    <option value="Consultation">Consultation</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Estate Phase</FieldLabel>
                  <SelectInput value={lPhase} onChange={(e) => setLPhase(e.target.value as EstatePhase)}>
                    <option value="">Select estate phase</option>
                    {ESTATE_PHASE_OPTIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </SelectInput>
                </div>
                {lInterest === 'Land' && (
                  <div>
                    <FieldLabel>Plot Size</FieldLabel>
                    <SelectInput value={lPlot} onChange={(e) => setLPlot(e.target.value)}>
                      <option value="">Select land size</option>
                      {LAND_SIZE_OPTIONS.map((sz) => (
                        <option key={sz} value={sz}>{sz}</option>
                      ))}
                    </SelectInput>
                  </div>
                )}
                <div>
                  <FieldLabel>Budget Range</FieldLabel>
                  <SelectInput value={lBudget} onChange={(e) => setLBudget(e.target.value)}>
                    <option value="">Select your budget range</option>
                    {getBudgetOptionsForCategory(lInterest === 'Purchase' ? 'House' : lInterest).map((b) => (
                      <option key={b.label} value={b.label}>{b.label}</option>
                    ))}
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Payment Preference</FieldLabel>
                  <SelectInput value={lPaymentPref} onChange={(e) => setLPaymentPref(e.target.value)}>
                    <option>Full Payment</option>
                    <option>Initial Deposit + Balance</option>
                    <option>Instalment Payment</option>
                    <option>Not Sure</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Lead Source</FieldLabel>
                  <SelectInput value={lSource} onChange={(e) => setLSource(e.target.value as typeof lSource)}>
                    <option>Walk-in</option>
                    <option>Referral</option>
                    <option>WhatsApp</option>
                    <option>Website</option>
                    <option>Facebook</option>
                    <option>Instagram</option>
                    <option>Google</option>
                    <option>Other</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Next Follow-up Date</FieldLabel>
                  <TextInput type="date" min={today} value={lFollowUp} onChange={(e) => setLFollowUp(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel>Notes</FieldLabel>
                  <TextAreaInput rows={3} value={lNotes} onChange={(e) => setLNotes(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" size="lg" className="w-full">
                    Save Customer &amp; Create Lead
                  </Button>
                </div>
              </form>
            </section>
          )}

          {section === 'customers' && (
            <section className="rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0]">
                <h2 className="text-[18px] font-semibold text-[#0F172A]">My Customers</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {(data?.customers || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#64748B]">
                          No customer records linked to your leads yet.
                        </td>
                      </tr>
                    ) : (
                      (data?.customers || []).map((c) => (
                        <tr key={c.id}>
                          <td className="px-4 py-3 font-mono text-xs text-[#0B1530]">{c.customerCode}</td>
                          <td className="px-4 py-3 font-semibold">{c.fullName}</td>
                          <td className="px-4 py-3 tabular-nums text-xs">{c.phone}</td>
                          <td className="px-4 py-3 text-xs">{c.customerType}</td>
                          <td className="px-4 py-3 text-xs text-[#64748B]">{c.leadSource}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {section === 'tasks' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 rounded-2xl bg-white border border-[#E2E8F0] p-5">
                <h2 className="text-[18px] font-semibold text-[#0F172A] mb-4">Schedule Follow-up</h2>
                <form onSubmit={handleAddTask} className="space-y-3">
                  <div>
                    <FieldLabel required>Task Title</FieldLabel>
                    <TextInput
                      required
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="Call client regarding Phase 2 plot"
                    />
                  </div>
                  <div>
                    <FieldLabel required>Due Date</FieldLabel>
                    <TextInput
                      type="date"
                      min={today}
                      required
                      value={taskDate}
                      onChange={(e) => setTaskDate(e.target.value)}
                    />
                  </div>
                  <Button type="submit" className="w-full">
                    Add Task
                  </Button>
                </form>
              </div>
              <div className="lg:col-span-8 rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-2.5">
                <h2 className="text-[18px] font-semibold text-[#0F172A] mb-3">All My Tasks</h2>
                {(data?.tasks || []).length === 0 ? (
                  <EmptyState
                    title="No tasks scheduled"
                    description="Create follow-up tasks to stay on top of every prospect."
                  />
                ) : (
                  (data?.tasks || []).map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTask(t.id, t.status !== 'Completed')}
                        className="flex items-center gap-3 text-left cursor-pointer"
                      >
                        <CheckCircle2
                          className={`w-5 h-5 ${t.status === 'Completed' ? 'text-[#2F6BFF]' : 'text-[#CBD5E1]'}`}
                        />
                        <div>
                          <p
                            className={`text-sm font-medium ${t.status === 'Completed' ? 'line-through text-[#94A3B8]' : 'text-[#0F172A]'}`}
                          >
                            {t.title}
                          </p>
                          <p className="text-xs text-[#64748B] tabular-nums">Due {t.dueDate}</p>
                        </div>
                      </button>
                      <StatusText status={t.status === 'Open' && t.dueDate < today ? 'Overdue' : t.status} />
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === 'inspections' && (
            <section className="rounded-2xl bg-white border border-[#E5ECF6] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5ECF6] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[18px] font-semibold text-[#0F172A]">Assigned Inspections</h2>
                  <p className="text-xs text-[#64748B]">
                    Update status, reschedule details, or outcome notes for inspections assigned to you.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#64748B] tabular-nums">
                  {(data?.inspections || []).length} assigned
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E5ECF6]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Client</th>
                      <th className="px-4 py-3 font-semibold">Property</th>
                      <th className="px-4 py-3 font-semibold">Date &amp; Time</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Notes</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {(data?.inspections || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                          No inspections assigned to you yet.
                        </td>
                      </tr>
                    ) : (
                      (data?.inspections || []).map((i) => (
                        <tr key={i.id} className="hover:bg-[#F3F6FC]">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0F172A]">{i.customerName}</div>
                            <div className="text-xs text-[#64748B] tabular-nums">{i.customerPhone}</div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#334155]">
                            {i.propertyTitle} ({i.phase})
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-[#334155]">
                            {i.preferredDate} · {i.preferredTime}
                          </td>
                          <td className="px-4 py-3">
                            <StatusText status={i.status} />
                          </td>
                          <td className="px-4 py-3 text-xs text-[#64748B] max-w-[200px] truncate">
                            {i.outcomeNotes || '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openInspectionEditor(i)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Update
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {section === 'payments' && (
            <section className="rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <div>
                  <h2 className="text-[18px] font-semibold text-[#0F172A]">Payments Recorded</h2>
                  <p className="text-xs text-[#64748B]">
                    Recorded entries stay Unverified until reviewed by the CEO.
                  </p>
                </div>
                <Button size="sm" onClick={() => setPayModal(true)}>
                  Record Payment
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-3">Ref</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">Amount Paid</th>
                      <th className="px-4 py-3">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {(data?.payments || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-sm text-[#64748B]">
                          No payment records submitted yet.
                        </td>
                      </tr>
                    ) : (
                      (data?.payments || []).map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-mono text-xs">{p.paymentRef}</td>
                          <td className="px-4 py-3">
                            {p.customerName} · <span className="text-xs text-[#64748B]">{p.propertyTitle}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {formatNaira(p.amountPaid)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusText status={p.verificationStatus} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {section === 'activity' && (
            <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-3">
              <h2 className="text-[18px] font-semibold text-[#0F172A]">Activity History</h2>
              <p className="text-xs text-[#64748B]">
                Manually logged entries are clearly tagged separately from system-generated events.
              </p>
              {(data?.activities || []).length === 0 ? (
                <EmptyState
                  title="No activity yet"
                  description="Events and recorded interactions will appear here."
                />
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {(data?.activities || []).map((a) => (
                    <div key={a.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-[#0F172A]">{a.type}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">{a.summary}</p>
                      </div>
                      <StatusText status={a.origin === 'manual' ? 'Manual Entry' : 'System Event'} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {section === 'notifications' && (
            <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-3">
              <div>
                <h2 className="text-[18px] font-semibold text-[#0F172A]">Notifications</h2>
                <p className="text-xs text-[#64748B]">
                  Updates on lead assignments, inspections, and CEO review decisions for your reports.
                </p>
              </div>
              {(data?.notifications || []).length === 0 ? (
                <EmptyState
                  title="No notifications"
                  description="CEO confirmations, revision requests, and new lead assignments will appear here."
                />
              ) : (
                <div className="space-y-2.5">
                  {(data?.notifications || []).map((n) => {
                    const isRead = Boolean(user && n.readByUserIds.includes(user.id));
                    return (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-4 flex flex-wrap items-start justify-between gap-3 ${
                          isRead ? 'border-[#E2E8F0] bg-white' : 'border-[#2F6BFF]/40 bg-[#F3F6FC]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-[#0F172A]">{n.title}</p>
                            {!isRead && (
                              <span className="text-[11px] font-semibold text-[#2F6BFF]">New</span>
                            )}
                          </div>
                          <p className="text-xs text-[#475569] mt-1">{n.message}</p>
                          <p className="text-[11px] text-[#94A3B8] mt-1 tabular-nums">
                            {new Date(n.createdAt).toLocaleString('en-NG')}
                          </p>
                        </div>
                        {!isRead && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleMarkNotificationRead(n.id)}
                          >
                            Mark Read
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {section === 'profile' && user && (
            <section className="max-w-xl rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[#EBF1FF] text-[#0B1530] font-bold flex items-center justify-center">
                  {getInitials(user.fullName)}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#0F172A]">{user.fullName}</h2>
                  <p className="text-sm text-[#64748B]">
                    {user.email} · {user.jobPosition || 'Sales Officer'}
                  </p>
                  <p className="text-xs text-[#64748B] font-mono mt-0.5">
                    {user.staffId || 'STAFF'} · {user.department} · {user.employmentStatus || 'Active'}
                  </p>
                </div>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await changePassword(currPw, newPw);
                    notify('Password changed.', 'success');
                    setCurrPw('');
                    setNewPw('');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Unable to change password.', 'error');
                  }
                }}
                className="space-y-3 pt-4 border-t border-[#E2E8F0]"
              >
                <h3 className="text-sm font-bold text-[#0F172A]">Change Password</h3>
                <div>
                  <FieldLabel required>Current Password</FieldLabel>
                  <TextInput
                    type="password"
                    required
                    value={currPw}
                    onChange={(e) => setCurrPw(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>New Password (min 8 characters)</FieldLabel>
                  <TextInput
                    type="password"
                    required
                    minLength={8}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                  />
                </div>
                <Button type="submit">Update Password</Button>
              </form>
            </section>
          )}
        </div>
      )}

      {/* Lead Detail, Report Timeline & Manual Interaction Modal */}
      <Modal
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLead(null)}
        title={selectedLead?.customerName || 'Lead Details'}
        subtitle={selectedLead ? `${selectedLead.enquiryRef} · ${selectedLead.customerPhone}` : ''}
        maxWidth="max-w-3xl"
      >
        {selectedLead && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#475569]">
                <strong>{selectedLead.propertyCategory}</strong> · {selectedLead.phase} · Source:{' '}
                {selectedLead.source}
              </div>
              <SelectInput
                className="w-44 py-1.5 text-xs"
                value={selectedLead.stage}
                onChange={(e) => updateLeadStage(selectedLead.id, e.target.value as LeadStage)}
              >
                {STAGES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </SelectInput>
            </div>

            {/* Primary Report Actions */}
            <div className="rounded-xl bg-[#F3F6FC] border border-[#2F6BFF]/30 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0B1530] uppercase tracking-wider">
                  Follow-up Reporting
                </p>
                <p className="text-xs text-[#334155] mt-0.5">
                  Submit a formal 20-field follow-up report or append an additional update to this lead&apos;s timeline.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingReport(null);
                    setReportFormLead(selectedLead);
                  }}
                >
                  <FileText className="w-3.5 h-3.5" />
                  SUBMIT FOLLOW-UP REPORT
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdditionalFormLead(selectedLead)}
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Add Additional Report
                </Button>
              </div>
            </div>

            {selectedLead.notes && (
              <p className="text-sm text-[#334155] rounded-xl bg-[#F3F6FC] p-3 border border-[#E2E8F0]">
                {selectedLead.notes}
              </p>
            )}

            {/* Chronological Report Timeline for this lead */}
            <div className="space-y-2.5 border-t border-[#E2E8F0] pt-4">
              <h4 className="text-sm font-bold text-[#0F172A]">
                Submitted Reports ({selectedLeadReports.length})
              </h4>
              {selectedLeadReports.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No reports submitted for this lead yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {selectedLeadReports.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-[#E2E8F0] p-3.5 flex flex-wrap items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#0B1530]">{r.reportRef}</span>
                          <span className="text-xs text-[#64748B]">
                            {r.reportType === 'additional' ? 'Additional' : 'Follow-up'}
                          </span>
                          <StatusText status={r.reviewStatus} />
                        </div>
                        <p className="text-xs text-[#334155] mt-1 line-clamp-2">{r.discussionSummary}</p>
                        <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                          Contact: {r.lastContactedDate} · Submitted {new Date(r.createdAt).toLocaleString('en-NG')}
                        </p>
                        {r.reviewStatus === 'Confirmed by CEO' && (
                          <p className="mt-1 text-[11px] font-semibold text-[#2F6BFF]">
                            CONFIRMED BY CEO — {r.reviewedByName}
                            {r.reviewedAt ? ` (${new Date(r.reviewedAt).toLocaleDateString('en-NG')})` : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => setViewingReport(r)}>
                          View
                        </Button>
                        {canStaffEditReport(r) && (
                          <Button size="sm" variant="ghost" onClick={() => openReportEditor(r)}>
                            Edit
                          </Button>
                        )}
                        {canStaffDeleteReport(r) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => {
                              setDeletingReport(r);
                              setDeleteReason('');
                            }}
                          >
                            Delete
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={submitManualActivity} className="space-y-3 border-t border-[#E2E8F0] pt-4">
              <h4 className="text-sm font-bold text-[#0F172A]">Quick Log Communication (Manually Recorded)</h4>
              <SelectInput
                value={activityType}
                onChange={(e) => setActivityType(e.target.value as typeof activityType)}
              >
                <option>Customer Called — Manually Recorded</option>
                <option>Meeting Recorded</option>
                <option>Note Added</option>
              </SelectInput>
              <TextAreaInput
                rows={2}
                required
                placeholder="Summarize outcome..."
                value={activityText}
                onChange={(e) => setActivityText(e.target.value)}
              />
              <Button type="submit" size="sm">
                Save Entry
              </Button>
            </form>
          </div>
        )}
      </Modal>

      {/* Follow-up Report Modal (Create / Edit) */}
      {user && (
        <FollowUpReportModal
          open={Boolean(reportFormLead)}
          onClose={() => {
            setReportFormLead(null);
            setEditingReport(null);
          }}
          lead={reportFormLead}
          user={user}
          existingReport={editingReport}
          onSaved={loadWorkspace}
        />
      )}

      {/* Additional Report Modal */}
      {user && (
        <AdditionalReportModal
          open={Boolean(additionalFormLead)}
          onClose={() => setAdditionalFormLead(null)}
          lead={additionalFormLead}
          user={user}
          onSaved={loadWorkspace}
        />
      )}

      {/* Report Detail Modal */}
      <ReportDetailModal
        open={Boolean(viewingReport)}
        onClose={() => setViewingReport(null)}
        report={viewingReport}
        reviews={reviews}
        actions={
          viewingReport && (
            <>
              {canStaffEditReport(viewingReport) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    const target = viewingReport;
                    setViewingReport(null);
                    openReportEditor(target);
                  }}
                >
                  <Edit3 className="w-4 h-4" /> Edit &amp; Resubmit
                </Button>
              )}
              {canStaffDeleteReport(viewingReport) && (
                <Button
                  variant="danger"
                  onClick={() => {
                    setDeletingReport(viewingReport);
                    setDeleteReason('');
                  }}
                >
                  <Trash2 className="w-4 h-4" /> Delete Pending Report
                </Button>
              )}
              <Button onClick={() => setViewingReport(null)}>Close</Button>
            </>
          )
        }
      />

      {/* Confirm Soft-Delete Modal */}
      <Modal
        open={Boolean(deletingReport)}
        onClose={() => setDeletingReport(null)}
        title="Delete Pending Report?"
        subtitle="Only pending or revision reports may be removed. Audit history is preserved for CEO oversight."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#334155]">
            Are you sure you want to delete report{' '}
            <strong className="font-mono">{deletingReport?.reportRef}</strong> for{' '}
            <strong>{deletingReport?.customerName}</strong>?
          </p>
          <div>
            <FieldLabel>Reason (optional)</FieldLabel>
            <TextAreaInput
              rows={2}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="e.g. Submitted duplicate report"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeletingReport(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={deleteBusy} onClick={handleConfirmDeleteReport}>
              {deleteBusy ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={payModal}
        onClose={() => setPayModal(false)}
        title="Record Customer Payment"
        subtitle="Submitted entries remain Unverified until CEO approval."
      >
        <form onSubmit={handleRecordPayment} className="grid sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Customer Name</FieldLabel>
            <TextInput required value={pCustomer} onChange={(e) => setPCustomer(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Property Title / Ref</FieldLabel>
            <TextInput required value={pProperty} onChange={(e) => setPProperty(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Phase</FieldLabel>
            <SelectInput value={pPhase} onChange={(e) => setPPhase(e.target.value as EstatePhase)}>
              <option>Phase 1</option>
              <option>Phase 2</option>
              <option>Phase 3</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel required>Payment Date</FieldLabel>
            <TextInput type="date" required value={pDate} onChange={(e) => setPDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Property Price (₦)</FieldLabel>
            <TextInput type="number" min={0} required value={pPrice} onChange={(e) => setPPrice(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Initial Deposit (₦)</FieldLabel>
            <TextInput type="number" min={0} value={pDeposit} onChange={(e) => setPDeposit(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Amount Paid Now (₦)</FieldLabel>
            <TextInput type="number" min={0} required value={pAmount} onChange={(e) => setPAmount(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Receipt Reference</FieldLabel>
            <TextInput value={pReceipt} onChange={(e) => setPReceipt(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Notes</FieldLabel>
            <TextAreaInput rows={2} value={pNotes} onChange={(e) => setPNotes(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" className="w-full">
              Save Payment Record
            </Button>
          </div>
        </form>
      </Modal>

      {/* Update Assigned Inspection Modal */}
      <Modal
        open={Boolean(editingInspection)}
        onClose={() => setEditingInspection(null)}
        title="Update Inspection"
        subtitle={
          editingInspection
            ? `${editingInspection.customerName} · ${editingInspection.propertyTitle}`
            : ''
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveInspection} className="space-y-4">
          <div>
            <FieldLabel required>Status</FieldLabel>
            <SelectInput
              value={inspStatus}
              onChange={(e) => setInspStatus(e.target.value as InspectionStatus)}
            >
              <option value="Requested">Requested</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Rescheduled">Rescheduled</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </SelectInput>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Inspection Date</FieldLabel>
              <TextInput
                type="date"
                required
                value={inspDate}
                onChange={(e) => setInspDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel required>Inspection Time</FieldLabel>
              <TextInput
                required
                value={inspTime}
                onChange={(e) => setInspTime(e.target.value)}
                placeholder="10:00 AM"
              />
            </div>
          </div>
          <div>
            <FieldLabel>Outcome / Site Visit Notes</FieldLabel>
            <TextAreaInput
              rows={3}
              value={inspNotes}
              onChange={(e) => setInspNotes(e.target.value)}
              placeholder="Record attendance, client feedback, or reschedule reason..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingInspection(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={inspSaving}>
              {inspSaving ? 'Saving...' : 'Save Update'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
