BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "Lead"
    ADD COLUMN "qualification" JSONB,
    ADD COLUMN "privateIntake" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "handoffAt" TIMESTAMP(3);
COMMIT;
