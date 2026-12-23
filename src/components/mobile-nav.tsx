'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SHARE_EVENT } from '@/lib/share-event';
import { Home, HandHeart, Star, User, Plus } from 'lucide-react';

export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:hidden pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center justify-around h-14">
        <Link
          href="/"
          className={`flex flex-col items-center gap-0.5 px-3 min-h-[44px] justify-center text-xs ${
            pathname === '/' ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>Home</span>
        </Link>

        <Link
          href="/pray"
          className={`flex flex-col items-center gap-0.5 px-3 min-h-[44px] justify-center text-xs ${
            pathname.startsWith('/pray') ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <HandHeart className="h-5 w-5" />
          <span>Pray</span>
        </Link>

        <Link
          href="/#share"
          onClick={(e) => {
            if (pathname !== '/') return;
            e.preventDefault();
            window.dispatchEvent(new Event(SHARE_EVENT));
          }}
          className="flex min-h-[44px] items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Share
        </Link>

        <Link
          href="/praise-wall"
          className={`flex flex-col items-center gap-0.5 px-3 min-h-[44px] justify-center text-xs ${
            pathname === '/praise-wall' ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <Star className="h-5 w-5" />
          <span>Answered</span>
        </Link>

        <Link
          href="/my-prayers"
          className={`flex flex-col items-center gap-0.5 px-3 min-h-[44px] justify-center text-xs ${
            ['/my-prayers', '/profile', '/settings'].includes(pathname) ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <User className="h-5 w-5" />
          <span>You</span>
        </Link>
      </div>
    </nav>
  );
}
