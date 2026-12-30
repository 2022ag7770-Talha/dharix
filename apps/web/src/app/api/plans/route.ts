import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
  const accessToken = request.headers.get('authorization')?.replace('Bearer ', '');
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    let response = await fetch(`${apiBase}/plans`, {
      cache: 'no-store',
      headers,
    });

    if (!response.ok) {
      response = await fetch(`${apiBase}/subscriptions/public-plans`, {
        cache: 'no-store',
      });
    }

    const data = await response.json().catch(() => ({ message: 'Failed to fetch plans' }));

    if (!response.ok) {
      return NextResponse.json(data, {
        status: response.status,
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      });
    }

    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch {
    return NextResponse.json(
      { message: 'Failed to fetch plans' },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  }
}
