'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** The only way back for someone without an account, so it says exactly what it does. */
export function PrivateLinkBox({ path, onSaved }: { path: string; onSaved?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [showLink, setShowLink] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(true);
      onSaved?.();
    } catch {
      setShowLink(true);
    }
  }

  return (
    <div className="space-y-3">
      <p className="leading-relaxed">
        Save your private link. It is the only way back to see how many people prayed and what they wrote.
      </p>
      <Button type="button" size="lg" onClick={copy} className="h-12 px-6 text-base">
        {copied ? 'Copied. Now save it somewhere safe' : 'Copy my private link'}
      </Button>
      {showLink && (
        <input
          readOnly
          aria-label="Your private link"
          value={`${window.location.origin}${path}`}
          onFocus={(e) => e.target.select()}
          onCopy={onSaved}
          className="w-full rounded-lg border bg-card px-3 py-3 text-base"
        />
      )}
      <p className="text-sm leading-relaxed text-muted-foreground">
        Keep it to yourself. Anyone who has it can read your messages or delete your prayer.
      </p>
    </div>
  );
}
