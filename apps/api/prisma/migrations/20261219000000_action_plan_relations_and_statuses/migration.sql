-- 1. Many-to-many relationship between ActionField and ActionGoal
CREATE TABLE "ActionFieldGoal" (
    "accountId" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    CONSTRAINT "ActionFieldGoal_pkey" PRIMARY KEY ("accountId", "fieldId", "goalId")
);

CREATE INDEX "ActionFieldGoal_accountId_goalId_idx" ON "ActionFieldGoal"("accountId", "goalId");
CREATE UNIQUE INDEX "ActionGoal_accountId_id_key" ON "ActionGoal"("accountId", "id");

INSERT INTO "ActionFieldGoal" ("accountId", "fieldId", "goalId")
SELECT "accountId", "fieldId", "id"
FROM "ActionGoal";

ALTER TABLE "Action" DROP CONSTRAINT "Action_accountId_fieldId_goalId_fkey";
ALTER TABLE "ActionGoal" DROP CONSTRAINT "ActionGoal_accountId_fieldId_fkey";
DROP INDEX "ActionGoal_accountId_fieldId_id_key";
ALTER TABLE "ActionGoal" DROP COLUMN "fieldId";

ALTER TABLE "ActionGoal" ADD CONSTRAINT "ActionGoal_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActionFieldGoal" ADD CONSTRAINT "ActionFieldGoal_accountId_fieldId_fkey"
    FOREIGN KEY ("accountId", "fieldId") REFERENCES "ActionField"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActionFieldGoal" ADD CONSTRAINT "ActionFieldGoal_accountId_goalId_fkey"
    FOREIGN KEY ("accountId", "goalId") REFERENCES "ActionGoal"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Action" ADD CONSTRAINT "Action_accountId_fieldId_goalId_fkey"
    FOREIGN KEY ("accountId", "fieldId", "goalId") REFERENCES "ActionFieldGoal"("accountId", "fieldId", "goalId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- 2. Many-to-many relationship between Action and BLOCK
CREATE TABLE "ActionBlock" (
    "accountId" UUID NOT NULL,
    "actionId" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ActionBlock_pkey" PRIMARY KEY ("accountId", "actionId", "blockId")
);

CREATE INDEX "ActionBlock_accountId_blockId_idx" ON "ActionBlock"("accountId", "blockId");

ALTER TABLE "ActionBlock" ADD CONSTRAINT "ActionBlock_accountId_actionId_fkey"
    FOREIGN KEY ("accountId", "actionId") REFERENCES "Action"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActionBlock" ADD CONSTRAINT "ActionBlock_accountId_blockId_fkey"
    FOREIGN KEY ("accountId", "blockId") REFERENCES "BLOCK"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "ActionBlock" ("accountId", "actionId", "blockId", "position")
SELECT a."accountId", a."id", b."id", 0
FROM "Action" a
JOIN "BLOCK" b
  ON b."accountId" = a."accountId"
 AND (UPPER(TRIM(a."blockLabel")) = UPPER(b."code") OR UPPER(TRIM(a."blockLabel")) = UPPER(b."name"))
WHERE a."blockLabel" IS NOT NULL AND TRIM(a."blockLabel") <> ''
ON CONFLICT DO NOTHING;

-- 3. Customizable TrackingStatus per account
CREATE TABLE "TrackingStatus" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "color" VARCHAR(32) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "TrackingStatus_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrackingStatus_accountId_id_key" ON "TrackingStatus"("accountId", "id");
CREATE UNIQUE INDEX "TrackingStatus_accountId_code_key" ON "TrackingStatus"("accountId", "code");
CREATE INDEX "TrackingStatus_accountId_position_id_idx" ON "TrackingStatus"("accountId", "position", "id");

ALTER TABLE "TrackingStatus" ADD CONSTRAINT "TrackingStatus_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "TrackingStatus" ("id", "accountId", "code", "label", "color", "position")
SELECT gen_random_uuid(), u."id", s.code, s.label, s.color, s.position
FROM "User" u
CROSS JOIN (
    VALUES
        ('FINISHED', 'Hoàn thành', 'emerald', 0),
        ('PARTIAL', 'Một phần', 'amber', 1),
        ('NEW', 'Mới', 'sky', 2),
        ('REST', 'Nghỉ', 'slate', 3)
) AS s(code, label, color, position);

ALTER TABLE "ActionPeriodStatus"
    ALTER COLUMN "status" TYPE VARCHAR(40) USING "status"::TEXT;

DROP TYPE "ActionStatus";

CREATE INDEX "ActionPeriodStatus_accountId_status_idx" ON "ActionPeriodStatus"("accountId", "status");

ALTER TABLE "ActionPeriodStatus" ADD CONSTRAINT "ActionPeriodStatus_accountId_status_fkey"
    FOREIGN KEY ("accountId", "status") REFERENCES "TrackingStatus"("accountId", "code") ON DELETE CASCADE ON UPDATE CASCADE;
