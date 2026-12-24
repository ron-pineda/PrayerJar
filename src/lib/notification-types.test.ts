import { describe, it, expect } from 'vitest';
import { describeNotification } from './notification-types';

describe('what a notification says and opens', () => {
  it('takes the author to their own prayer, and someone who prayed to the good news', () => {
    expect(describeNotification('message_received', 'p1')).toEqual({ label: 'Someone wrote a prayer for you', href: '/my-prayers#p1' });
    expect(describeNotification('prayer_answered', 'p1').href).toBe('/p/p1');
  });
  it('goes nowhere when the prayer is gone, and never shows an internal name', () => {
    expect(describeNotification('prayer_answered', null).href).toBeNull();
    expect(describeNotification('chain_joined', 'p1')).toEqual({ label: 'Something happened', href: null });
  });
});
