'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, KeyRound, Lock, MapPin, Shield, Trash2, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const isSalesperson = Boolean(
    currentUser &&
      currentUser.storeRole === 'SALESPERSON' &&
      !currentUser.isSuperAdmin &&
      !currentUser.isDharixManager,
  );
  const queryClient = useQueryClient();
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [invitePassword, setInvitePassword] = useState('changeme123!');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [inviteStoreId, setInviteStoreId] = useState('');
  const [inviteStoreRole, setInviteStoreRole] = useState<'STORE_MANAGER' | 'SALESPERSON' | 'COMPANY_OWNER'>('SALESPERSON');
  const [invitePinCode, setInvitePinCode] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: resources.users,
    enabled: !isSalesperson,
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: resources.roles,
    enabled: !isSalesperson,
  });

  const seatUsageQuery = useQuery({
    queryKey: ['seat-usage', inviteStoreId || currentUser?.activeStoreId],
    queryFn: () => resources.seatUsage(inviteStoreId || currentUser?.activeStoreId || undefined),
    enabled: !isSalesperson,
  });

  const storesQuery = useQuery({
    queryKey: ['stores'],
    queryFn: resources.stores,
    enabled: !isSalesperson,
  });

  const { mutate: inviteUser, isPending: isInviting } = useMutation({
    mutationFn: () =>
      resources.inviteUser({
        email: inviteEmail,
        name: inviteName,
        roleId: inviteRoleId || undefined,
        password: invitePassword || 'changeme123!',
        storeId: inviteStoreId || currentUser?.activeStoreId || undefined,
        storeRole: inviteStoreRole,
        pinCode: invitePinCode.trim() || undefined,
      }),
    onSuccess: () => {
      setShowInvite(false);
      setInviteEmail('');
      setInviteName('');
      setInvitePassword('changeme123!');
      setInviteRoleId('');
      setInvitePinCode('');
      setInviteError(null);
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['seat-usage'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setInviteError(err?.response?.data?.message || err?.message || 'Failed to invite user');
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ membershipId, roleId }: { membershipId: string; roleId: string }) =>
      resources.updateUserRole(membershipId, roleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (membershipId: string) => resources.deactivateUser(membershipId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['seat-usage'] });
    },
  });

  if (isSalesperson) {
    return (
      <PageContainer>
        <AccessNotGrantedBanner message="Access not granted for this user. Contact the Store Owner or Manager to request permission." />
      </PageContainer>
    );
  }

  if (usersQuery.isLoading || rolesQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading store team & seat allocations..." />
      </PageContainer>
    );
  }

  if (usersQuery.isError) {
    return (
      <PageContainer>
        <ErrorState title="Failed to load users" description="Verify your permissions and connection, then try again." />
      </PageContainer>
    );
  }

  const memberships = usersQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  const stores = storesQuery.data?.stores ?? currentUser?.stores ?? [];
  const seatUsage = seatUsageQuery.data;
  const isSeatLimitReached = Boolean(seatUsage?.isSeatLimitReached);

  return (
    <PageContainer>
      <PageHeader
        title="Users & Store Roles (RBAC)"
        description="Manage company owners, branch managers, salespersons, override PINs, and subscription seats."
        eyebrow="Team & Seat Limits"
        actions={
          <div className="flex items-center gap-2">
            {isSeatLimitReached ? (
              <Link
                href="/subscription"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 px-3 py-2 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition-colors"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>Upgrade for More Seats</span>
              </Link>
            ) : null}
            <Button
              disabled={isSeatLimitReached}
              title={
                isSeatLimitReached
                  ? `Seat limit reached (${seatUsage?.activeSeats}/${seatUsage?.maxUsersPerStore} on ${seatUsage?.planTier} plan) — upgrade your plan to add more staff`
                  : 'Add a new staff member to this store'
              }
              onClick={() => setShowInvite(!showInvite)}
            >
              {isSeatLimitReached ? <Lock className="h-4 w-4 mr-2" /> : <UserPlus className="h-4 w-4 mr-2" />}
              {showInvite ? 'Close Form' : '+ Add Staff'}
            </Button>
          </div>
        }
      />

      <div className="mt-6 space-y-6">
        {/* Seat Usage & Plan Cap Banner */}
        {seatUsage && (
          <div
            className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
              isSeatLimitReached
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-border bg-card'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">
                  Store Seat Allocation ({seatUsage.storeName ?? currentUser?.activeStore?.name ?? 'Main Branch'})
                </p>
                <p className="text-xs text-muted-foreground">
                  {seatUsage.activeSeats} of{' '}
                  {seatUsage.maxUsersPerStore === null ? 'Unlimited' : seatUsage.maxUsersPerStore} seats used on{' '}
                  <span className="font-bold text-foreground">{seatUsage.planTier}</span> plan
                </p>
              </div>
            </div>
            {isSeatLimitReached && (
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <span>Seat limit reached — upgrade to Pro (5/store) or Enterprise (Unlimited).</span>
                <Link href="/subscription" className="underline font-bold">
                  Upgrade →
                </Link>
              </div>
            )}
          </div>
        )}

        {showInvite && !isSeatLimitReached && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserPlus className="h-5 w-5 text-primary" />
                Add / Invite Store Staff Member
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e: React.FormEvent) => {
                  e.preventDefault();
                  inviteUser();
                }}
                className="space-y-4"
              >
                {inviteError && (
                  <div className="p-3 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-xl">
                    {inviteError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="inviteName">Full Name</Label>
                    <Input
                      id="inviteName"
                      placeholder="e.g. Bilal Ahmed"
                      value={inviteName}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInviteName(e.target.value)}
                      required
                      disabled={isInviting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="inviteEmail">Email / Login ID</Label>
                    <Input
                      id="inviteEmail"
                      type="email"
                      placeholder="cashier1@dharix.pk"
                      value={inviteEmail}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInviteEmail(e.target.value)}
                      required
                      disabled={isInviting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="invitePassword">Initial Password</Label>
                    <Input
                      id="invitePassword"
                      type="text"
                      value={invitePassword}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInvitePassword(e.target.value)}
                      required
                      disabled={isInviting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="inviteStoreRole">Branch Role</Label>
                    <select
                      id="inviteStoreRole"
                      value={inviteStoreRole}
                      onChange={(e) => setInviteStoreRole(e.target.value as 'STORE_MANAGER' | 'SALESPERSON' | 'COMPANY_OWNER')}
                      disabled={isInviting}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="SALESPERSON">Salesperson / Cashier</option>
                      <option value="STORE_MANAGER">Store Manager</option>
                      <option value="COMPANY_OWNER">Company Owner (All Branches)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="inviteStore">Assigned Branch</Label>
                    <select
                      id="inviteStore"
                      value={inviteStoreId || currentUser?.activeStoreId || ''}
                      onChange={(e) => setInviteStoreId(e.target.value)}
                      disabled={isInviting || inviteStoreRole === 'COMPANY_OWNER'}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      {inviteStoreRole === 'COMPANY_OWNER' ? (
                        <option value="">All Branches (Company-wide)</option>
                      ) : (
                        stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.city})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="invitePin">4-Digit Manager Override PIN (Optional)</Label>
                    <Input
                      id="invitePin"
                      type="password"
                      maxLength={4}
                      pattern="\d{4}"
                      placeholder="e.g. 4829"
                      value={invitePinCode}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInvitePinCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      disabled={isInviting}
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" disabled={isInviting}>
                    {isInviting ? 'Adding Staff...' : 'Add to Store Team'}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setShowInvite(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="p-0">
            {memberships.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={Users}
                  title="No team members yet"
                  description="Invite your first store manager or cashier to get started"
                />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {memberships.map((membership) => {
                  const isSelf = membership.user.id === currentUser?.id;
                  const su = membership.storeUser;
                  return (
                    <div key={membership.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                          <Shield className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">
                            {membership.user.name} {isSelf && <span className="text-xs text-muted-foreground">(You)</span>}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mt-0.5">
                            <span>{membership.user.email}</span>
                            {su && (
                              <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-foreground">
                                <MapPin className="h-2.5 w-2.5" />
                                {su.store ? `${su.store.name} (${su.store.city})` : 'All Branches'}
                              </span>
                            )}
                            {su?.hasPin && (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                <KeyRound className="h-2.5 w-2.5" />
                                Override PIN Set
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant={membership.role.name === 'Owner' ? 'default' : 'secondary'}>
                          {su?.role ?? membership.role.name}
                        </Badge>
                        {!isSelf && roles.length > 0 && (
                          <select
                            aria-label={`Change role for ${membership.user.name}`}
                            value={membership.role.id}
                            disabled={updateRoleMutation.isPending}
                            onChange={(e) =>
                              updateRoleMutation.mutate({
                                membershipId: membership.id,
                                roleId: e.target.value,
                              })
                            }
                            className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
                          >
                            {roles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        )}
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Deactivate ${membership.user.name} from this store?`)) {
                                deactivateMutation.mutate(membership.id);
                              }
                            }}
                            disabled={deactivateMutation.isPending}
                            className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 px-2.5 py-1 text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
