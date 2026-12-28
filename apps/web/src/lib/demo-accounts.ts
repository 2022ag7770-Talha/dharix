export type DemoAccountPreset = {
  id: string;
  label: string;
  shortLabel: string;
  badge: string;
  email: string;
  password: string;
  storeName: string;
  hint: string;
  redirectPath: string;
  accentClass: string;
};

export const DEMO_ACCOUNTS: DemoAccountPreset[] = [
  {
    id: 'super-admin',
    label: 'Platform Super Admin',
    shortLabel: 'Super Admin',
    badge: 'SUPER_ADMIN',
    email: 'admin@dharix.com',
    password: 'Admin@123',
    storeName: 'Dharix Platform HQ',
    hint: 'Platform SaaS control, plans & all companies',
    redirectPath: '/super-admin',
    accentClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
  {
    id: 'dharix-manager',
    label: 'Dharix Account Manager',
    shortLabel: 'Dharix Mgr',
    badge: 'DHARIX_MANAGER',
    email: 'account.manager@dharix.com',
    password: 'DharixMgr@123',
    storeName: 'Assigned Client Stores',
    hint: 'Regional manager for Dharix Demo Retail — resets Owner/Staff IDs',
    redirectPath: '/manager-admin',
    accentClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
  {
    id: 'company-owner',
    label: 'Company Owner (OWN-001)',
    shortLabel: 'Owner · OWN-001',
    badge: 'OWN-001',
    email: 'owner@dharix.com',
    password: 'Owner@123',
    storeName: 'Dharix Demo Retail Pvt Ltd',
    hint: 'All branches (Super Mart, Tech Hub, Prince Store), PIN 1111',
    redirectPath: '/dashboard',
    accentClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
  {
    id: 'store-manager',
    label: 'Store Manager (MGR-001)',
    shortLabel: 'Manager · MGR-001',
    badge: 'MGR-001',
    email: 'manager@dharix.com',
    password: 'Manager@123',
    storeName: 'Super Mart - Islamabad',
    hint: 'Branch ops, GST, Invoice Setup, PIN 2222 override',
    redirectPath: '/pos',
    accentClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'salesperson',
    label: 'Salesperson (SLS-001)',
    shortLabel: 'Sales · SLS-001',
    badge: 'SLS-001',
    email: 'sales@dharix.com',
    password: 'Sales@123',
    storeName: 'Super Mart - Islamabad',
    hint: 'Counter POS only; triggers Red Alert on restricted modules',
    redirectPath: '/pos',
    accentClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  {
    id: 'trial-owner',
    label: 'Trial Store Owner',
    shortLabel: '3-Day Trial',
    badge: 'TRIAL',
    email: 'trial@dharix.com',
    password: 'Trial@123',
    storeName: 'Lahore Fresh Trial Mart',
    hint: 'Active 3-day free trial & feature locks',
    redirectPath: '/dashboard',
    accentClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  },
];
