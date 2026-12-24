import { after } from 'next/server';

/**
 * Work the visitor should not wait for. Plain fire-and-forget can be cut off
 * once the response is sent; `after` keeps the function alive until it is done.
 */
export function runAfter(name: string, work: () => Promise<unknown>): void {
  const safely = async () => {
    try {
      await work();
    } catch (err) {
      console.error(`[${name}] failed:`, err);
    }
  };
  try {
    after(safely);
  } catch {
    // Not inside a request, for example in a script or a test.
    void safely();
  }
}
