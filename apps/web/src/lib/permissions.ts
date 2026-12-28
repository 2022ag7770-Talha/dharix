import type { User } from '@/contexts/auth-context';

export type PermissionKey =
  | 'pos'
  | 'sales_view'
  | 'customers_view'
  | 'customers_delete'
  | 'inventory_view'
  | 'inventory_costs'
  | 'products_manage'
  | 'suppliers_manage'
  | 'expenses_manage'
  | 'reports_view'
  | 'employees_manage'
  | 'settings_access'
  | 'invoice_setup'
  | 'subscription_manage'
  | 'staff_ids_owner_manager'
  | 'staff_ids_salesperson'
  | 'super_admin'
  | 'manager_admin';

export const ACCESS_DENIED_EVENT = 'dharix:access-not-granted';

export function emitAccessDeniedAlert(message?: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ title: string; message: string }>(ACCESS_DENIED_EVENT, {
      detail: {
        title: 'Access Not Granted',
        message:
          message ||
          'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      },
    }),
  );
}

export function getAccessDeniedMessage(user: User | null, permission?: PermissionKey): string {
  if (user?.storeRole === 'STORE_MANAGER') {
    return 'Access not granted for this user. Contact the Company Owner or Dharix Manager to request permission.';
  }
  if (permission === 'super_admin' || permission === 'manager_admin') {
    return 'Access not granted for this user. Contact the Company Owner or Dharix Manager to request permission.';
  }
  return 'Access not granted for this user. Contact the Store Owner or Manager to request permission.';
}

export function hasPermission(user: User | null | undefined, permission: PermissionKey): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;

  if (permission === 'super_admin') {
    return Boolean(user.isSuperAdmin);
  }
  if (permission === 'manager_admin') {
    return Boolean(user.isDharixManager || user.isSuperAdmin);
  }
  if (user.isDharixManager) {
    // Dharix Regional/Account Managers can inspect assigned stores & manage staff IDs
    return true;
  }

  const role = user.storeRole ?? 'SALESPERSON';

  if (role === 'COMPANY_OWNER') {
    return true;
  }

  if (role === 'STORE_MANAGER') {
    switch (permission) {
      case 'subscription_manage':
      case 'staff_ids_owner_manager':
        return false;
      default:
        return true;
    }
  }

  // SALESPERSON strict matrix
  switch (permission) {
    case 'pos':
    case 'customers_view':
    case 'inventory_view':
      return true;
    default:
      return false;
  }
}
