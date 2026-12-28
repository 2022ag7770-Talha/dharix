import { NextResponse, type NextRequest } from 'next/server';

const STORE_BACKOFFICE_PREFIXES = [
  '/dashboard',
  '/sales',
  '/products',
  '/categories',
  '/expenses',
  '/reports',
  '/employees',
  '/suppliers',
  '/settings',
  '/invoice-setup',
  '/subscription',
];

const STORE_ALL_PREFIXES = [
  ...STORE_BACKOFFICE_PREFIXES,
  '/pos',
  '/inventory',
  '/customers',
  '/my-shift',
  '/my-commission',
];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const role = request.cookies.get('dharix_role')?.value?.toUpperCase();

  // Unauthenticated visits are handled by ProtectedRoute -> /login
  if (!role) {
    return NextResponse.next();
  }

  // Shell A: Platform Super Admin ONLY
  if (pathname === '/super-admin' || pathname.startsWith('/super-admin/')) {
    if (role !== 'SUPER_ADMIN') {
      const url = request.nextUrl.clone();
      url.pathname = '/access-denied';
      url.searchParams.set('reason', 'Platform Super-Admin privileges are required.');
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Shell B: Dharix Account / Regional Manager (and Super Admin) ONLY
  if (pathname === '/manager-admin' || pathname.startsWith('/manager-admin/')) {
    if (role !== 'DHARIX_MANAGER' && role !== 'SUPER_ADMIN') {
      const url = request.nextUrl.clone();
      url.pathname = '/access-denied';
      url.searchParams.set('reason', 'Dharix Account Manager privileges are required.');
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Dharix Account Managers cannot open Store POS / ERP screens directly
  if (role === 'DHARIX_MANAGER' && matchesPrefix(pathname, STORE_ALL_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = '/access-denied';
    url.searchParams.set('reason', 'Dharix Account Managers operate exclusively inside the Regional Support Desk.');
    return NextResponse.redirect(url);
  }

  // Store Managers cannot access owner-only Subscription Billing
  if (role === 'STORE_MANAGER' && (pathname === '/subscription' || pathname.startsWith('/subscription/'))) {
    const url = request.nextUrl.clone();
    url.pathname = '/access-denied';
    url.searchParams.set('reason', 'Subscription & billing controls are restricted to the Company Owner.');
    return NextResponse.redirect(url);
  }

  // Salesperson / Cashier cannot access Back-Office ERP pages
  if (role === 'SALESPERSON' && matchesPrefix(pathname, STORE_BACKOFFICE_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = '/access-denied';
    url.searchParams.set('reason', 'Back-office ERP settings, reports, and pricing controls are restricted for Salesperson accounts.');
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/super-admin/:path*',
    '/manager-admin/:path*',
    '/dashboard/:path*',
    '/pos/:path*',
    '/sales/:path*',
    '/products/:path*',
    '/categories/:path*',
    '/inventory/:path*',
    '/customers/:path*',
    '/expenses/:path*',
    '/reports/:path*',
    '/employees/:path*',
    '/suppliers/:path*',
    '/settings/:path*',
    '/invoice-setup/:path*',
    '/subscription/:path*',
    '/my-shift/:path*',
    '/my-commission/:path*',
  ],
};
