import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

const SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json().catch(() => ({ message: 'Registration failed' }));

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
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
    return NextResponse.json({ message: 'Registration failed' }, { status: 500 });
  }
}
