import type { Metadata } from 'next';
import Link from 'next/link';
import { StopEmails } from '@/components/stop-emails';
import { readStopKey } from '@/lib/unsubscribe';

// The address works without signing in, so it must not reach search engines or other sites.
export const metadata: Metadata = {
  title: 'Stop emails | Prayer Jar',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/** Asks before stopping: mail scanners open every link they find. */
export default async function StopEmailsPage({ params }: { params: Promise<{ key: string }> }) {
  const key = decodeURIComponent((await params).key);
  return (
    <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
      {readStopKey(key) ? (
        <StopEmails stopKey={key} />
      ) : (
        <>
          <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight">This link doesn&apos;t work</h1>
          <p className="text-lg leading-relaxed">
            Check that the whole link was copied. You can also stop emails in{' '}
            <Link href="/settings" className="underline underline-offset-4">Settings</Link> after you sign in.
          </p>
        </>
      )}
    </main>
  );
}
