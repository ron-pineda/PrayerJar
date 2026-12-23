import { NextRequest, NextResponse } from 'next/server';
import { getPublicPrayerById } from '@/services/prayer.service';
import { toPublicPrayer } from '@/lib/public-prayer';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const prayer = await getPublicPrayerById(id);
  if (!prayer) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // Whitelisted shape: the full row carries authorId and coordinates, even
  // for anonymous prayers (pj-s28-17).
  return NextResponse.json({ prayer: toPublicPrayer(prayer) });
}
