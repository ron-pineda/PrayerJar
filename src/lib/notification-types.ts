/** The notifications people see. Any other type in the table is from a feature that has been removed. */
export const NOTIFICATIONS = {
  someone_prayed: { label: 'Someone prayed for you', href: (id: string) => `/my-prayers#${id}` },
  message_received: { label: 'Someone wrote a prayer for you', href: (id: string) => `/my-prayers#${id}` },
  prayer_answered: { label: 'A prayer you prayed for was answered', href: (id: string) => `/p/${id}` },
} as const;

export type ShownType = keyof typeof NOTIFICATIONS;
export const SHOWN_TYPES = Object.keys(NOTIFICATIONS) as ShownType[];

export function describeNotification(type: string, prayerId: string | null): { label: string; href: string | null } {
  const known = NOTIFICATIONS[type as ShownType];
  return known ? { label: known.label, href: prayerId && known.href(prayerId) } : { label: 'Something happened', href: null };
}
