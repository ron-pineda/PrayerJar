-- "Share how you are now": short, public updates from the person who asked.
CREATE TABLE IF NOT EXISTS "prayer_updates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "prayer_id" uuid NOT NULL REFERENCES "prayers"("id") ON DELETE CASCADE,
  "content" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "prayer_updates_prayer_idx" ON "prayer_updates" ("prayer_id", "created_at");
