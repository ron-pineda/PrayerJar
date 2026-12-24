import type { Metadata } from 'next';
import { auth } from '@/lib/auth';

export const metadata: Metadata = { title: 'Settings | The Prayer Jar' };
import { db } from '@/db';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  updateDisplayNameAction,
  updateEmailChoiceAction,
  updateQuietHoursAction,
} from '@/app/actions/settings.actions';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { SettingsForm } from '@/components/settings-form';
import { DeleteAccountDialog } from '@/components/delete-account-dialog';

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'Africa/Lagos',
  'Africa/Nairobi',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Australia/Sydney',
  'Pacific/Auckland',
];

const HOURS_12H = Array.from({ length: 24 }, (_, i) => {
  const period = i < 12 ? 'AM' : 'PM';
  const h = i % 12 === 0 ? 12 : i % 12;
  return { value: i, label: `${h}:00 ${period}` };
});

// What the closed menus show. Without these they show the stored value, such as "22".
const HOUR_ITEMS = HOURS_12H.map((h) => ({ value: String(h.value), label: h.label }));
const ZONE_ITEMS = TIMEZONES.map((tz) => ({ value: tz, label: tz.replace(/_/g, ' ') }));

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/sign-in');

  const [user] = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!user) redirect('/sign-in');

  const quietEnabled = user.quietHoursStart !== null && user.quietHoursEnd !== null;

  return (
    <main className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <h1 className="text-3xl font-bold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Display Name</CardTitle>
          <CardDescription>
            This name appears on your prayers, group memberships, and profile.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm action={updateDisplayNameAction} submitLabel="Save name">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                name="name"
                type="text"
                defaultValue={user.name ?? ''}
                maxLength={50}
                placeholder="Your display name"
              />
            </div>
          </SettingsForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Emails</CardTitle>
          <CardDescription>Each of these emails has a link that stops them all.</CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm action={updateEmailChoiceAction} submitLabel="Save emails">
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <Label htmlFor="emails">Emails about prayer</Label>
                  <p className="text-sm text-muted-foreground">
                    When someone first prays for you, when someone writes to you, when a prayer you prayed for is
                    answered, and once a few days after you share, to ask how you are.
                  </p>
                </div>
                <Switch id="emails" name="emails" defaultChecked={user.emailPreference !== 'off'} uncheckedValue="off" />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <Label htmlFor="morning">Morning email</Label>
                  <p className="text-sm text-muted-foreground">
                    Each morning, a verse and a reminder to pray for someone. Needs emails about prayer to be on.
                  </p>
                </div>
                <Switch id="morning" name="morning" defaultChecked={user.emailPreference !== 'off' && user.notifyOnDigest} uncheckedValue="off" />
              </div>
            </div>
          </SettingsForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Quiet hours</CardTitle>
          <CardDescription>
            Emails wait until your quiet hours end, so nothing wakes you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm action={updateQuietHoursAction} submitLabel="Save quiet hours">
            <div className="flex items-center justify-between">
              <Label htmlFor="quietHoursEnabled">Use quiet hours</Label>
              <Switch
                id="quietHoursEnabled"
                name="quietHoursEnabled"
                defaultChecked={quietEnabled}
                uncheckedValue="off"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="quietHoursStart">From</Label>
                <Select
                  name="quietHoursStart"
                  items={HOUR_ITEMS}
                  defaultValue={user.quietHoursStart !== null ? String(user.quietHoursStart) : '22'}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HOURS_12H.map((h) => (
                      <SelectItem key={h.value} value={String(h.value)}>
                        {h.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="quietHoursEnd">To</Label>
                <Select
                  name="quietHoursEnd"
                  items={HOUR_ITEMS}
                  defaultValue={user.quietHoursEnd !== null ? String(user.quietHoursEnd) : '7'}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HOURS_12H.map((h) => (
                      <SelectItem key={h.value} value={String(h.value)}>
                        {h.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="quietHoursTimezone">Timezone</Label>
                <Select
                  name="quietHoursTimezone"
                  items={ZONE_ITEMS}
                  defaultValue={user.quietHoursTimezone ?? 'America/New_York'}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIMEZONES.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        {tz.replace(/_/g, ' ')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </SettingsForm>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Delete account</CardTitle>
          <CardDescription>
            Permanently delete your account and all associated data. This cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteAccountDialog />
        </CardContent>
      </Card>
    </main>
  );
}
