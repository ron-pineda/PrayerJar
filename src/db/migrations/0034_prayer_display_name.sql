-- What someone asked to be called, shown with their prayer. Optional.
-- Existing prayers stay NULL: nobody who posted before was told a name would show.
ALTER TABLE "prayers" ADD COLUMN IF NOT EXISTS "display_name" text;
