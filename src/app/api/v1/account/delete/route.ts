import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { deleteUserAccount } from '@/services/account.service';

export async function DELETE() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await deleteUserAccount(session.user.id);
  } catch (err) {
    // The batch is one transaction, so a failure here deleted nothing.
    console.error('[account/delete] account deletion failed:', err);
    return NextResponse.json(
      { error: 'We could not delete your account. Nothing was removed. Please try again.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
