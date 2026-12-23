'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { PrayerForm } from '@/components/prayer-form';
import { PrayerKept } from '@/components/prayer-kept';
import { LINK_NOT_SAVED, STILL_SENDING, useLeaveGuard } from '@/components/use-leave-guard';

export function PrayerDialog() {
  const [open, setOpen] = useState(false);
  // While a prayer is being checked the dialog stays open. Closing it would
  // unmount the form, and the person would never see crisis help or learn that
  // their prayer was not posted.
  const [sending, setSending] = useState(false);
  // Stays until they close it: a signed-out person needs their private link.
  const [kept, setKept] = useState<{ privatePath: string | null } | null>(null);
  const [saved, setSaved] = useState(false);
  const unsaved = !!kept?.privatePath && !saved;
  useLeaveGuard(sending ? STILL_SENDING : unsaved ? LINK_NOT_SAVED : null);
  const router = useRouter();

  function onOpenChange(next: boolean) {
    if (!next && (sending || (unsaved && !window.confirm(LINK_NOT_SAVED)))) return;
    setOpen(next);
    if (!next && kept) {
      setKept(null);
      router.refresh();
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button size="lg" className="h-12 px-6 text-base" />}>Share a prayer</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className={kept ? 'sr-only' : 'pr-8 text-2xl'}>
            {kept ? 'Prayer shared' : 'What can we pray about with you?'}
          </DialogTitle>
        </DialogHeader>
        {kept ? (
          <PrayerKept as="h2" privatePath={kept.privatePath} onSaved={() => setSaved(true)} />
        ) : (
          <PrayerForm onSuccess={(_id, privatePath) => { setSaved(false); setKept({ privatePath }); }} onPendingChange={setSending} />
        )}
      </DialogContent>
    </Dialog>
  );
}
