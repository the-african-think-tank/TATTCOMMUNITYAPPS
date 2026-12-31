ALTER TABLE "users"
    ADD COLUMN IF NOT EXISTS "phone" VARCHAR(32),
    ADD COLUMN IF NOT EXISTS "emailConsent" BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS "smsConsent" BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS "consentTimestamp" TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS "consentTextVersion" VARCHAR(64),
    ADD COLUMN IF NOT EXISTS "paidStartedAt" TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS "sourceUtmSource" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "sourceUtmMedium" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "sourceUtmCampaign" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "sourceUtmContent" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "sourceRef" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "sourceFirstTouch" VARCHAR(1024);

UPDATE "users"
SET "phone" = "phoneNumber"
WHERE "phone" IS NULL
  AND "phoneNumber" IS NOT NULL
  AND "phoneNumber" LIKE '+%';

CREATE TABLE IF NOT EXISTS "outbound_jobs" (
    "id" UUID PRIMARY KEY,
    "userId" UUID NOT NULL,
    "eventType" VARCHAR(255) NOT NULL,
    "destination" VARCHAR(32) NOT NULL,
    "idempotencyKey" VARCHAR(255) NOT NULL UNIQUE,
    "payload" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "status" VARCHAR(32) NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP WITH TIME ZONE,
    "lastError" TEXT,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "outbound_jobs_user_status_idx"
    ON "outbound_jobs" ("userId", "status", "sequence");

CREATE INDEX IF NOT EXISTS "outbound_jobs_next_attempt_idx"
    ON "outbound_jobs" ("status", "nextAttemptAt");
