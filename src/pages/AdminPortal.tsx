import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  Calendar,
  CreditCard,
  FileCheck2,
  KanbanSquare,
  LayoutDashboard,
  RefreshCw,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserCircle2,
} from 'lucide-react';
import { DashboardShell, type SidebarNavItem } from '../components/PortalLayout.tsx';
import { Button } from '../components/ui.tsx';
import { apiRequest } from '../lib/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { WorkspacePayload } from './admin/types.ts';
import { AdminCrmView, AdminOverviewView } from './admin/AdminDashboardViews.tsx';
import {
  AdminCustomersView,
  AdminInspectionsView,
  AdminInvestmentsView,
  AdminPaymentsView,
  AdminPropertiesView,
} from './admin/AdminOperationsViews.tsx';
import { AdminReportsView, AdminSettingsView, AdminStaffView } from './admin/AdminGovernanceViews.tsx';
import { AdminReportsReviewView } from './admin/AdminReportsReviewView.tsx';

export function AdminPortal() {
  const location = useLocation();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<WorkspacePayload>('/api/workspace/bootstrap');
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load CEO workspace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const path = location.pathname;
  const activeId =
    path.startsWith('/admin/crm') ? 'crm'
    : path.startsWith('/admin/properties') ? 'properties'
    : path.startsWith('/admin/customers') ? 'customers'
    : path.startsWith('/admin/inspections') ? 'inspections'
    : path.startsWith('/admin/payments') ? 'payments'
    : path.startsWith('/admin/investments') ? 'investments'
    : path.startsWith('/admin/staff') ? 'staff'
    : path.startsWith('/admin/reports-review') ? 'reports-review'
    : path.startsWith('/admin/reports') ? 'reports'
    : path.startsWith('/admin/settings') ? 'settings'
    : 'dashboard';

  const meta: Record<string, { title: string; subtitle: string }> = {
    dashboard: { title: 'CEO Dashboard', subtitle: 'Live executive overview powered by backend records' },
    crm: { title: 'CRM Pipeline Board', subtitle: 'Kanban, table, and list views with assignment history' },
    properties: { title: 'Property Inventory', subtitle: 'Manage listings, phases, availability, and demo record flags' },
    customers: { title: 'Customer Management', subtitle: 'Central directory of enquiries and buyer histories' },
    inspections: { title: 'Inspection Requests', subtitle: 'Assign staff and confirm requested site visits' },
    payments: { title: 'Sales & Payments', subtitle: 'Verify recorded payments and configure approved plans' },
    investments: { title: 'Investment Management', subtitle: 'Approve planning models and review investor enquiries' },
    staff: { title: 'Staff & Spotter', subtitle: 'Manage accounts, roles, credentials, and report accountability' },
    'reports-review': { title: 'Report Review', subtitle: 'Review, confirm, request revisions, retain, or audit staff follow-up reports' },
    reports: { title: 'Reports & Analytics', subtitle: 'Phase breakdowns and CSV exports' },
    settings: { title: 'Settings & Integrations', subtitle: 'Estate configuration, Google Sheets, and audit trail' },
  };

  const pendingReportCount = (data?.followUpReports || []).filter(
    (r) => !r.deletedAt && r.reviewStatus === 'Pending CEO Review'
  ).length;

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', to: '/admin/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'crm', label: 'CRM', to: '/admin/crm', icon: <KanbanSquare className="w-4 h-4" />, badge: data?.leads.filter((l) => l.stage === 'New').length },
    { id: 'customers', label: 'Customers', to: '/admin/customers', icon: <UserCircle2 className="w-4 h-4" /> },
    { id: 'properties', label: 'Properties', to: '/admin/properties', icon: <Building2 className="w-4 h-4" /> },
    { id: 'inspections', label: 'Inspections', to: '/admin/inspections', icon: <Calendar className="w-4 h-4" />, badge: data?.inspections.filter((i) => i.status === 'Requested').length },
    { id: 'payments', label: 'Payments', to: '/admin/payments', icon: <CreditCard className="w-4 h-4" />, badge: data?.payments.filter((p) => p.verificationStatus === 'unverified').length },
    { id: 'investments', label: 'Investments', to: '/admin/investments', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'reports-review', label: 'Report Review', to: '/admin/reports-review', icon: <FileCheck2 className="w-4 h-4" />, badge: pendingReportCount },
    { id: 'staff', label: 'Staff & Spotter', to: '/admin/staff', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'reports', label: 'Reports', to: '/admin/reports', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', to: '/admin/settings', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <DashboardShell
      title={meta[activeId].title}
      subtitle={meta[activeId].subtitle}
      items={navItems}
      activeId={activeId}
      onSelect={(item) => item.to && navigate(item.to)}
      headerActions={
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      }
    >
      {loading && !data ? (
        <div className="h-72 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
      ) : data ? (
        <>
          {activeId === 'dashboard' && <AdminOverviewView data={data} onNavigate={navigate} />}
          {activeId === 'crm' && <AdminCrmView data={data} onRefresh={load} />}
          {activeId === 'properties' && <AdminPropertiesView data={data} onRefresh={load} />}
          {activeId === 'customers' && <AdminCustomersView data={data} />}
          {activeId === 'inspections' && <AdminInspectionsView data={data} onRefresh={load} />}
          {activeId === 'payments' && <AdminPaymentsView data={data} onRefresh={load} />}
          {activeId === 'investments' && <AdminInvestmentsView data={data} onRefresh={load} />}
          {activeId === 'reports-review' && <AdminReportsReviewView data={data} onRefresh={load} />}
          {activeId === 'staff' && <AdminStaffView data={data} onRefresh={load} />}
          {activeId === 'reports' && <AdminReportsView data={data} />}
          {activeId === 'settings' && <AdminSettingsView data={data} onRefresh={load} />}
        </>
      ) : null}
    </DashboardShell>
  );
}
