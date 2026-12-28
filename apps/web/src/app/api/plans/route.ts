import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    const accessToken = request.headers.get('authorization')?.replace('Bearer ', '');
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/plans`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ message: 'Failed to fetch plans' }, { status: 500 });
  }
}
