import { describe, it, expect } from 'vitest';
import { quietUntil } from './quiet-hours';

const night = { quietHoursStart: 22, quietHoursEnd: 7, quietHoursTimezone: 'America/New_York' };
describe('an email written at night waits for the morning instead of being lost', () => {
  it('goes at the end of quiet hours', () => {
    expect(quietUntil(night, new Date('2026-01-10T04:30:00Z'))?.toISOString()).toBe('2026-01-10T12:00:00.000Z'); // 11:30 pm
    expect(quietUntil(night, new Date('2026-01-10T11:15:00Z'))?.toISOString()).toBe('2026-01-10T12:00:00.000Z'); // 6:15 am
  });
  it('goes now at any other time, or without quiet hours', () => {
    expect(quietUntil(night, new Date('2026-01-10T12:00:00Z'))).toBeNull();
    expect(quietUntil({ quietHoursStart: null, quietHoursEnd: null, quietHoursTimezone: null })).toBeNull();
    expect(quietUntil({ ...night, quietHoursTimezone: 'Nowhere/Land' })).toBeNull();
  });
});
