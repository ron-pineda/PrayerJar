import { auth } from '@/lib/auth';
import { getNotificationsForUser, getUnreadCount } from '@/services/notification.service';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import Link from 'next/link';
import { describeNotification } from '@/lib/notification-types';
import { NotificationItem } from '@/components/notification-item';

export async function NotificationBell() {
  const session = await auth();
  if (!session?.user?.id) return null;

  const [notifications, unreadCount] = await Promise.all([
    getNotificationsForUser(session.user.id, 5),
    getUnreadCount(session.user.id),
  ]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="relative" aria-label="Notifications" />}>
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground font-medium">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Notifications</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {notifications.length === 0 ? (
          <DropdownMenuItem className="text-muted-foreground">
            Nothing yet
          </DropdownMenuItem>
        ) : (
          notifications.map((n) => (
            <NotificationItem
              key={n.id}
              id={n.id}
              {...describeNotification(n.type, n.relatedPrayerId)}
              read={n.read}
            />
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/notifications" className="justify-center text-sm" />}>
          See all
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
