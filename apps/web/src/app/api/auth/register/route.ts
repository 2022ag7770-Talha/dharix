import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

const SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
    const forwardedHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const xff = request.headers.get('x-forwarded-for');
    const xRealIp = request.headers.get('x-real-ip');
    const ua = request.headers.get('user-agent');
    if (xff) forwardedHeaders['x-forwarded-for'] = xff;
    if (xRealIp) forwardedHeaders['x-real-ip'] = xRealIp;
    if (ua) forwardedHeaders['user-agent'] = ua;

    const response = await fetch(`${apiBase}/auth/register`, {
      method: 'POST',
      headers: forwardedHeaders,
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const data = await response.json().catch(() => ({ message: 'Registration failed. Please try again.' }));

    if (!response.ok) {
      const normalizedMessage = Array.isArray(data?.message)
        ? data.message.join(', ')
        : typeof data?.message === 'string'
          ? data.message
          : 'Registration failed. Please review your details and try again.';
      return NextResponse.json({ ...data, message: normalizedMessage }, { status: response.status });
    }

    const res = NextResponse.json(data, { status: 201 });
    const secure = process.env.NODE_ENV === 'production';

    if (data?.accessToken) {
      res.cookies.set('dharix_access_token', String(data.accessToken), {
        httpOnly: true,
        sameSite: 'lax',
        secure,
        path: '/',
        maxAge: SESSION_COOKIE_MAX_AGE,
      });
    }
    res.cookies.set('dharix_role', 'COMPANY_OWNER', {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: SESSION_COOKIE_MAX_AGE,
    });
    return res;
  } catch {
    return NextResponse.json(
      { message: 'Could not reach the Dharix registration server. Please try again in a moment.' },
      { status: 500 },
    );
  }
}
