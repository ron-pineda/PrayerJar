import * as Sentry from '@sentry/nextjs';
import { scrubHooks } from './src/lib/sentry-scrub';

// No session replay here, ever: people write private things on these pages.
Sentry.init({
  ...scrubHooks,
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.1,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? 'development',
  release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
});
