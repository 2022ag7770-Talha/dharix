import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

const ACCESS_COOKIE_MAX_AGE = 60 * 15; // 15 minutes
const REFRESH_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function derivePanelRole(user: {
  isSuperAdmin?: boolean;
  isDharixManager?: boolean;
  storeRole?: string;
} | null | undefined): string {
  if (user?.isSuperAdmin) return 'SUPER_ADMIN';
  if (user?.isDharixManager) return 'DHARIX_MANAGER';
  if (user?.storeRole === 'COMPANY_OWNER') return 'COMPANY_OWNER';
  if (user?.storeRole === 'STORE_MANAGER') return 'STORE_MANAGER';
  return 'SALESPERSON';
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const forwardHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': request.headers.get('user-agent') || 'DharixWeb',
    };
    const cfIp = request.headers.get('cf-connecting-ip');
    const xff = request.headers.get('x-forwarded-for');
    const xRealIp = request.headers.get('x-real-ip');
    if (cfIp) forwardHeaders['CF-Connecting-IP'] = cfIp;
    if (xff) forwardHeaders['X-Forwarded-For'] = xff;
    if (xRealIp) forwardHeaders['X-Real-IP'] = xRealIp;
    if (!cfIp && !xff && !xRealIp) forwardHeaders['X-Forwarded-For'] = '127.0.0.1';

    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/login`, {
      method: 'POST',
      headers: forwardHeaders,
      body: JSON.stringify(body),
    });

    const data = await response.json().catch(() => ({ message: 'Invalid credentials' }));

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    // If 2FA is required, return challenge WITHOUT setting session cookies yet
    if (data?.requiresTwoFactor) {
      return NextResponse.json(data, { status: 200 });
    }

    const res = NextResponse.json(data, { status: 200 });
    const secure = process.env.NODE_ENV === 'production';

    if (data?.accessToken) {
      res.cookies.set('dharix_access_token', String(data.accessToken), {
        httpOnly: true,
        sameSite: 'lax',
        secure,
        path: '/',
        maxAge: ACCESS_COOKIE_MAX_AGE,
      });
    }

    if (data?.refreshToken) {
      res.cookies.set('dharix_refresh_token', String(data.refreshToken), {
        httpOnly: true,
        sameSite: 'lax',
        secure,
        path: '/',
        maxAge: REFRESH_COOKIE_MAX_AGE,
      });
    }

    res.cookies.set('dharix_role', derivePanelRole(data?.user), {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    return res;
  } catch {
    return NextResponse.json({ message: 'Login failed' }, { status: 500 });
  }
}
