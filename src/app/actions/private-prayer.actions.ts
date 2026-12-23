'use server';

import { revalidatePath } from 'next/cache';
import { readPrivateKey } from '@/lib/private-link';
import { deletePrivatePrayer } from '@/services/prayer.service';

export type DeletePrivateResult = { success: true } | { success: false; error: string };

export async function deletePrivatePrayerAction(key: string): Promise<DeletePrivateResult> {
  const id = readPrivateKey(key);
  if (!id) return { success: false, error: 'This link does not work. Nothing was deleted.' };
  try {
    if (!(await deletePrivatePrayer(id))) return { success: false, error: 'This prayer was already deleted.' };
  } catch (err) {
    console.error('[deletePrivatePrayerAction]', err);
    return { success: false, error: 'We could not delete this prayer. Nothing was removed. Please try again.' };
  }
  revalidatePath('/');
  return { success: true };
}
