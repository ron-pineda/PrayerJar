export type QuietHours = {
  quietHoursStart: number | null;
  quietHoursEnd: number | null;
  quietHoursTimezone: string | null;
};

/** When their quiet hours end, or null if it is not quiet now. */
export function quietUntil(
  { quietHoursStart: start, quietHoursEnd: end, quietHoursTimezone: timeZone }: QuietHours,
  now = new Date(),
): Date | null {
  if (start === null || end === null || !timeZone) return null;

  let hour: number;
  let minute: number;
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
    const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    [hour, minute] = [read('hour'), read('minute')];
  } catch {
    return null;
  }

  const quiet = start <= end ? hour >= start && hour < end : hour >= start || hour < end;
  if (!quiet) return null;
  const hours = (end - hour + 24) % 24;
  const until = new Date(now.getTime() + (hours * 60 - minute) * 60_000);
  until.setUTCSeconds(0, 0);
  return until;
}
