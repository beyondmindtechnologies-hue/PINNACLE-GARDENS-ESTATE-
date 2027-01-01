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
import { Button, ErrorState } from '../components/ui.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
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
  const { user, persistence, clearSession, refreshBootstrapStatus } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const isCeo = (data?.user.role || user?.role) === 'ceo';

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [res] = await Promise.all([
        apiRequest<WorkspacePayload>('/api/workspace/bootstrap'),
        refreshBootstrapStatus(),
      ]);
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        notify('Your session expired or could not be verified. Please sign in again.', 'error');
        navigate('/staff/login', { replace: true });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to load management workspace.';
      setLoadError(msg);
      notify(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [clearSession, navigate, notify, refreshBootstrapStatus]);

  useEffect(() => {
    void load();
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

  useEffect(() => {
    if (!isCeo && (activeId === 'staff' || activeId === 'settings')) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [isCeo, activeId, navigate]);

  const meta: Record<string, { title: string; subtitle: string }> = {
    dashboard: { title: 'Management Dashboard', subtitle: 'Real-time estate operations across properties, leads, and inspections' },
    crm: { title: 'Leads & CRM', subtitle: 'Search, filter, assign, and track prospects across every stage' },
    properties: { title: 'Properties', subtitle: 'Manage listings, availability, photos, videos, and storage health' },
    customers: { title: 'Customers', subtitle: 'Buyer and enquirer profiles linked to CRM history' },
    inspections: { title: 'Inspections', subtitle: 'Book, assign, reschedule, and track site visits' },
    payments: { title: 'Sales & Payments', subtitle: 'Verify recorded payments and approved payment plans' },
    investments: { title: 'Investments', subtitle: 'Manage planning models and investor enquiries' },
    staff: { title: 'Staff Management', subtitle: 'Invite staff via email verification, manage roles, and review activity' },
    'reports-review': { title: 'Report Review', subtitle: 'Review, confirm, or request revisions on staff follow-up reports' },
    reports: { title: 'Business Reports', subtitle: 'Date-filtered pipeline, staff, inspection, and CSV reports' },
    settings: { title: 'Settings & Storage', subtitle: 'Estate configuration, Supabase status, Sheets sync, and audit log' },
  };

  const pendingReportCount = (data?.followUpReports || []).filter(
    (r) => !r.deletedAt && r.reviewStatus === 'Pending CEO Review'
  ).length;

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', to: '/admin/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'crm', label: 'Leads & CRM', to: '/admin/crm', icon: <KanbanSquare className="w-4 h-4" />, badge: data?.leads.filter((l) => l.stage === 'New').length },
    { id: 'properties', label: 'Properties', to: '/admin/properties', icon: <Building2 className="w-4 h-4" /> },
    { id: 'inspections', label: 'Inspections', to: '/admin/inspections', icon: <Calendar className="w-4 h-4" />, badge: data?.inspections.filter((i) => i.status === 'Requested').length },
    { id: 'customers', label: 'Customers', to: '/admin/customers', icon: <UserCircle2 className="w-4 h-4" /> },
    { id: 'payments', label: 'Payments', to: '/admin/payments', icon: <CreditCard className="w-4 h-4" />, badge: data?.payments.filter((p) => p.verificationStatus === 'unverified').length },
    { id: 'investments', label: 'Investments', to: '/admin/investments', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'reports-review', label: 'Report Review', to: '/admin/reports-review', icon: <FileCheck2 className="w-4 h-4" />, badge: pendingReportCount },
    ...(isCeo
      ? [{ id: 'staff', label: 'Staff', to: '/admin/staff', icon: <ShieldCheck className="w-4 h-4" /> }]
      : []),
    { id: 'reports', label: 'Reports', to: '/admin/reports', icon: <BarChart3 className="w-4 h-4" /> },
    ...(isCeo
      ? [{ id: 'settings', label: 'Settings', to: '/admin/settings', icon: <Settings className="w-4 h-4" /> }]
      : []),
  ];

  return (
    <DashboardShell
      title={meta[activeId].title}
      subtitle={meta[activeId].subtitle}
      items={navItems}
      activeId={activeId}
      onSelect={(item) => item.to && navigate(item.to)}
      headerActions={
        <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      }
    >
      {persistence?.mode === 'supabase_unavailable' && (
        <div
          role="alert"
          className="mb-5 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {isCeo ? (
              <>
                <strong>Database setup needed:</strong> Saving changes and sending staff invitations are paused until you run the database setup in Supabase.
              </>
            ) : (
              <>
                <strong>Database connection unavailable:</strong> Saving changes is paused right now. Please contact the administrator.
              </>
            )}
          </span>
          {isCeo && activeId !== 'settings' && (
            <button
              type="button"
              onClick={() => navigate('/admin/settings')}
              className="font-semibold text-amber-900 underline cursor-pointer"
            >
              Open Settings &amp; Storage
            </button>
          )}
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="h-28 rounded-2xl pge-skeleton border border-[#E5ECF6]" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl pge-skeleton border border-[#E5ECF6]" />
            ))}
          </div>
          <div className="h-64 rounded-2xl pge-skeleton border border-[#E5ECF6]" />
        </div>
      ) : loadError && !data ? (
        <ErrorState
          title="Unable to load management workspace"
          message={loadError}
          onRetry={load}
        />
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
          {activeId === 'staff' && isCeo && <AdminStaffView data={data} onRefresh={load} />}
          {activeId === 'reports' && <AdminReportsView data={data} />}
          {activeId === 'settings' && isCeo && <AdminSettingsView data={data} onRefresh={load} />}
        </>
      ) : null}
    </DashboardShell>
  );
}
