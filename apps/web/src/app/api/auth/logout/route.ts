import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const accessToken =
      request.headers.get('authorization')?.replace('Bearer ', '') ||
      request.cookies.get('dharix_access_token')?.value;

    if (accessToken && body?.refreshToken) {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ refreshToken: body.refreshToken }),
      }).catch(() => {});
    }
  } catch {
    // Always clear cookies even if backend revoke fails
  }

  const res = NextResponse.json({ message: 'Logged out' }, { status: 200 });
  res.cookies.set('dharix_access_token', '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  res.cookies.set('dharix_role', '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}
