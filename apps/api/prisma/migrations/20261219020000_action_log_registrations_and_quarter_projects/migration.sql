BEGIN;

ALTER TABLE "QuarterProject"
    ALTER COLUMN "code" DROP NOT NULL,
    ALTER COLUMN "codeNormalized" DROP NOT NULL,
    ALTER COLUMN "name" DROP NOT NULL,
    ALTER COLUMN "objective" DROP NOT NULL,
    ADD COLUMN "fieldId" UUID,
    ADD COLUMN "planPeriodId" UUID;

CREATE UNIQUE INDEX "QuarterProject_accountId_id_key" ON "QuarterProject"("accountId", "id");
CREATE UNIQUE INDEX "QuarterProject_planPeriodId_quarterPeriodId_key"
    ON "QuarterProject"("planPeriodId", "quarterPeriodId");

ALTER TABLE "QuarterProject" ADD CONSTRAINT "QuarterProject_fieldId_fkey"
    FOREIGN KEY ("fieldId") REFERENCES "ActionField"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuarterProject" ADD CONSTRAINT "QuarterProject_accountId_planPeriodId_fkey"
    FOREIGN KEY ("accountId", "planPeriodId") REFERENCES "PlanPeriod"("accountId", "id")
    ON DELETE NO ACTION ON UPDATE NO ACTION;

INSERT INTO "PlanPeriod" ("id", "accountId", "periodType", "label", "startDate", "endDate")
SELECT gen_random_uuid(), plan."accountId", 'QUARTER', 'Quý ' || quarter.number,
       (plan."startDate" + (quarter.number - 1) * INTERVAL '3 months')::date,
       (plan."startDate" + quarter.number * INTERVAL '3 months' - INTERVAL '1 day')::date
FROM "PlanPeriod" plan
CROSS JOIN generate_series(1, 12) AS quarter(number)
WHERE plan."periodType" = 'TRIENNIALLY'
  AND plan."endDate" = (plan."startDate" + INTERVAL '3 years' - INTERVAL '1 day')::date
ON CONFLICT ("accountId", "periodType", "startDate") DO NOTHING;

WITH slots AS (
    SELECT DISTINCT ON (quarter."id") quarter."id" AS "quarterId", plan."id" AS "planId",
           project."id" AS "projectId"
    FROM "PlanPeriod" quarter
    JOIN "PlanPeriod" plan ON plan."accountId" = quarter."accountId"
        AND plan."periodType" = 'TRIENNIALLY'
        AND quarter."startDate" >= plan."startDate" AND quarter."endDate" <= plan."endDate"
        AND (plan."endDate" <> (plan."startDate" + INTERVAL '3 years' - INTERVAL '1 day')::date
             OR EXISTS (SELECT 1 FROM generate_series(0, 11) AS slot(number)
                        WHERE (plan."startDate" + slot.number * INTERVAL '3 months')::date = quarter."startDate"))
    JOIN "QuarterProject" project ON project."quarterPeriodId" = quarter."id"
    WHERE quarter."periodType" = 'QUARTER'
    ORDER BY quarter."id", plan."startDate" DESC, project."codeNormalized", project."id"
)
UPDATE "QuarterProject" project SET "planPeriodId" = slots."planId"
FROM slots WHERE project."id" = slots."projectId";

INSERT INTO "QuarterProject" ("id", "accountId", "quarterPeriodId", "planPeriodId")
SELECT gen_random_uuid(), quarter."accountId", quarter."id", plan."id"
FROM "PlanPeriod" quarter
JOIN "PlanPeriod" plan ON plan."accountId" = quarter."accountId"
    AND plan."periodType" = 'TRIENNIALLY'
    AND quarter."startDate" >= plan."startDate" AND quarter."endDate" <= plan."endDate"
    AND (plan."endDate" <> (plan."startDate" + INTERVAL '3 years' - INTERVAL '1 day')::date
         OR EXISTS (SELECT 1 FROM generate_series(0, 11) AS slot(number)
                    WHERE (plan."startDate" + slot.number * INTERVAL '3 months')::date = quarter."startDate"))
WHERE quarter."periodType" = 'QUARTER'
ON CONFLICT ("planPeriodId", "quarterPeriodId") DO NOTHING;

ALTER TABLE "ActionLog"
    ALTER COLUMN "category" DROP NOT NULL,
    ADD COLUMN "quarterProjectId" UUID;

ALTER TABLE "ActionLog" ADD CONSTRAINT "ActionLog_accountId_quarterProjectId_fkey"
    FOREIGN KEY ("accountId", "quarterProjectId") REFERENCES "QuarterProject"("accountId", "id")
    ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE "ActionLogRegistration" (
    "actionId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "quarterProjectId" UUID,
    CONSTRAINT "ActionLogRegistration_pkey" PRIMARY KEY ("actionId"),
    CONSTRAINT "ActionLogRegistration_accountId_actionId_fkey"
        FOREIGN KEY ("accountId", "actionId") REFERENCES "Action"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ActionLogRegistration_accountId_quarterProjectId_fkey"
        FOREIGN KEY ("accountId", "quarterProjectId") REFERENCES "QuarterProject"("accountId", "id")
        ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX "ActionLogRegistration_accountId_actionId_key"
    ON "ActionLogRegistration"("accountId", "actionId");

UPDATE "ActionLog" log
SET "quarterProjectId" = (
    SELECT project."id"
    FROM "QuarterProject" project
    JOIN "PlanPeriod" quarter ON quarter."id" = project."quarterPeriodId"
    WHERE project."accountId" = log."accountId"
      AND log."logDate" BETWEEN quarter."startDate" AND quarter."endDate"
    ORDER BY quarter."startDate" DESC, project."planPeriodId" NULLS LAST, project."codeNormalized", project."id"
    LIMIT 1
);

INSERT INTO "ActionLogRegistration" ("actionId", "accountId")
SELECT DISTINCT "actionId", "accountId" FROM "ActionLog";

CREATE TABLE "ActionLogCustomField" (
    "id" UUID NOT NULL,
    "actionId" UUID NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ActionLogCustomField_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ActionLogCustomField_actionId_fkey"
        FOREIGN KEY ("actionId") REFERENCES "ActionLogRegistration"("actionId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "ActionLogCustomValue" (
    "logId" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "value" TEXT NOT NULL,
    CONSTRAINT "ActionLogCustomValue_pkey" PRIMARY KEY ("logId", "fieldId"),
    CONSTRAINT "ActionLogCustomValue_logId_fkey"
        FOREIGN KEY ("logId") REFERENCES "ActionLog"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ActionLogCustomValue_fieldId_fkey"
        FOREIGN KEY ("fieldId") REFERENCES "ActionLogCustomField"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ActionLogCustomValue_fieldId_idx" ON "ActionLogCustomValue"("fieldId");

COMMIT;
