import * as Sentry from '@sentry/nextjs';
import { scrubHooks } from './src/lib/sentry-scrub';

Sentry.init({
  ...scrubHooks,
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 0.1,
  environment: process.env.VERCEL_ENV ?? 'development',
  release: process.env.VERCEL_GIT_COMMIT_SHA,
});
