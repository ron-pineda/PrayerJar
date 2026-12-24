import { NextRequest, NextResponse } from 'next/server';
import { readStopKey } from '@/lib/unsubscribe';
import { stopEmails } from '@/services/email-choice.service';

/** Some mail apps open the address instead of posting to it. That page asks first. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  return NextResponse.redirect(new URL(`/unsubscribe/${(await params).key}`, req.url));
}

/** The "Unsubscribe" button in Gmail and other mail apps posts here (RFC 8058). */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const userId = readStopKey(decodeURIComponent((await params).key));
  if (!userId) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await stopEmails(userId);
  return NextResponse.json({ success: true });
}
