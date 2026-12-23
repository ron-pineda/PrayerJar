'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MAX_NAME } from '@/lib/display-name';

interface PrayerEditDialogProps {
  prayer: {
    content: string;
    isUrgent: boolean;
    displayName: string;
  };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: { content: string; urgent: boolean; displayName: string }) => Promise<void>;
}

export function PrayerEditDialog({
  prayer,
  open,
  onOpenChange,
  onSave,
}: PrayerEditDialogProps) {
  const [content, setContent] = useState(prayer.content);
  const [urgent, setUrgent] = useState(prayer.isUrgent);
  const [displayName, setDisplayName] = useState(prayer.displayName);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      // Reset to original values on close
      setContent(prayer.content);
      setUrgent(prayer.isUrgent);
      setDisplayName(prayer.displayName);
      setError('');
    }
    onOpenChange(nextOpen);
  }

  async function handleSave() {
    setPending(true);
    setError('');
    try {
      await onSave({ content, urgent, displayName });
      setPending(false);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save. Please try again.');
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit prayer request</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={4}
            maxLength={1000}
            placeholder="Your prayer request..."
          />
          <div className="space-y-2">
            <Label htmlFor="edit-name">What should we call you? <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input
              id="edit-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={MAX_NAME}
              placeholder="Leave empty to stay anonymous"
            />
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={urgent}
                onChange={(e) => setUrgent(e.target.checked)}
              />
              Urgent
            </label>
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
