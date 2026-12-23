'use client';

import { useEffect } from 'react';

/**
 * While `message` is set, ask before leaving the page: a prayer is still being
 * sent, or a private link has not been saved. Never asks about calls, links to
 * help that open elsewhere, or the private link itself.
 */
export function useLeaveGuard(message: string | null) {
  useEffect(() => {
    if (!message) return;

    let calling = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function onClick(e: MouseEvent) {
      const link = e.target instanceof Element ? e.target.closest('a') : null;
      if (link && !/^https?:$/.test(link.protocol)) {
        // Browsers treat starting a call or text as leaving the page. Someone
        // calling a crisis line must never meet a warning first.
        calling = true;
        clearTimeout(timer);
        timer = setTimeout(() => { calling = false; }, 3000);
        return;
      }
      if (!link || link.target === '_blank' || link.origin !== window.location.origin) return;
      if (link.pathname.startsWith('/yours/') || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (window.confirm(message!)) return;
      e.preventDefault();
      e.stopPropagation();
    }
    function onUnload(e: BeforeUnloadEvent) {
      if (!calling) e.preventDefault();
    }

    // Capture, so this runs before the link's own handler.
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [message]);
}

export const STILL_SENDING = 'Your prayer is still being sent. Leave anyway?';
export const LINK_NOT_SAVED =
  "You haven't copied your private link. Without it you can't come back to this prayer. Leave anyway?";
