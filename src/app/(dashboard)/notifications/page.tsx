import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { Button } from '@/components/ui/button';
import { auth } from '@/lib/auth';
import { describeNotification } from '@/lib/notification-types';
import { getNotificationsForUser, markAllRead } from '@/services/notification.service';
import { NotificationList } from './notification-list';

export const metadata: Metadata = { title: 'Notifications | The Prayer Jar' };

async function markAllReadAction() {
  'use server';
  const session = await auth();
  if (!session?.user?.id) redirect('/sign-in');
  await markAllRead(session.user.id);
  revalidatePath('/notifications');
}

export default async function NotificationsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/sign-in');

  const rows = await getNotificationsForUser(session.user.id, 50);
  const items = rows.map((n) => ({ id: n.id, read: n.read, createdAt: n.createdAt, ...describeNotification(n.type, n.relatedPrayerId) }));

  return (
    <main className="mx-auto max-w-xl space-y-6 px-5 py-12">
      <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">Notifications</h1>
      {items.length === 0 ? (
        <>
          <p className="text-lg leading-relaxed">
            Nothing yet. You&apos;ll see it here when someone prays for you, or when a prayer you prayed for is answered.
          </p>
          <Button size="lg" className="h-12 px-6 text-base" render={<Link href="/pray" />}>Pray for someone</Button>
        </>
      ) : (
        <>
          {items.some((n) => !n.read) && (
            <form action={markAllReadAction}>
              <button type="submit" className="py-2 text-base underline underline-offset-4">Mark all as read</button>
            </form>
          )}
          <NotificationList items={items} />
        </>
      )}
      <p className="text-base text-muted-foreground">
        Choose which emails you get in <Link href="/settings" className="underline underline-offset-4">Settings</Link>.
      </p>
    </main>
  );
}
