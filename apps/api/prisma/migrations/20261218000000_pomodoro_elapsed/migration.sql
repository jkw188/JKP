BEGIN;

ALTER TABLE "PomodoroSession" ADD COLUMN "elapsedMilliseconds" INTEGER;

-- Completed sessions always ran their full planned duration.
UPDATE "PomodoroSession"
SET "elapsedMilliseconds" = "durationSeconds" * 1000
WHERE "status" = 'COMPLETED';

ALTER TABLE "PomodoroSession" ADD CONSTRAINT "PomodoroSession_elapsedMilliseconds_check"
    CHECK ("elapsedMilliseconds" IS NULL OR "elapsedMilliseconds" >= 0);

COMMIT;
