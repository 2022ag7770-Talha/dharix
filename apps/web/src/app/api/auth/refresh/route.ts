import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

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

    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/refresh`, {
      method: 'POST',
      headers: forwardHeaders,
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ message: 'Refresh failed' }, { status: 500 });
  }
}
