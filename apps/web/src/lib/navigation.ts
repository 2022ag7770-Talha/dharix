import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  Boxes,
  CreditCard,
  HelpCircle,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
} from 'lucide-react';

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  section: 'primary' | 'secondary';
  featureKey?: string;
  permissionKey?: string;
  availability: 'implemented' | 'planned';
};

export const navigationItems: NavigationItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, section: 'primary', permissionKey: 'dashboard', availability: 'implemented' },
  { label: 'Sales', href: '/sales', icon: ShoppingCart, section: 'primary', permissionKey: 'pos', availability: 'implemented' },
  { label: 'POS', href: '/pos', icon: ShoppingCart, section: 'primary', permissionKey: 'pos', availability: 'implemented' },
  { label: 'Products', href: '/products', icon: Package, section: 'primary', permissionKey: 'products', availability: 'implemented' },
  { label: 'Categories', href: '/categories', icon: Package, section: 'primary', permissionKey: 'products', availability: 'implemented' },
  { label: 'Inventory', href: '/inventory', icon: Boxes, section: 'primary', permissionKey: 'inventory', availability: 'implemented' },
  { label: 'Customers', href: '/customers', icon: Users, section: 'primary', permissionKey: 'customers', availability: 'implemented' },
  { label: 'Expenses', href: '/expenses', icon: Receipt, section: 'primary', permissionKey: 'expenses', availability: 'implemented' },
  { label: 'Reports', href: '/reports', icon: BarChart3, section: 'primary', permissionKey: 'reports', availability: 'implemented' },
  { label: 'Employees', href: '/employees', icon: UserCog, section: 'primary', featureKey: 'employees', permissionKey: 'dashboard', availability: 'implemented' },
  { label: 'Suppliers', href: '/suppliers', icon: Truck, section: 'primary', featureKey: 'suppliers', permissionKey: 'inventory', availability: 'implemented' },
  { label: 'Settings', href: '/settings', icon: Settings, section: 'secondary', permissionKey: 'settings', availability: 'implemented' },
  { label: 'Invoice Setup', href: '/invoice-setup', icon: Receipt, section: 'secondary', permissionKey: 'settings', availability: 'implemented' },
  { label: 'Subscription', href: '/subscription', icon: CreditCard, section: 'secondary', permissionKey: 'subscription', availability: 'implemented' },
  { label: 'Help', href: '/help', icon: HelpCircle, section: 'secondary', availability: 'implemented' },
];

export function getNavigationItem(pathname: string) {
  const found = navigationItems.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  if (found) return found;
  if (pathname === '/invoice-setup' || pathname.startsWith('/invoice-setup/')) {
    return { label: 'Invoice Setup', href: '/invoice-setup', icon: Receipt, section: 'secondary' as const, availability: 'implemented' as const };
  }
  if (pathname === '/manager-admin' || pathname.startsWith('/manager-admin/')) {
    return { label: 'Dharix Manager Portal', href: '/manager-admin', icon: UserCog, section: 'secondary' as const, availability: 'implemented' as const };
  }
  if (pathname === '/super-admin' || pathname.startsWith('/super-admin/')) {
    return { label: 'Platform Super-Admin', href: '/super-admin', icon: Settings, section: 'secondary' as const, availability: 'implemented' as const };
  }
  return undefined;
}

export function isNavigationItemActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
