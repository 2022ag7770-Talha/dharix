'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, KeyRound, Plus, Power, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { resources } from '@/lib/resources';

export function DharixManagersTab() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['super-admin-dharix-managers'],
    queryFn: resources.superAdminDharixManagers,
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [initialCompanyId, setInitialCompanyId] = useState('');
  const [assignSelection, setAssignSelection] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [resetModal, setResetModal] = useState<{ id: string; name: string; email: string } | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [deleteModal, setDeleteModal] = useState<{ id: string; name: string; email: string } | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      resources.superAdminCreateDharixManager({
        name: name.trim(),
        email: email.trim(),
        password,
        ...(initialCompanyId ? { companyIds: [initialCompanyId] } : {}),
      }),
    onSuccess: (created) => {
      setName('');
      setEmail('');
      setPassword('');
      setInitialCompanyId('');
      setNotice({ type: 'ok', text: `Created Dharix Manager "${created.name}" (${created.email}).` });
      queryClient.invalidateQueries({ queryKey: ['super-admin-dharix-managers'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Could not create Dharix Manager' });
    },
  });

  const assignMutation = useMutation({
    mutationFn: ({ managerId, companyId }: { managerId: string; companyId: string }) =>
      resources.superAdminAssignCompanyToManager(managerId, companyId),
    onSuccess: () => {
      setNotice({ type: 'ok', text: 'Company assigned to Dharix Manager.' });
      queryClient.invalidateQueries({ queryKey: ['super-admin-dharix-managers'] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: ({ managerId, companyId }: { managerId: string; companyId: string }) =>
      resources.superAdminRevokeCompanyFromManager(managerId, companyId),
    onSuccess: () => {
      setNotice({ type: 'ok', text: 'Company access revoked from Dharix Manager.' });
      queryClient.invalidateQueries({ queryKey: ['super-admin-dharix-managers'] });
    },
  });

  const updateManagerMutation = useMutation({
    mutationFn: (payload: { managerId: string; isActive?: boolean; newPassword?: string }) =>
      resources.superAdminUpdateDharixManager(payload.managerId, {
        ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
        ...(payload.newPassword ? { newPassword: payload.newPassword } : {}),
      }),
    onSuccess: (updated, vars) => {
      setResetModal(null);
      setResetPasswordInput('');
      setNotice({
        type: 'ok',
        text: vars.newPassword
          ? `Password reset for "${updated.name}".`
          : `Account "${updated.name}" is now ${updated.isActive ? 'Active' : 'Deactivated'}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-dharix-managers'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Could not update Dharix Manager' });
    },
  });

  const deleteManagerMutation = useMutation({
    mutationFn: (managerId: string) => resources.superAdminDeleteDharixManager(managerId),
    onSuccess: (res) => {
      setDeleteModal(null);
      setNotice({ type: 'ok', text: `Deleted Dharix Manager account (${res.email}).` });
      queryClient.invalidateQueries({ queryKey: ['super-admin-dharix-managers'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Could not delete Dharix Manager' });
    },
  });

  const managers = query.data?.managers ?? [];
  const availableCompanies = query.data?.availableCompanies ?? [];

  return (
    <section className="mt-5 space-y-5">
      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-[#ECFDF5] text-[#059669] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-red-200 bg-[#FEF2F2] text-[#DC2626] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Create Dharix Regional / Account Manager */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-400">
            <UserPlus className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm font-black text-foreground">Create Dharix Regional / Account Manager</h3>
            <p className="text-xs text-muted-foreground">
              Sub-admin accounts scoped strictly to assigned client companies — can manage store Staff IDs and inspect branch health without seeing platform revenue.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="text-xs font-bold uppercase text-muted-foreground">Manager Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Regional Manager ISB"
              className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-bold uppercase text-muted-foreground">Email *</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="regional.isb@dharix.com"
              className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-bold uppercase text-muted-foreground">Password *</label>
            <input
              required
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 chars"
              className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-bold uppercase text-muted-foreground">Initial Company</label>
            <select
              value={initialCompanyId}
              onChange={(e) => setInitialCompanyId(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-2.5 text-sm"
            >
              <option value="">Assign later...</option>
              {availableCompanies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.planTier})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="h-10 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-sm font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="h-4 w-4" />
            <span>{createMutation.isPending ? 'Creating...' : 'Create Manager'}</span>
          </button>
        </form>
      </div>

      {/* Active Dharix Managers & Assigned Companies */}
      <div className="space-y-3">
        {managers.map((mgr) => {
          const assignedIds = new Set(mgr.assignedCompanies.map((a) => a.companyId));
          const unassignedOptions = availableCompanies.filter((c) => !assignedIds.has(c.id));
          return (
            <div key={mgr.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-300 font-black text-sm">
                    {mgr.name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="text-sm font-black text-foreground flex flex-wrap items-center gap-2">
                      <span>{mgr.name}</span>
                      <span className="rounded bg-[#EFF6FF] dark:bg-blue-950/70 px-2 py-0.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
                        DHARIX_MANAGER
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-bold ${
                          mgr.isActive
                            ? 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-[#FEF2F2] text-[#DC2626] dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        {mgr.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">{mgr.email}</p>
                  </div>
                </div>

                {/* Account Lifecycle Actions + Assign Company */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResetPasswordInput('');
                      setResetModal({ id: mgr.id, name: mgr.name, email: mgr.email });
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground hover:bg-muted"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[#1D4ED8]" />
                    <span>Reset Password</span>
                  </button>
                  <button
                    type="button"
                    disabled={updateManagerMutation.isPending}
                    onClick={() =>
                      updateManagerMutation.mutate({ managerId: mgr.id, isActive: !mgr.isActive })
                    }
                    className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                      mgr.isActive
                        ? 'border-amber-300 bg-[#FFFBEB] text-[#D97706] hover:bg-amber-600 hover:text-white dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'border-emerald-300 bg-[#ECFDF5] text-[#059669] hover:bg-emerald-600 hover:text-white dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{mgr.isActive ? 'Deactivate' : 'Activate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteModal({ id: mgr.id, name: mgr.name, email: mgr.email })}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-3 text-xs font-bold text-[#DC2626] dark:text-red-300 hover:bg-[#DC2626] hover:text-white transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>

                  <select
                    value={assignSelection[mgr.id] || ''}
                    onChange={(e) => setAssignSelection((p) => ({ ...p, [mgr.id]: e.target.value }))}
                    className="h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  >
                    <option value="">Assign Client Company...</option>
                    {unassignedOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.planTier})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!assignSelection[mgr.id] || assignMutation.isPending}
                    onClick={() => {
                      const cid = assignSelection[mgr.id];
                      if (!cid) return;
                      assignMutation.mutate({ managerId: mgr.id, companyId: cid });
                      setAssignSelection((p) => ({ ...p, [mgr.id]: '' }));
                    }}
                    className="h-9 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Assign
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Assigned Client Companies ({mgr.assignedCompanies.length})
                </p>
                {mgr.assignedCompanies.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No companies assigned yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {mgr.assignedCompanies.map((a) => (
                      <div
                        key={a.assignmentId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span>{a.companyName}</span>
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {a.planTier} · {a.subscriptionStatus} · {a.storesCount} stores · {a.staffCount} staff
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => revokeMutation.mutate({ managerId: mgr.id, companyId: a.companyId })}
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          title="Revoke assignment"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {managers.length === 0 && !query.isLoading && (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
            <ShieldCheck className="h-8 w-8 mx-auto mb-2 opacity-40" />
            No Dharix Account Managers created yet.
          </div>
        )}
      </div>

      {/* Reset Manager Password Modal */}
      {resetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setResetModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-foreground">Reset Manager Password</h3>
                <p className="text-xs text-muted-foreground">{resetModal.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setResetModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (resetPasswordInput.length < 6) return;
                updateManagerMutation.mutate({ managerId: resetModal.id, newPassword: resetPasswordInput });
              }}
              className="space-y-3"
            >
              <div>
                <label className="text-xs font-bold text-foreground">New Password (min 6 characters)</label>
                <input
                  required
                  minLength={6}
                  type="password"
                  value={resetPasswordInput}
                  onChange={(e) => setResetPasswordInput(e.target.value)}
                  placeholder="Enter new password"
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setResetModal(null)}
                  className="h-9 rounded-xl border border-border px-4 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateManagerMutation.isPending || resetPasswordInput.length < 6}
                  className="h-9 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white disabled:opacity-50"
                >
                  {updateManagerMutation.isPending ? 'Saving...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Manager Confirmation Modal */}
      {deleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setDeleteModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-red-300 dark:border-red-900 bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-[#DC2626] dark:text-red-400">Delete Account Manager</h3>
                <p className="text-xs text-muted-foreground">{deleteModal.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-foreground leading-relaxed">
              Permanently remove Dharix Account Manager <strong>{deleteModal.name}</strong> and revoke all company
              assignments? Assigned client companies will not be affected.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setDeleteModal(null)}
                className="h-9 rounded-xl border border-border px-4 text-xs font-bold text-muted-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteManagerMutation.isPending}
                onClick={() => deleteManagerMutation.mutate(deleteModal.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleteManagerMutation.isPending ? 'Deleting...' : 'Delete Manager'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
