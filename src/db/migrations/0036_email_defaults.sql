-- New accounts hear when someone prays for them, and choose the morning email
-- themselves. Existing accounts keep whatever they have.
ALTER TABLE "users" ALTER COLUMN "email_preference" SET DEFAULT 'realtime';
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "notifyOnDigest" SET DEFAULT false;
