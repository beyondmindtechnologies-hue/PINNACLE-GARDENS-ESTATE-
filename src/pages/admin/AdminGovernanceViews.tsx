import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  HardDrive,
  MailPlus,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  FieldLabel,
  Modal,
  SelectInput,
  StatusText,
  TextInput,
} from '../../components/ui.tsx';
import { apiRequest, downloadAuthenticatedCsv } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import type { SafeUser, StaffInvitationRecord, UserRole } from '../../shared/types.ts';
import type { WorkspacePayload } from './types.ts';

const JOB_POSITIONS = [
  'Sales Officer',
  'Marketing Officer',
  'Customer Relations Officer',
  'Property Officer',
  'Inspection Officer',
  'Executive Assistant',
  'Other',
];

const EMPLOYMENT_STATUSES = ['Active', 'On Leave', 'Suspended', 'Dismissed', 'Inactive'] as const;

export function AdminStaffView({ data, onRefresh }: { data: WorkspacePayload; onRefresh: () => Promise<void> }) {
  const { notify, confirm } = useToast();
  const { persistence } = useAuth();
  const dbUnavailable = persistence?.mode === 'supabase_unavailable';

  // Create Staff Modal
  const [open, setOpen] = useState(false);
  const [staffId, setStaffId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('Sales & Advisory');
  const [jobPosition, setJobPosition] = useState('Sales Officer');
  const [customPosition, setCustomPosition] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState<(typeof EMPLOYMENT_STATUSES)[number]>('Active');
  const [dateJoined, setDateJoined] = useState(new Date().toISOString().slice(0, 10));
  const [role, setRole] = useState<UserRole>('staff');
  const [tempPassword, setTempPassword] = useState('');

  // Invite Staff (Email Link) Modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteActionId, setInviteActionId] = useState<string | null>(null);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    department: 'Sales & Advisory',
    jobPosition: 'Sales Officer',
    role: 'staff' as UserRole,
  });

  // View / Edit / Reset Password Modals
  const [viewingStaff, setViewingStaff] = useState<SafeUser | null>(null);
  const [editingStaff, setEditingStaff] = useState<SafeUser | null>(null);
  const [editForm, setEditForm] = useState({
    staffId: '',
    fullName: '',
    phone: '',
    department: '',
    jobPosition: 'Sales Officer',
    dateJoined: '',
    role: 'staff' as UserRole,
    employmentStatus: 'Active' as (typeof EMPLOYMENT_STATUSES)[number],
  });
  const [resetTarget, setResetTarget] = useState<SafeUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  // Staff Spotter Filters
  const [perfStaffFilter, setPerfStaffFilter] = useState('All');
  const [perfDeptFilter, setPerfDeptFilter] = useState('All');
  const [perfReportStatusFilter, setPerfReportStatusFilter] = useState('All');

  const [loadingNextCode, setLoadingNextCode] = useState(false);
  const invitations: StaffInvitationRecord[] = data.staffInvitations || [];

  const reports = data.followUpReports || [];
  const departments = Array.from(new Set(data.staff.map((s) => s.department))).filter(Boolean);

  const openAddStaffModal = async () => {
    setOpen(true);
    setLoadingNextCode(true);
    try {
      const res = await apiRequest<{ staffCode: string }>('/api/admin/staff/next-code');
      setStaffId(res.staffCode);
    } catch {
      setStaffId('');
    } finally {
      setLoadingNextCode(false);
    }
  };

  const handleCopyStaffCode = async (code: string) => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      notify(`Copied ${code} to clipboard.`, 'success');
    } catch {
      notify(`Staff Code: ${code}`, 'info');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{
        staff: SafeUser;
        persistence?: { mode: 'supabase' | 'local_json' | 'supabase_unavailable'; tableReady: boolean; lastSyncedAt: string | null };
        warning?: string;
      }>('/api/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          staffId: staffId.trim(),
          fullName,
          email,
          phone,
          department,
          jobPosition: jobPosition === 'Other' ? customPosition.trim() || 'Staff Member' : jobPosition,
          employmentStatus,
          dateJoined,
          role,
          tempPassword,
        }),
      });
      if (res.warning || (res.persistence && res.persistence.mode !== 'supabase')) {
        notify(
          res.warning ||
            'Staff account saved to local storage only. Connect Supabase on both environments so it works on the live site.',
          'info'
        );
      } else {
        notify('Staff account created with mandatory first-login password change.', 'success');
      }
      setOpen(false);
      setStaffId('');
      setFullName('');
      setEmail('');
      setPhone('');
      setCustomPosition('');
      setTempPassword('');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not create the staff account. Check the details and try again.',
        'error'
      );
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; invitation: StaffInvitationRecord }>(
        '/api/admin/staff/invite',
        {
          method: 'POST',
          body: JSON.stringify(inviteForm),
        }
      );
      notify(
        `Invitation link sent to ${res.invitation.email}. Staff Code ${res.invitation.staffId} will activate once they set a password.`,
        'success'
      );
      setInviteOpen(false);
      setInviteForm({
        fullName: '',
        email: '',
        phone: '',
        department: 'Sales & Advisory',
        jobPosition: 'Sales Officer',
        role: 'staff',
      });
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not send the invitation right now. Wait a moment and try again.',
        'error'
      );
    } finally {
      setInviteBusy(false);
    }
  };

  const handleResendInvite = async (inv: StaffInvitationRecord) => {
    setInviteActionId(inv.id);
    try {
      await apiRequest(`/api/admin/staff/invitations/${inv.id}/resend`, { method: 'POST' });
      notify(`New invitation link sent to ${inv.email}.`, 'success');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not resend the invitation link right now. Wait a moment and try again.',
        'error'
      );
    } finally {
      setInviteActionId(null);
    }
  };

  const handleRevokeInvite = async (inv: StaffInvitationRecord) => {
    const ok = await confirm({
      title: `Revoke invitation for ${inv.fullName}?`,
      message: `${inv.email} will no longer be able to activate an account using this invitation.`,
      confirmLabel: 'Revoke Invite',
      destructive: true,
    });
    if (!ok) return;
    setInviteActionId(inv.id);
    try {
      await apiRequest(`/api/admin/staff/invitations/${inv.id}/revoke`, { method: 'POST' });
      notify(`Invitation revoked for ${inv.email}.`, 'success');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not cancel this invitation. Refresh the page and try again.',
        'error'
      );
    } finally {
      setInviteActionId(null);
    }
  };

  const openEditModal = (s: SafeUser) => {
    setEditingStaff(s);
    setEditForm({
      staffId: s.staffId || '',
      fullName: s.fullName,
      phone: s.phone,
      department: s.department,
      jobPosition: s.jobPosition || 'Sales Officer',
      dateJoined: s.dateJoined || s.createdAt.slice(0, 10),
      role: s.role,
      employmentStatus: s.employmentStatus || (s.status === 'active' ? 'Active' : s.status === 'suspended' ? 'Suspended' : s.status === 'dismissed' ? 'Dismissed' : 'Inactive'),
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    try {
      const res = await apiRequest<{
        staff: SafeUser;
        persistence?: { mode: 'supabase' | 'local_json' | 'supabase_unavailable'; tableReady: boolean; lastSyncedAt: string | null };
        warning?: string;
      }>(`/api/admin/staff/${editingStaff.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      if (res.warning || (res.persistence && res.persistence.mode !== 'supabase')) {
        notify(
          res.warning ||
            `Updated ${editForm.fullName} in local storage only (Supabase not connected).`,
          'info'
        );
      } else {
        notify(`Updated ${editForm.fullName}.`, 'success');
      }
      setEditingStaff(null);
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not save the staff changes. Please try again.',
        'error'
      );
    }
  };

  const changeStatus = async (s: SafeUser, status: 'active' | 'suspended' | 'inactive' | 'dismissed') => {
    if (status === 'dismissed') {
      const ok = await confirm({
        title: `Dismiss ${s.fullName}?`,
        message: 'Their login access will be revoked immediately and recorded in the immutable audit log.',
        confirmLabel: 'Dismiss Staff',
        destructive: true,
      });
      if (!ok) return;
    }
    try {
      await apiRequest(`/api/admin/staff/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify(`${s.fullName} marked ${status}.`, 'success');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not update the staff status. Refresh the page and try again.',
        'error'
      );
    }
  };

  const handleResetCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetBusy(true);
    try {
      await apiRequest(`/api/admin/staff/${resetTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ resetTempPassword: resetPassword }),
      });
      notify(`Temporary credentials reset for ${resetTarget.fullName}. They must change password on next login.`, 'success');
      setResetTarget(null);
      setResetPassword('');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not reset this password right now. Please try again.',
        'error'
      );
    } finally {
      setResetBusy(false);
    }
  };

  const filteredPerformanceStaff = data.staff.filter((s) => {
    if (perfStaffFilter !== 'All' && s.id !== perfStaffFilter) return false;
    if (perfDeptFilter !== 'All' && s.department !== perfDeptFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#64748B]">
          Public registration is disabled. Invite staff via a single-use email link, or issue temporary credentials directly.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={openAddStaffModal}>
            <Plus className="w-4 h-4" /> Direct Provisioning
          </Button>
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <MailPlus className="w-4 h-4" /> Invite Staff
          </Button>
        </div>
      </div>

      {!data.emailOtpReady && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            <strong>Invitation setup required:</strong> Configure your Supabase environment keys and database setup so invitation links can be sent by email. Open <strong>Settings &amp; Storage</strong> for details.
          </span>
        </div>
      )}

      <div className="rounded-2xl bg-white border border-[#E2E8F0] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
            <tr>
              <th className="px-4 py-3">Staff Member</th>
              <th className="px-4 py-3">Staff ID</th>
              <th className="px-4 py-3">Position / Dept</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Leads / Reports</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {data.staff.map((s) => {
              const assignedCount = data.leads.filter((l) => l.assignedStaffId === s.id).length;
              const submittedReports = reports.filter((r) => r.staffUserId === s.id && !r.deletedAt).length;
              return (
                <tr key={s.id} className="hover:bg-[#F3F6FC]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0F172A]">{s.fullName}</div>
                    <div className="text-xs text-[#64748B]">{s.email} · {s.phone}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[#0B1530] whitespace-nowrap">
                    {s.staffId || '—'}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-[#0F172A]">{s.jobPosition || 'Sales Officer'}</div>
                    <div className="text-[#64748B]">{s.department}</div>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium">{s.role.toUpperCase()}</td>
                  <td className="px-4 py-3 tabular-nums text-xs">
                    {assignedCount} leads · {submittedReports} reports
                  </td>
                  <td className="px-4 py-3">
                    <StatusText status={s.employmentStatus || s.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => setViewingStaff(s)}
                      className="text-xs font-semibold text-[#0B1530] hover:underline cursor-pointer"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(s);
                        setResetPassword('');
                      }}
                      className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                    >
                      Reset Login
                    </button>
                    {s.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => changeStatus(s, 'active')}
                        className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer"
                      >
                        Reactivate
                      </button>
                    )}
                    {s.status === 'active' && s.id !== data.user.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => changeStatus(s, 'suspended')}
                          className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                        >
                          Suspend
                        </button>
                        <button
                          type="button"
                          onClick={() => changeStatus(s, 'dismissed')}
                          className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Staff Email Link Invitations */}
      <section className="rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-[#0F172A]">Staff Invitations</h2>
            <p className="text-xs text-[#64748B]">
              Single-use expiring invitation links sent by email. Roles are assigned strictly by the CEO.
            </p>
          </div>
          <span className="text-xs font-medium text-[#64748B] tabular-nums">
            {invitations.filter((i) => i.status === 'pending').length} pending
          </span>
        </div>
        {invitations.length === 0 ? (
          <div className="px-5 py-6 text-xs text-[#64748B]">
            No email invitations sent yet. Click <strong>Invite Staff</strong> to onboard a new team member.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F3F6FC] text-xs text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-3">Invitee</th>
                  <th className="px-4 py-3">Staff Code</th>
                  <th className="px-4 py-3">Role / Dept</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {invitations.map((inv) => {
                  const busyRow = inviteActionId === inv.id;
                  const canResend = inv.status === 'pending' || inv.status === 'expired';
                  const canRevoke = inv.status === 'pending';
                  return (
                    <tr key={inv.id} className="hover:bg-[#F3F6FC]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0F172A]">{inv.fullName}</div>
                        <div className="text-xs text-[#64748B]">{inv.email} · {inv.phone}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#0B1530] whitespace-nowrap">
                        {inv.staffId}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-[#0F172A]">{inv.role.toUpperCase()}</div>
                        <div className="text-[#64748B]">{inv.department}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={inv.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                        {inv.usedAt
                          ? `Activated ${inv.usedAt.slice(0, 10)}`
                          : inv.expiresAt.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {canResend && (
                          <button
                            type="button"
                            disabled={busyRow}
                            onClick={() => void handleResendInvite(inv)}
                            className="text-xs font-semibold text-[#2F6BFF] hover:underline disabled:opacity-50 cursor-pointer"
                          >
                            Resend Link
                          </button>
                        )}
                        {canRevoke && (
                          <button
                            type="button"
                            disabled={busyRow}
                            onClick={() => void handleRevokeInvite(inv)}
                            className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50 cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                        {!canResend && !canRevoke && (
                          <span className="text-xs text-[#94A3B8]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Staff Spotter — Performance & Report Accountability */}
      <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-[#0F172A]">Staff Spotter · Performance &amp; Accountability</h2>
            <p className="text-xs text-[#64748B]">
              Combines verified in-app events with staff-submitted reports. Manually recorded interactions are explicitly labelled.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <SelectInput value={perfStaffFilter} onChange={(e) => setPerfStaffFilter(e.target.value)} className="w-40 py-1.5 text-xs">
              <option value="All">All Staff</option>
              {data.staff.map((s) => (
                <option key={s.id} value={s.id}>{s.fullName}</option>
              ))}
            </SelectInput>
            <SelectInput value={perfDeptFilter} onChange={(e) => setPerfDeptFilter(e.target.value)} className="w-40 py-1.5 text-xs">
              <option value="All">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </SelectInput>
            <SelectInput value={perfReportStatusFilter} onChange={(e) => setPerfReportStatusFilter(e.target.value)} className="w-44 py-1.5 text-xs">
              <option value="All">All Report Statuses</option>
              <option value="Pending CEO Review">Pending CEO Review</option>
              <option value="Confirmed by CEO">Confirmed by CEO</option>
              <option value="Requires Revision">Requires Revision</option>
            </SelectInput>
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPerformanceStaff.map((s) => {
            const assigned = data.leads.filter((l) => l.assignedStaffId === s.id).length;
            const converted = data.leads.filter((l) => l.assignedStaffId === s.id && l.stage === 'Converted').length;
            const lost = data.leads.filter((l) => l.assignedStaffId === s.id && l.stage === 'Lost').length;
            const staffReports = reports.filter((r) => {
              if (r.staffUserId !== s.id || r.deletedAt) return false;
              if (perfReportStatusFilter !== 'All' && r.reviewStatus !== perfReportStatusFilter) return false;
              return true;
            });
            const confirmed = reports.filter((r) => r.staffUserId === s.id && !r.deletedAt && r.reviewStatus === 'Confirmed by CEO').length;
            const revision = reports.filter((r) => r.staffUserId === s.id && !r.deletedAt && r.reviewStatus === 'Requires Revision').length;
            const inspections = data.inspections.filter((i) => i.assignedStaffId === s.id).length;
            const manualCalls = data.activities.filter((a) => a.staffId === s.id && a.origin === 'manual').length;
            return (
              <div key={s.id} className="rounded-xl border border-[#E2E8F0] bg-[#F3F6FC] p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#0F172A]">{s.fullName}</p>
                    <p className="text-[11px] text-[#64748B] font-mono">{s.staffId || '—'} · {s.jobPosition || s.role.toUpperCase()}</p>
                  </div>
                  <StatusText status={s.employmentStatus || s.status} />
                </div>
                <div className="grid grid-cols-2 gap-1.5 tabular-nums text-[#334155]">
                  <span>Assigned Leads: <strong>{assigned}</strong></span>
                  <span>Converted: <strong className="text-[#2F6BFF]">{converted}</strong></span>
                  <span>Lost: <strong className="text-red-600">{lost}</strong></span>
                  <span>Inspections: <strong>{inspections}</strong></span>
                  <span>Reports ({perfReportStatusFilter === 'All' ? 'All' : 'Filtered'}): <strong>{staffReports.length}</strong></span>
                  <span>Confirmed Reports: <strong className="text-[#2F6BFF]">{confirmed}</strong></span>
                  <span>Need Revision: <strong className="text-amber-700">{revision}</strong></span>
                  <span>Manually Recorded: <strong>{manualCalls}</strong></span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-2 divide-y divide-[#F1F5F9]">
          {data.activities.slice(0, 12).map((a) => (
            <div key={a.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold text-[#0F172A]">
                  {a.type} · <span className="font-normal text-[#475569]">{a.staffName}</span>
                </p>
                <p className="text-[#64748B]">{a.summary}</p>
              </div>
              <StatusText status={a.origin === 'manual' ? 'Manually Recorded' : 'System Event'} />
            </div>
          ))}
        </div>
      </section>

      {/* Add New Staff Modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add New Staff Account"
        subtitle="Issues temporary credentials requiring a password change on first login."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Staff Code (Auto-generated by server)</FieldLabel>
              <div className="flex gap-2">
                <TextInput
                  readOnly
                  value={loadingNextCode ? 'Generating...' : staffId}
                  placeholder="PGE-STAFF-0001"
                  className="font-mono bg-[#F3F6FC]"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopyStaffCode(staffId)}
                  disabled={!staffId}
                  aria-label="Copy Staff Code"
                >
                  <Copy className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-[11px] text-[#64748B] mt-1">
                Staff use this unique code with their password on the Staff Login tab.
              </p>
            </div>
            <div>
              <FieldLabel>Date Joined</FieldLabel>
              <TextInput type="date" value={dateJoined} onChange={(e) => setDateJoined(e.target.value)} />
            </div>
          </div>
          <div>
            <FieldLabel required>Full Name</FieldLabel>
            <TextInput required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Email</FieldLabel>
              <TextInput type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>Phone</FieldLabel>
              <TextInput required value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Job Position</FieldLabel>
              <SelectInput value={jobPosition} onChange={(e) => setJobPosition(e.target.value)}>
                {JOB_POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>{pos}</option>
                ))}
              </SelectInput>
            </div>
            <div>
              <FieldLabel>Department</FieldLabel>
              <TextInput value={department} onChange={(e) => setDepartment(e.target.value)} />
            </div>
          </div>
          {jobPosition === 'Other' && (
            <div>
              <FieldLabel required>Custom Job Position</FieldLabel>
              <TextInput required value={customPosition} onChange={(e) => setCustomPosition(e.target.value)} placeholder="Enter job title" />
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Assigned Role</FieldLabel>
              <SelectInput value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                <option value="staff">Staff</option>
                <option value="manager">Manager</option>
                <option value="ceo">CEO / Admin</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel>Employment Status</FieldLabel>
              <SelectInput
                value={employmentStatus}
                onChange={(e) => setEmploymentStatus(e.target.value as (typeof EMPLOYMENT_STATUSES)[number])}
              >
                {EMPLOYMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </SelectInput>
            </div>
          </div>
          <div>
            <FieldLabel required>Temporary Password (min 8 chars)</FieldLabel>
            <TextInput type="password" required minLength={8} value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} />
          </div>
          <Button type="submit" className="w-full">Create Staff Account</Button>
        </form>
      </Modal>

      {/* View Staff Profile Modal */}
      <Modal
        open={Boolean(viewingStaff)}
        onClose={() => setViewingStaff(null)}
        title={viewingStaff?.fullName || 'Staff Profile'}
        subtitle={viewingStaff?.staffId || ''}
        maxWidth="max-w-md"
      >
        {viewingStaff && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#0F172A]">{viewingStaff.jobPosition || 'Sales Officer'}</span>
              <StatusText status={viewingStaff.employmentStatus || viewingStaff.status} />
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 border border-[#E2E8F0]">
              <div><span className="text-[#64748B] block">Staff ID</span><strong className="font-mono">{viewingStaff.staffId || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Role</span><strong>{viewingStaff.role.toUpperCase()}</strong></div>
              <div><span className="text-[#64748B] block">Department</span><strong>{viewingStaff.department}</strong></div>
              <div><span className="text-[#64748B] block">Date Joined</span><strong>{viewingStaff.dateJoined || viewingStaff.createdAt.slice(0, 10)}</strong></div>
              <div className="col-span-2"><span className="text-[#64748B] block">Email</span><strong>{viewingStaff.email}</strong></div>
              <div className="col-span-2"><span className="text-[#64748B] block">Phone</span><strong className="tabular-nums">{viewingStaff.phone || '—'}</strong></div>
              <div className="col-span-2"><span className="text-[#64748B] block">Last Login</span><strong>{viewingStaff.lastLoginAt ? new Date(viewingStaff.lastLoginAt).toLocaleString('en-NG') : 'Never'}</strong></div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => { const s = viewingStaff; setViewingStaff(null); openEditModal(s); }}>Edit Staff</Button>
              <Button size="sm" onClick={() => setViewingStaff(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Staff Modal */}
      <Modal
        open={Boolean(editingStaff)}
        onClose={() => setEditingStaff(null)}
        title={`Edit Staff — ${editingStaff?.fullName || ''}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><FieldLabel>Staff ID</FieldLabel><TextInput value={editForm.staffId} onChange={(e) => setEditForm({ ...editForm, staffId: e.target.value })} /></div>
            <div><FieldLabel>Date Joined</FieldLabel><TextInput type="date" value={editForm.dateJoined} onChange={(e) => setEditForm({ ...editForm, dateJoined: e.target.value })} /></div>
          </div>
          <div><FieldLabel required>Full Name</FieldLabel><TextInput required value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} /></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><FieldLabel>Phone</FieldLabel><TextInput value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></div>
            <div><FieldLabel>Department</FieldLabel><TextInput value={editForm.department} onChange={(e) => setEditForm({ ...editForm, department: e.target.value })} /></div>
          </div>
          <div><FieldLabel>Job Position</FieldLabel><TextInput value={editForm.jobPosition} onChange={(e) => setEditForm({ ...editForm, jobPosition: e.target.value })} /></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Assigned Role</FieldLabel>
              <SelectInput value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}>
                <option value="staff">Staff</option>
                <option value="manager">Manager</option>
                <option value="ceo">CEO / Admin</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel>Employment Status</FieldLabel>
              <SelectInput
                value={editForm.employmentStatus}
                onChange={(e) =>
                  setEditForm({ ...editForm, employmentStatus: e.target.value as (typeof EMPLOYMENT_STATUSES)[number] })
                }
              >
                {EMPLOYMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </SelectInput>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingStaff(null)}>Cancel</Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Reset Login Credentials Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset Login Credentials"
        subtitle={`Issue a new temporary password for ${resetTarget?.fullName || ''}.`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleResetCredentials} className="space-y-4">
          <p className="text-xs text-[#64748B]">
            The previous password hash will be replaced immediately. The staff member will be forced to set a private password upon next login.
          </p>
          <div>
            <FieldLabel required>New Temporary Password (min 8 chars)</FieldLabel>
            <TextInput
              type="password"
              required
              minLength={8}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Enter new temporary password"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={resetBusy}>
              {resetBusy ? 'Resetting...' : 'Reset Temporary Password'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Invite Staff via Email Link Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Staff Member"
        subtitle="Supabase emails a single-use link to this staff member so they can set their own password. No link or password is shown here."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSendInvite} className="space-y-4">
          {dbUnavailable && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
              <strong>Database setup needed:</strong> Sending invitations is paused until the Supabase database setup is complete. Check <strong>Settings &amp; Storage</strong> first so no email is sent before it can be saved.
            </div>
          )}
          {!data.emailOtpReady && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
              Email delivery is not configured on this server yet. Submitting will return a setup error until Supabase Auth environment keys are configured.
            </div>
          )}
          <div>
            <FieldLabel required>Full Name</FieldLabel>
            <TextInput
              required
              value={inviteForm.fullName}
              onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Work Email</FieldLabel>
              <TextInput
                type="email"
                required
                placeholder="name@pinnaclegardenestate.ng"
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel required>Phone</FieldLabel>
              <TextInput
                required
                placeholder="+234 800 000 0000"
                value={inviteForm.phone}
                onChange={(e) => setInviteForm({ ...inviteForm, phone: e.target.value })}
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Department</FieldLabel>
              <TextInput
                required
                value={inviteForm.department}
                onChange={(e) => setInviteForm({ ...inviteForm, department: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel>Job Position</FieldLabel>
              <SelectInput
                value={inviteForm.jobPosition}
                onChange={(e) => setInviteForm({ ...inviteForm, jobPosition: e.target.value })}
              >
                {JOB_POSITIONS.filter((p) => p !== 'Other').map((pos) => (
                  <option key={pos} value={pos}>{pos}</option>
                ))}
              </SelectInput>
            </div>
          </div>
          <div>
            <FieldLabel>Authorised Role (server-enforced)</FieldLabel>
            <SelectInput
              value={inviteForm.role}
              onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as UserRole })}
            >
              <option value="staff">Staff</option>
              <option value="manager">Manager</option>
              <option value="ceo">CEO / Admin</option>
            </SelectInput>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={inviteBusy}>
              <Send className="w-4 h-4" />
              {inviteBusy ? 'Sending Link...' : 'Send Invitation Link'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminReportsView({ data }: { data: WorkspacePayload }) {
  const { notify } = useToast();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const handleExport = async (entity: 'leads' | 'customers' | 'payments' | 'properties') => {
    try {
      await downloadAuthenticatedCsv(entity);
      notify(`Downloaded pinnacle-${entity}.csv`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const inRange = (isoDate: string) => {
    const d = (isoDate || '').slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const filteredLeads = data.leads.filter((l) => inRange(l.createdAt));
  const filteredInspections = data.inspections.filter((i) => inRange(i.preferredDate));
  const filteredReports = (data.followUpReports || []).filter((r) => !r.deletedAt && inRange(r.createdAt));

  const stages = ['New', 'Contacted', 'Inspection', 'Negotiation', 'Converted', 'Lost'] as const;
  const staffRows = data.staff
    .filter((s) => s.role === 'staff' || filteredLeads.some((l) => l.assignedStaffId === s.id))
    .map((s) => {
      const assigned = filteredLeads.filter((l) => l.assignedStaffId === s.id);
      const converted = assigned.filter((l) => l.stage === 'Converted').length;
      const inspCount = filteredInspections.filter((i) => i.assignedStaffId === s.id).length;
      const reportCount = filteredReports.filter((r) => r.staffUserId === s.id).length;
      const confirmedCount = filteredReports.filter((r) => r.staffUserId === s.id && r.reviewStatus === 'Confirmed by CEO').length;
      const convRate = assigned.length > 0 ? Math.round((converted / assigned.length) * 100) : 0;
      return { staff: s, assigned: assigned.length, converted, convRate, inspCount, reportCount, confirmedCount };
    });

  const propertyPerf = data.properties
    .map((p) => ({
      property: p,
      enquiries: filteredLeads.filter((l) => l.propertyId === p.id).length,
      inspections: filteredInspections.filter((i) => i.propertyId === p.id).length,
    }))
    .filter((row) => row.enquiries > 0 || row.inspections > 0)
    .sort((a, b) => b.enquiries + b.inspections - (a.enquiries + a.inspections))
    .slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E5ECF6] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#0B1530]">Date Range:</span>
          <input
            type="date"
            aria-label="Report start date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-xl border border-[#DCE5F4] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
          />
          <span className="text-[#667085]">to</span>
          <input
            type="date"
            aria-label="Report end date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-xl border border-[#DCE5F4] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => { setDateFrom(''); setDateTo(''); }}
              className="text-xs font-semibold text-[#2F6BFF] hover:underline cursor-pointer ml-1"
            >
              Clear
            </button>
          )}
        </div>
        <p className="text-xs text-[#667085] tabular-nums">
          {filteredLeads.length} leads · {filteredInspections.length} inspections · {filteredReports.length} follow-up reports
        </p>
      </div>

      {/* CSV Exports */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {([
          { key: 'leads', label: 'CRM Leads CSV', count: data.leads.length },
          { key: 'customers', label: 'Customers CSV', count: data.customers.length },
          { key: 'properties', label: 'Properties CSV', count: data.properties.length },
          { key: 'payments', label: 'Payments CSV', count: data.payments.length },
        ] as const).map((item) => (
          <div key={item.key} className="rounded-2xl bg-white border border-[#E5ECF6] p-4 flex flex-col justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#0B1530]">{item.label}</p>
              <p className="text-xs text-[#667085] mt-0.5 tabular-nums">{item.count} record{item.count === 1 ? '' : 's'}</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => handleExport(item.key)}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          </div>
        ))}
      </div>

      {/* Leads by Status & Inspection Summary */}
      <div className="grid lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <h2 className="text-base font-semibold text-[#0B1530] mb-3">Leads by Status</h2>
          <div className="divide-y divide-[#EDF2F9] text-sm">
            {stages.map((st) => {
              const count = filteredLeads.filter((l) => l.stage === st).length;
              const pct = filteredLeads.length > 0 ? Math.round((count / filteredLeads.length) * 100) : 0;
              return (
                <div key={st} className="py-2 flex items-center justify-between gap-3">
                  <StatusText status={st} />
                  <span className="text-xs font-medium text-[#344054] tabular-nums">
                    {count} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <h2 className="text-base font-semibold text-[#0B1530] mb-3">Inspection Activity</h2>
          <div className="divide-y divide-[#EDF2F9] text-sm">
            {(['Requested', 'Scheduled', 'Rescheduled', 'Completed', 'Cancelled'] as const).map((st) => {
              const count = filteredInspections.filter((i) => i.status === st).length;
              return (
                <div key={st} className="py-2 flex items-center justify-between gap-3">
                  <StatusText status={st} />
                  <span className="text-xs font-medium text-[#344054] tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Staff Lead & Follow-up Performance */}
      <section className="rounded-2xl bg-white border border-[#E5ECF6] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5ECF6]">
          <h2 className="text-base font-semibold text-[#0B1530]">Staff Lead &amp; Follow-up Performance</h2>
          <p className="text-xs text-[#667085]">Calculated strictly from stored leads, inspections, and follow-up reports.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F8FAFC] text-xs text-[#667085] border-b border-[#E5ECF6]">
              <tr>
                <th className="px-4 py-3 font-medium">Staff Member</th>
                <th className="px-4 py-3 font-medium text-right">Assigned Leads</th>
                <th className="px-4 py-3 font-medium text-right">Converted</th>
                <th className="px-4 py-3 font-medium text-right">Conversion Rate</th>
                <th className="px-4 py-3 font-medium text-right">Inspections</th>
                <th className="px-4 py-3 font-medium text-right">Follow-up Reports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F9]">
              {staffRows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-[#667085]">No staff activity recorded in this period.</td></tr>
              ) : (
                staffRows.map((row) => (
                  <tr key={row.staff.id}>
                    <td className="px-4 py-3 font-semibold text-[#0B1530]">{row.staff.fullName}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.assigned}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.converted}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.convRate}%</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.inspCount}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.reportCount} ({row.confirmedCount} confirmed)</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Property Enquiry Performance & Phase Summary */}
      <div className="grid lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-2xl bg-white border border-[#E5ECF6] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5ECF6]">
            <h2 className="text-base font-semibold text-[#0B1530]">Property Enquiry Performance</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] text-xs text-[#667085] border-b border-[#E5ECF6]">
                <tr>
                  <th className="px-4 py-3 font-medium">Property</th>
                  <th className="px-4 py-3 font-medium text-right">Enquiries</th>
                  <th className="px-4 py-3 font-medium text-right">Inspections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F9]">
                {propertyPerf.length === 0 ? (
                  <tr><td colSpan={3} className="px-4 py-8 text-center text-xs text-[#667085]">No property-linked enquiries in this period.</td></tr>
                ) : (
                  propertyPerf.map((row) => (
                    <tr key={row.property.id}>
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs text-[#667085] mr-2">{row.property.referenceCode}</span>
                        <span className="font-medium text-[#0B1530]">{row.property.title}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.enquiries}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.inspections}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl bg-white border border-[#E5ECF6] p-5">
          <h2 className="text-base font-semibold text-[#0B1530] mb-3">Phase Summary</h2>
          <div className="space-y-3">
            {(['Phase 1', 'Phase 2', 'Phase 3'] as const).map((phase) => {
              const props = data.properties.filter((p) => p.phase === phase).length;
              const leads = filteredLeads.filter((l) => l.phase === phase).length;
              const sales = data.sales.filter((s) => s.phase === phase).length;
              return (
                <div key={phase} className="rounded-xl bg-[#F8FAFC] border border-[#E5ECF6] p-3.5 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-sm font-semibold text-[#0B1530]">{phase}</span>
                  <span className="text-[#475467]">{props} props · {leads} leads · {sales} sales</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

export function AdminSettingsView({ data, onRefresh }: { data: WorkspacePayload; onRefresh: () => Promise<void> }) {
  const { notify } = useToast();
  const [settings, setSettings] = useState(data.settings);
  const [sheets, setSheets] = useState(
    data.sheetsConfig || {
      enabled: false,
      spreadsheetId: '',
      worksheetName: 'Enquiries',
      syncEntities: {
        customerEnquiries: true,
        propertyEnquiries: true,
        staffLeads: true,
        investmentEnquiries: true,
        consultations: true,
        inspections: true,
        approvedSales: false,
        approvedPayments: false,
      },
      includeInternalNotes: false as const,
      lastSyncedAt: null,
    }
  );

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/settings', { method: 'PUT', body: JSON.stringify(settings) });
      notify('Estate settings saved.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    }
  };

  const saveSheets = async () => {
    try {
      await apiRequest('/api/admin/sheets/config', { method: 'PUT', body: JSON.stringify(sheets) });
      notify('Google Sheets configuration saved.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save Sheets config.', 'error');
    }
  };

  const runSheetsSync = async () => {
    try {
      await apiRequest('/api/admin/sheets/sync', { method: 'POST' });
      notify('Google Sheets sync completed.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sync blocked.', 'error');
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      {/* General Settings */}
      <form onSubmit={saveSettings} className="rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-4">
        <h2 className="text-[18px] font-semibold text-[#0F172A]">Estate &amp; Consultation Settings</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><FieldLabel>Business Name</FieldLabel><TextInput value={settings.businessName} onChange={(e) => setSettings({ ...settings, businessName: e.target.value })} /></div>
          <div><FieldLabel>Contact Phone</FieldLabel><TextInput value={settings.contactPhone} onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })} /></div>
          <div><FieldLabel>WhatsApp Number (digits)</FieldLabel><TextInput value={settings.whatsappNumber} onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })} /></div>
          <div><FieldLabel>Contact Email</FieldLabel><TextInput type="email" value={settings.contactEmail} onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })} /></div>
          <div>
            <FieldLabel>Consultation Mode</FieldLabel>
            <SelectInput value={settings.consultationMode} onChange={(e) => setSettings({ ...settings, consultationMode: e.target.value as 'Free' | 'Paid' })}>
              <option value="Free">Free</option>
              <option value="Paid">Paid</option>
            </SelectInput>
          </div>
          <div><FieldLabel>Consultation Fee (₦)</FieldLabel><TextInput type="number" min={0} value={settings.consultationFee} onChange={(e) => setSettings({ ...settings, consultationFee: Number(e.target.value) })} /></div>
          <div className="sm:col-span-2"><FieldLabel>Office Address</FieldLabel><TextInput value={settings.officeAddress} onChange={(e) => setSettings({ ...settings, officeAddress: e.target.value })} /></div>
        </div>
        <Button type="submit">Save Estate Settings</Button>
      </form>

      {/* Supabase Database & Storage Status */}
      <SupabaseStatusCard />

      {/* Google Sheets Integration */}
      <section className="rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-[#0F172A] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#2F6BFF]" />
              Google Sheets Integration
            </h2>
            <p className="text-xs text-[#64748B] mt-1">
              Server-side integration with idempotency keys. Internal notes are never exported to Sheets.
            </p>
          </div>
          <StatusText status={data.sheetsEnvConfigured ? 'Credentials Present' : 'Setup Required'} />
        </div>

        {!data.sheetsEnvConfigured && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Setup required:</strong> Add <code className="font-mono">GOOGLE_SERVICE_ACCOUNT_JSON</code> and <code className="font-mono">GOOGLE_SHEETS_SPREADSHEET_ID</code> in server environment secrets before live synchronization can run. No records are falsely marked synced.
            </span>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div><FieldLabel>Spreadsheet ID</FieldLabel><TextInput value={sheets.spreadsheetId} onChange={(e) => setSheets({ ...sheets, spreadsheetId: e.target.value })} placeholder="e.g. 1BxiMVs0XRA..." /></div>
          <div><FieldLabel>Worksheet Name</FieldLabel><TextInput value={sheets.worksheetName} onChange={(e) => setSheets({ ...sheets, worksheetName: e.target.value })} /></div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {(Object.keys(sheets.syncEntities) as Array<keyof typeof sheets.syncEntities>).map((key) => (
            <label key={key} className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={sheets.syncEntities[key]}
                onChange={(e) =>
                  setSheets({ ...sheets, syncEntities: { ...sheets.syncEntities, [key]: e.target.checked } })
                }
                className="accent-[#2F6BFF]"
              />
              <span className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
            </label>
          ))}
        </div>

        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={saveSheets}>Save Mapping</Button>
          <Button onClick={runSheetsSync}><RefreshCw className="w-4 h-4" /> Sync Now</Button>
        </div>

        {(data.sheetsSyncLogs || []).length > 0 && (
          <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
            <h3 className="text-xs font-bold text-[#0F172A]">Sync History</h3>
            {(data.sheetsSyncLogs || []).slice(0, 8).map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 text-xs py-1.5 border-b border-[#F1F5F9]">
                <div><span className="font-mono">{log.entityType}</span> — <span className="text-[#64748B]">{log.errorMessage || 'OK'}</span></div>
                <StatusText status={log.status} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Immutable Audit Log */}
      <section className="rounded-2xl bg-white border border-[#E2E8F0] p-6">
        <h2 className="text-[18px] font-semibold text-[#0F172A] mb-3">Audit Events</h2>
        {data.auditEvents.length === 0 ? (
          <EmptyState title="No audit events yet" description="Sensitive executive actions are logged here automatically." />
        ) : (
          <div className="divide-y divide-[#F1F5F9] max-h-80 overflow-y-auto pge-scroll">
            {data.auditEvents.slice(0, 40).map((ev) => (
              <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0F172A]">{ev.action} <span className="font-normal text-[#64748B]">by {ev.actorName}</span></p>
                  <p className="text-[#64748B]">{ev.details}</p>
                </div>
                <span className="font-mono text-[11px] text-[#94A3B8] shrink-0">{ev.createdAt.slice(0, 16).replace('T', ' ')}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface SupabaseStatusResponse {
  env: {
    hasUrl: boolean;
    hasAnonKey: boolean;
    hasServiceRoleKey: boolean;
    serverReady: boolean;
    missingVars: string[];
  };
  connected: boolean;
  mode: 'supabase' | 'local_json' | 'supabase_unavailable';
  schemaReady: boolean;
  appStateTableReady?: boolean;
  revokedTokensTableReady?: boolean;
  staffInvitationsTableReady?: boolean;
  emailOtpReady?: boolean;
  buckets: {
    propertyImages: boolean;
    propertyVideos?: boolean;
    reportAttachments: boolean;
  };
  authHardening?: {
    sessionSecretConfigured: boolean;
    envCeoConfigured: boolean;
    rateLimitingEnabled: boolean;
    tokenRevocationEnabled: boolean;
  };
  persistence?: {
    mode: 'supabase' | 'local_json' | 'supabase_unavailable';
    authoritative?: boolean;
    tableReady: boolean;
    lastSyncedAt: string | null;
    lastError?: string | null;
  };
  message: string;
}

function SupabaseStatusCard() {
  const { notify } = useToast();
  const [status, setStatus] = useState<SupabaseStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [settingUpBuckets, setSettingUpBuckets] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkStatus = useCallback(async (showToast = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<SupabaseStatusResponse>('/api/admin/supabase/status');
      setStatus(res);
      if (showToast) {
        const allReady =
          res.connected &&
          res.schemaReady &&
          Boolean(res.appStateTableReady) &&
          Boolean(res.revokedTokensTableReady) &&
          Boolean(res.staffInvitationsTableReady) &&
          Boolean(res.emailOtpReady) &&
          res.buckets.propertyImages &&
          Boolean(res.buckets.propertyVideos) &&
          res.buckets.reportAttachments;
        notify(
          allReady
            ? 'Supabase database, Email OTP, durable persistence, and all Storage buckets are ready.'
            : 'Supabase check completed — see status details below.',
          allReady ? 'success' : 'info'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to check Supabase connection.';
      setError(msg);
      if (showToast) notify(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const setupBuckets = useCallback(async () => {
    setSettingUpBuckets(true);
    setError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        created: string[];
        existing: string[];
        errors: string[];
        health: SupabaseStatusResponse;
      }>('/api/admin/supabase/setup-buckets', { method: 'POST' });
      setStatus(res.health);
      if (res.ok) {
        notify(
          res.created.length > 0
            ? `Created Storage bucket(s): ${res.created.join(', ')}.`
            : 'Both Storage buckets are already ready.',
          'success'
        );
      } else {
        const msg = res.errors.join(' | ') || 'Could not create Storage buckets.';
        setError(msg);
        notify(msg, 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create Storage buckets.';
      setError(msg);
      notify(msg, 'error');
    } finally {
      setSettingUpBuckets(false);
    }
  }, [notify]);

  useEffect(() => {
    void checkStatus(false);
  }, [checkStatus]);

  const envRows = [
    { name: 'SUPABASE_URL / VITE_SUPABASE_URL', ok: status?.env.hasUrl ?? false, note: 'Project URL' },
    { name: 'SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY', ok: status?.env.hasAnonKey ?? false, note: 'Public anon key (required for Email OTP)' },
    { name: 'SUPABASE_SERVICE_ROLE_KEY', ok: status?.env.hasServiceRoleKey ?? false, note: 'Server-only key' },
    {
      name: 'SESSION_SECRET',
      ok: status?.authHardening?.sessionSecretConfigured ?? false,
      note: 'Required on Vercel for session stability',
    },
  ];

  const bucketRows = [
    { name: 'property-images', ok: status?.buckets.propertyImages ?? false, note: 'Public · max 5 MB · JPG/PNG/WebP' },
    { name: 'property-videos', ok: status?.buckets.propertyVideos ?? false, note: 'Public · max 50 MB · MP4/WebM/MOV' },
    { name: 'report-attachments', ok: status?.buckets.reportAttachments ?? false, note: 'Private · max 5 MB · PDF/JPG/PNG/DOCX' },
  ];

  const missingBuckets = Boolean(
    status?.connected &&
      (!status.buckets.propertyImages || !status.buckets.propertyVideos || !status.buckets.reportAttachments)
  );
  const fullyReady = Boolean(
    status?.connected &&
      status.schemaReady &&
      status.appStateTableReady &&
      status.revokedTokensTableReady &&
      status.staffInvitationsTableReady &&
      status.emailOtpReady &&
      status.buckets.propertyImages &&
      status.buckets.propertyVideos &&
      status.buckets.reportAttachments
  );

  const badgeLabel = loading && !status
    ? 'Checking...'
    : status?.mode === 'supabase_unavailable'
      ? 'Supabase Unavailable'
      : fullyReady
        ? 'Supabase Connected'
        : status?.connected && !status.schemaReady
          ? 'Schema Needed'
          : missingBuckets
            ? 'Buckets Needed'
            : status?.connected && (!status.appStateTableReady || !status.revokedTokensTableReady || !status.staffInvitationsTableReady)
              ? 'Migration Needed'
              : 'Local Dev Store';

  return (
    <section className="rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold text-[#0F172A] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#2F6BFF]" />
            Supabase Database &amp; Storage
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Live server-side check of environment variables, schema tables, persistence status, and Storage buckets. Secret values are never displayed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusText status={badgeLabel} />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading || settingUpBuckets}
            onClick={() => void checkStatus(true)}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Testing...' : 'Test Connection'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900 flex items-start gap-2.5">
          <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {status && (
        <div
          className={`rounded-xl border p-4 text-xs flex flex-wrap items-start justify-between gap-3 ${
            fullyReady
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {fullyReady ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">
                Active storage mode:{' '}
                {status.mode === 'supabase'
                  ? 'Supabase Postgres (Durable)'
                  : status.mode === 'supabase_unavailable'
                    ? 'Supabase Unavailable (Writes Paused)'
                    : 'Local Development Store (data/db.json)'}
              </p>
              <p>{status.message}</p>
              {status.persistence?.lastError && (
                <p className="font-mono text-[11px] opacity-90">{status.persistence.lastError}</p>
              )}
            </div>
          </div>
          {missingBuckets && (
            <Button
              type="button"
              size="sm"
              disabled={settingUpBuckets || loading}
              onClick={() => void setupBuckets()}
            >
              <HardDrive className="w-3.5 h-3.5" />
              {settingUpBuckets ? 'Creating Buckets...' : 'Create Missing Buckets'}
            </Button>
          )}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F3F6FC] p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
            Server Environment &amp; Security
          </h3>
          <div className="divide-y divide-[#E2E8F0]">
            {envRows.map((row) => (
              <div key={row.name} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-semibold text-[#0F172A] truncate">{row.name}</p>
                  <p className="text-[11px] text-[#64748B]">{row.note}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                    row.ok ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {row.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  {row.ok ? 'Configured' : 'Missing'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F3F6FC] p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569] flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5" />
            Database Schema &amp; Storage Buckets
          </h3>
          <div className="divide-y divide-[#E2E8F0]">
            <div className="py-2 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold text-[#0F172A]">Core tables (profiles, properties)</p>
                <p className="text-[11px] text-[#64748B]">From /supabase/schema.sql</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                  status?.schemaReady ? 'text-emerald-700' : 'text-[#64748B]'
                }`}
              >
                {status?.schemaReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                {status?.schemaReady ? 'Ready' : status?.connected ? 'Missing' : 'Not checked'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-mono text-[11px] font-semibold text-[#0F172A]">app_state_records</p>
                <p className="text-[11px] text-[#64748B]">Durable JSONB persistence (migration 001)</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                  status?.appStateTableReady ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {status?.appStateTableReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                {status?.appStateTableReady ? 'Ready' : status?.connected ? 'Pending SQL' : 'Not checked'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-mono text-[11px] font-semibold text-[#0F172A]">revoked_tokens</p>
                <p className="text-[11px] text-[#64748B]">Cross-instance logout revocation (migration 001)</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                  status?.revokedTokensTableReady ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {status?.revokedTokensTableReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                {status?.revokedTokensTableReady ? 'Ready' : status?.connected ? 'Pending SQL' : 'Not checked'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-mono text-[11px] font-semibold text-[#0F172A]">staff_invitations</p>
                <p className="text-[11px] text-[#64748B]">Email OTP staff invitations &amp; RLS (migration 003)</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                  status?.staffInvitationsTableReady ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {status?.staffInvitationsTableReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                {status?.staffInvitationsTableReady ? 'Ready' : status?.connected ? 'Pending SQL' : 'Not checked'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold text-[#0F172A]">Supabase Auth Email OTP</p>
                <p className="text-[11px] text-[#64748B]">Required to email real verification codes</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                  status?.emailOtpReady ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {status?.emailOtpReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                {status?.emailOtpReady ? 'Configured' : 'Setup Needed'}
              </span>
            </div>
            {bucketRows.map((bucket) => (
              <div key={bucket.name} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-semibold text-[#0F172A]">{bucket.name}</p>
                  <p className="text-[11px] text-[#64748B]">{bucket.note}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                    bucket.ok ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {bucket.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  {bucket.ok ? 'Ready' : status?.connected ? 'Missing' : 'Not checked'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
