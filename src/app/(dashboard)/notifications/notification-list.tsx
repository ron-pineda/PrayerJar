'use client';

import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';

export type ListedNotification = { id: string; label: string; href: string | null; read: boolean; createdAt: Date };

export function NotificationList({ items }: { items: ListedNotification[] }) {
  return (
    <ul className="divide-y">
      {items.map(({ id, label, href, read, createdAt }) => {
        const inner = (
          <>
            <span className={`block text-lg ${read ? '' : 'font-semibold'}`}>
              {label}
              {!read && <span className="sr-only"> (new)</span>}
            </span>
            <span className="block text-sm text-muted-foreground" suppressHydrationWarning>
              {formatDistanceToNow(createdAt, { addSuffix: true })}
            </span>
          </>
        );
        return (
          <li key={id}>
            {href ? (
              <Link
                href={href}
                className="block py-4 underline-offset-4 hover:underline"
                onClick={() => { fetch(`/api/v1/notifications/${id}/read`, { method: 'POST', keepalive: true }).catch(() => {}); }}
              >
                {inner}
              </Link>
            ) : (
              <div className="py-4">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
