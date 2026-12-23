import Link from 'next/link';
import { PRAYER_CATEGORIES } from '@/lib/utils';

const TOPIC = 'inline-flex min-h-11 items-center rounded-full border px-4 text-base hover:bg-accent';

export function CategoryPicker({ urgentOnly = false }: { urgentOnly?: boolean }) {
  const urgent = urgentOnly ? '?urgent=1' : '';
  return (
    <div className="space-y-3 pt-3">
      <div className="flex flex-wrap gap-2">
        <Link href={`/pray/any${urgent}`} className={TOPIC}>Any topic</Link>
        {PRAYER_CATEGORIES.map((cat) => (
          <Link key={cat.value} href={`/pray/${cat.value}${urgent}`} className={TOPIC}>{cat.label}</Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-6">
        <Link href={urgentOnly ? '/pray' : '/pray?urgent=1'} className="py-2 underline underline-offset-4">
          {urgentOnly ? 'Show all prayers' : 'Show urgent prayers only'}
        </Link>
        <Link href="/browse" className="py-2 underline underline-offset-4">See them as a list</Link>
      </div>
    </div>
  );
}
