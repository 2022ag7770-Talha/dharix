'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Edit2, KeyRound, Lock, Plus, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { emitAccessDeniedAlert } from '@/lib/permissions';
import { resources } from '@/lib/resources';

export function StoreStaffIdsPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const activeStoreId = user?.activeStore?.id || user?.activeStoreId || '';

  const staffQuery = useQuery({
    queryKey: ['store-staff-ids', activeStoreId],
    queryFn: () => resources.storeStaffIds(activeStoreId),
    enabled: Boolean(activeStoreId),
  });

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON'>('SALESPERSON');
  const [newStaffCode, setNewStaffCode] = useState('');
  const [newPin, setNewPin] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [editingRow, setEditingRow] = useState<{
    id: string;
    name: string;
    role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
    storeStaffCode: string;
    newPassword: string;
    newPinCode: string;
  } | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      resources.createStoreStaffId(activeStoreId, {
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        ...(newStaffCode.trim() ? { storeStaffCode: newStaffCode.trim().toUpperCase() } : {}),
        ...(newPin.trim() ? { pinCode: newPin.trim() } : {}),
      }),
    onSuccess: (created) => {
      setShowCreate(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewStaffCode('');
      setNewPin('');
      setFeedback({
        type: 'ok',
        text: `Created Staff ID ${created.storeStaffCode} (${created.name}). They can now log in using email or ${created.storeStaffCode}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['store-staff-ids', activeStoreId] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback({ type: 'err', text: msg || 'Could not create Staff ID' });
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingRow) throw new Error('No row selected');
      return resources.updateStoreStaffId(activeStoreId, editingRow.id, {
        name: editingRow.name.trim(),
        storeStaffCode: editingRow.storeStaffCode.trim().toUpperCase(),
        role: editingRow.role,
        ...(editingRow.newPassword.trim() ? { newPassword: editingRow.newPassword.trim() } : {}),
        ...(editingRow.newPinCode.trim() ? { newPinCode: editingRow.newPinCode.trim() } : {}),
      });
    },
    onSuccess: (res) => {
      setEditingRow(null);
      setFeedback({ type: 'ok', text: `Updated Staff ID ${res.storeStaffCode}.` });
      queryClient.invalidateQueries({ queryKey: ['store-staff-ids', activeStoreId] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback({ type: 'err', text: msg || 'Update failed' });
    },
  });

  if (!activeStoreId) return null;

  const data = staffQuery.data;
  const staffList = data?.staff ?? [];

  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-black text-foreground">
              Store Staff Login IDs (Owner ID · Manager ID · Salesperson ID)
            </h2>
            <p className="text-xs text-muted-foreground">
              Staff can sign in on <code className="font-mono">/login</code> using either Email or their unique Store Staff ID (e.g. <code className="font-mono">OWN-001</code>, <code className="font-mono">MGR-001</code>, <code className="font-mono">SLS-001</code>).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!data?.canEditSalespersonIds) {
              emitAccessDeniedAlert(
                'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
              );
              return;
            }
            setShowCreate((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95"
        >
          <UserPlus className="h-4 w-4" />
          <span>{showCreate ? 'Close Form' : 'Create Staff ID'}</span>
        </button>
      </div>

      {/* Authority Notice */}
      <div className="rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
        <span>
          <strong>Strict Edit Lock:</strong> Only the <strong>Company Owner</strong>, assigned{' '}
          <strong>Dharix Account Manager</strong>, or <strong>Super Admin</strong> can edit or reset{' '}
          <code className="font-mono">Owner ID</code> and <code className="font-mono">Manager ID</code> privileges.
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-300 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4"
        >
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">Full Name *</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Ali Raza"
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
            />
          </div>
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">Email *</label>
            <input
              required
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="ali@store.pk"
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
            />
          </div>
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">Role *</label>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON')}
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold"
            >
              <option value="SALESPERSON">SALESPERSON (SLS-xxx)</option>
              {data?.canEditAllIds && <option value="STORE_MANAGER">STORE_MANAGER (MGR-xxx)</option>}
              {data?.canEditAllIds && <option value="COMPANY_OWNER">COMPANY_OWNER (OWN-xxx)</option>}
            </select>
          </div>
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              Staff Login ID (Auto if blank)
            </label>
            <input
              value={newStaffCode}
              onChange={(e) => setNewStaffCode(e.target.value.toUpperCase())}
              placeholder="e.g. SLS-002"
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs uppercase"
            />
          </div>
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">Initial Password *</label>
            <input
              required
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 6 characters"
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
            />
          </div>
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              4-Digit POS PIN (Optional)
            </label>
            <input
              maxLength={4}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="e.g. 4444"
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-border px-3.5 py-2 text-xs font-bold text-muted-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{createMutation.isPending ? 'Creating...' : 'Save Staff ID'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Staff IDs Table */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="min-w-full text-left text-xs">
          <thead className="bg-muted/50 text-xs font-bold uppercase text-muted-foreground border-b border-border">
            <tr>
              <th className="px-4 py-3">Staff Login ID</th>
              <th className="px-4 py-3">Name &amp; Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Branch Scope</th>
              <th className="px-4 py-3">POS PIN</th>
              <th className="px-4 py-3 text-right">Edit / Reset</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {staffList.map((row) => (
              <tr key={row.id} className="hover:bg-muted/20">
                <td className="px-4 py-3">
                  <span className="inline-block rounded-lg bg-primary/10 border border-primary/20 px-2.5 py-1 font-mono text-xs font-black text-primary">
                    {row.storeStaffCode || 'UNASSIGNED'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <p className="font-bold text-foreground">{row.name}</p>
                  <p className="text-[13px] text-muted-foreground">{row.email}</p>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                      row.role === 'COMPANY_OWNER'
                        ? 'bg-blue-100 text-blue-800'
                        : row.role === 'STORE_MANAGER'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {row.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{row.storeName}</td>
                <td className="px-4 py-3 font-mono text-[13px]">
                  {row.hasPin ? (
                    <span className="text-emerald-700 font-bold">Configured (••••)</span>
                  ) : (
                    <span className="text-muted-foreground">Not set</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  {row.canEdit ? (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingRow({
                          id: row.id,
                          name: row.name,
                          role: row.role,
                          storeStaffCode: row.storeStaffCode || '',
                          newPassword: '',
                          newPinCode: '',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-[13px] font-bold text-primary hover:bg-primary/10"
                    >
                      <Edit2 className="h-3 w-3" />
                      <span>Edit / Reset</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        emitAccessDeniedAlert(
                          'Access not granted for this user. Contact the Company Owner or Dharix Manager to modify Owner/Manager IDs.',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[13px] font-bold text-rose-700"
                    >
                      <Lock className="h-3 w-3" />
                      <span>Locked</span>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Edit / Reset Password & PIN Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-black text-foreground">
                Edit Staff ID · {editingRow.storeStaffCode || editingRow.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[13px] font-bold uppercase text-muted-foreground">Display Name</label>
                <input
                  value={editingRow.name}
                  onChange={(e) => setEditingRow({ ...editingRow, name: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[13px] font-bold uppercase text-muted-foreground">Store Staff ID</label>
                  <input
                    value={editingRow.storeStaffCode}
                    onChange={(e) =>
                      setEditingRow({ ...editingRow, storeStaffCode: e.target.value.toUpperCase() })
                    }
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="text-[13px] font-bold uppercase text-muted-foreground">Role</label>
                  <select
                    value={editingRow.role}
                    disabled={!data?.canEditAllIds}
                    onChange={(e) =>
                      setEditingRow({
                        ...editingRow,
                        role: e.target.value as 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON',
                      })
                    }
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs font-semibold disabled:opacity-60"
                  >
                    <option value="SALESPERSON">SALESPERSON</option>
                    {data?.canEditAllIds && <option value="STORE_MANAGER">STORE_MANAGER</option>}
                    {data?.canEditAllIds && <option value="COMPANY_OWNER">COMPANY_OWNER</option>}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[13px] font-bold uppercase text-muted-foreground">
                    Reset Password (Optional)
                  </label>
                  <input
                    type="password"
                    value={editingRow.newPassword}
                    onChange={(e) => setEditingRow({ ...editingRow, newPassword: e.target.value })}
                    placeholder="Leave blank to keep"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[13px] font-bold uppercase text-muted-foreground">
                    Reset 4-Digit PIN
                  </label>
                  <input
                    maxLength={4}
                    value={editingRow.newPinCode}
                    onChange={(e) =>
                      setEditingRow({
                        ...editingRow,
                        newPinCode: e.target.value.replace(/\D/g, '').slice(0, 4),
                      })
                    }
                    placeholder="4 digits"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{updateMutation.isPending ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
