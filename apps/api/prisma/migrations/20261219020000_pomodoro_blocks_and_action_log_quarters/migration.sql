-- 1. Many-to-many relationship between PomodoroSession and BLOCK
CREATE UNIQUE INDEX "PomodoroSession_accountId_id_key" ON "PomodoroSession"("accountId", "id");

CREATE TABLE "PomodoroSessionBlock" (
    "accountId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PomodoroSessionBlock_pkey" PRIMARY KEY ("accountId", "sessionId", "blockId")
);

CREATE INDEX "PomodoroSessionBlock_accountId_blockId_idx" ON "PomodoroSessionBlock"("accountId", "blockId");

ALTER TABLE "PomodoroSessionBlock" ADD CONSTRAINT "PomodoroSessionBlock_accountId_sessionId_fkey"
    FOREIGN KEY ("accountId", "sessionId") REFERENCES "PomodoroSession"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PomodoroSessionBlock" ADD CONSTRAINT "PomodoroSessionBlock_accountId_blockId_fkey"
    FOREIGN KEY ("accountId", "blockId") REFERENCES "BLOCK"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill legacy PomodoroSession.category into PomodoroSessionBlock where a matching Block code exists
INSERT INTO "PomodoroSessionBlock" ("accountId", "sessionId", "blockId", "position")
SELECT p."accountId", p."id", b."id", 0
FROM "PomodoroSession" p
JOIN "BLOCK" b
  ON b."accountId" = p."accountId"
 AND UPPER(TRIM(b."code")) = UPPER(p."category"::TEXT)
WHERE p."category" IS NOT NULL
ON CONFLICT DO NOTHING;

-- 2. Many-to-many link between ActionLogRegistration and QuarterProject (12 quarters of 3-year plan)
CREATE TABLE "ActionLogQuarterLink" (
    "accountId" UUID NOT NULL,
    "actionId" UUID NOT NULL,
    "quarterProjectId" UUID NOT NULL,
    CONSTRAINT "ActionLogQuarterLink_pkey" PRIMARY KEY ("accountId", "actionId", "quarterProjectId")
);

CREATE INDEX "ActionLogQuarterLink_accountId_quarterProjectId_idx" ON "ActionLogQuarterLink"("accountId", "quarterProjectId");

ALTER TABLE "ActionLogQuarterLink" ADD CONSTRAINT "ActionLogQuarterLink_accountId_actionId_fkey"
    FOREIGN KEY ("accountId", "actionId") REFERENCES "ActionLogRegistration"("accountId", "actionId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ActionLogQuarterLink" ADD CONSTRAINT "ActionLogQuarterLink_accountId_quarterProjectId_fkey"
    FOREIGN KEY ("accountId", "quarterProjectId") REFERENCES "QuarterProject"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill existing ActionLogRegistration links across all quarters of the same 3-year plan (or single quarter if standalone)
INSERT INTO "ActionLogQuarterLink" ("accountId", "actionId", "quarterProjectId")
SELECT r."accountId", r."actionId", sibling."id"
FROM "ActionLogRegistration" r
JOIN "QuarterProject" qp
  ON qp."accountId" = r."accountId" AND qp."id" = r."quarterProjectId"
JOIN "QuarterProject" sibling
  ON sibling."accountId" = r."accountId"
 AND (
    (qp."planPeriodId" IS NOT NULL AND sibling."planPeriodId" = qp."planPeriodId")
    OR (qp."planPeriodId" IS NULL AND sibling."id" = qp."id")
 )
WHERE r."quarterProjectId" IS NOT NULL
ON CONFLICT DO NOTHING;
