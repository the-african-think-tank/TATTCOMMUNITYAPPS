DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'enum_events_type'
    ) THEN
        ALTER TYPE "enum_events_type" ADD VALUE IF NOT EXISTS 'PARTNER_EVENT';
    END IF;
END $$;

ALTER TABLE "events"
    ADD COLUMN IF NOT EXISTS "endDateTime" TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS "externalEventUrl" VARCHAR(2048);
