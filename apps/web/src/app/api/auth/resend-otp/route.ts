import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/resend-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': request.headers.get('x-forwarded-for') || '127.0.0.1',
        'User-Agent': request.headers.get('user-agent') || 'DharixWeb',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json().catch(() => ({ message: 'Could not resend OTP' }));
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json({ message: 'Could not resend OTP' }, { status: 500 });
  }
}
