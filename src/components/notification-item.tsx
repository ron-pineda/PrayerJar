'use client';

import Link from 'next/link';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';

export function NotificationItem({ id, label, href, read }: { id: string; label: string; href: string | null; read: boolean }) {
  const className = `py-2.5 text-base ${read ? 'text-muted-foreground' : 'font-medium'}`;
  if (!href) return <DropdownMenuItem className={className}>{label}</DropdownMenuItem>;

  const markRead = () => {
    fetch(`/api/v1/notifications/${id}/read`, { method: 'POST', keepalive: true }).catch(() => {});
  };
  return (
    <DropdownMenuItem className={className} render={<Link href={href} onClick={markRead} />}>
      {label}
    </DropdownMenuItem>
  );
}
