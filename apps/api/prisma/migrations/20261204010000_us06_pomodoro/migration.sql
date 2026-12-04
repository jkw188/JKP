CREATE TYPE "PomodoroType" AS ENUM ('FOCUS', 'SHORT_BREAK', 'LONG_BREAK');
CREATE TYPE "PomodoroStatus" AS ENUM ('RUNNING', 'PAUSED', 'COMPLETED', 'STOPPED');
CREATE TYPE "PomodoroCategory" AS ENUM ('SAP', 'MERNN', 'MOBILE', 'ENG', 'KOR', 'HSK', 'ADMIN');

CREATE TABLE "UserPreferences" (
    "accountId" UUID NOT NULL,
    "timeZone" TEXT,
    "focusMinutes" INTEGER,
    "shortBreakMinutes" INTEGER,
    "longBreakMinutes" INTEGER,
    CONSTRAINT "UserPreferences_pkey" PRIMARY KEY ("accountId"),
    CONSTRAINT "UserPreferences_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserPreferences_durations_check" CHECK (
        "focusMinutes" BETWEEN 1 AND 120
        AND "shortBreakMinutes" BETWEEN 1 AND 60
        AND "longBreakMinutes" BETWEEN 1 AND 60
    )
);

CREATE TABLE "PomodoroTimer" (
    "accountId" UUID NOT NULL,
    "nextType" "PomodoroType" NOT NULL DEFAULT 'FOCUS',
    "focusInCycle" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PomodoroTimer_pkey" PRIMARY KEY ("accountId"),
    CONSTRAINT "PomodoroTimer_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PomodoroTimer_cycle_check" CHECK ("focusInCycle" BETWEEN 0 AND 3)
);

CREATE TABLE "PomodoroSession" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "type" "PomodoroType" NOT NULL,
    "status" "PomodoroStatus" NOT NULL,
    "category" "PomodoroCategory",
    "durationSeconds" INTEGER NOT NULL,
    "deadlineAt" TIMESTAMPTZ(3),
    "remainingMilliseconds" INTEGER,
    "endedAt" TIMESTAMPTZ(3),
    CONSTRAINT "PomodoroSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PomodoroSession_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PomodoroSession_duration_check" CHECK ("durationSeconds" BETWEEN 60 AND 7200),
    CONSTRAINT "PomodoroSession_category_check" CHECK ("type" = 'FOCUS' OR "category" IS NULL),
    CONSTRAINT "PomodoroSession_status_check" CHECK (
        ("status" = 'RUNNING' AND "deadlineAt" IS NOT NULL AND "remainingMilliseconds" IS NULL AND "endedAt" IS NULL)
        OR ("status" = 'PAUSED' AND "deadlineAt" IS NULL AND "remainingMilliseconds" IS NOT NULL
            AND "remainingMilliseconds" > 0 AND "endedAt" IS NULL)
        OR ("status" IN ('COMPLETED', 'STOPPED') AND "deadlineAt" IS NULL
            AND "remainingMilliseconds" IS NULL AND "endedAt" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "PomodoroSession_active_account_key" ON "PomodoroSession"("accountId")
    WHERE "status" IN ('RUNNING', 'PAUSED');
CREATE INDEX "PomodoroSession_history_idx" ON "PomodoroSession"("accountId", "endedAt", "id");
