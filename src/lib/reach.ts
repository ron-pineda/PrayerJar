/**
 * A server action rejects, rather than returning a result, when the network
 * drops. Turn that into an ordinary failure so buttons never stay stuck.
 */
export async function orUnreachable<T>(call: Promise<T>): Promise<T | { success: false; error: string }> {
  try {
    return await call;
  } catch (err) {
    console.error('[server action] failed:', err);
    return { success: false, error: 'We could not reach the site. Please check your connection and try again.' };
  }
}
