CREATE TYPE "ActionItemKind" AS ENUM ('ACTION', 'FIELD_REVIEW');
CREATE TYPE "ActionStatus" AS ENUM ('NEW', 'PARTIAL', 'FINISHED', 'REST');

CREATE TABLE "ActionField" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "ActionField_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ActionGoal" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "ActionGoal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Action" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "goalId" UUID,
    "kind" "ActionItemKind" NOT NULL DEFAULT 'ACTION',
    "name" TEXT NOT NULL,
    "note" TEXT,
    "blockLabel" TEXT,
    CONSTRAINT "Action_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ActionTarget" (
    "actionId" UUID NOT NULL,
    "periodType" "PeriodType" NOT NULL,
    "targetText" TEXT NOT NULL,
    CONSTRAINT "ActionTarget_pkey" PRIMARY KEY ("actionId", "periodType")
);

CREATE TABLE "ActionPeriodStatus" (
    "accountId" UUID NOT NULL,
    "actionId" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "status" "ActionStatus" NOT NULL,
    CONSTRAINT "ActionPeriodStatus_pkey" PRIMARY KEY ("actionId", "periodId")
);

CREATE UNIQUE INDEX "ActionField_accountId_id_key" ON "ActionField"("accountId", "id");
CREATE UNIQUE INDEX "ActionGoal_accountId_fieldId_id_key" ON "ActionGoal"("accountId", "fieldId", "id");
CREATE UNIQUE INDEX "Action_accountId_id_key" ON "Action"("accountId", "id");
CREATE UNIQUE INDEX "Action_field_review_key" ON "Action"("fieldId") WHERE "kind" = 'FIELD_REVIEW';
CREATE INDEX "Action_accountId_fieldId_goalId_idx" ON "Action"("accountId", "fieldId", "goalId");
CREATE INDEX "ActionPeriodStatus_accountId_periodId_idx" ON "ActionPeriodStatus"("accountId", "periodId");

ALTER TABLE "ActionField" ADD CONSTRAINT "ActionField_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActionGoal" ADD CONSTRAINT "ActionGoal_accountId_fieldId_fkey"
    FOREIGN KEY ("accountId", "fieldId") REFERENCES "ActionField"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Action" ADD CONSTRAINT "Action_accountId_fieldId_fkey"
    FOREIGN KEY ("accountId", "fieldId") REFERENCES "ActionField"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Action" ADD CONSTRAINT "Action_accountId_fieldId_goalId_fkey"
    FOREIGN KEY ("accountId", "fieldId", "goalId") REFERENCES "ActionGoal"("accountId", "fieldId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "ActionTarget" ADD CONSTRAINT "ActionTarget_actionId_fkey"
    FOREIGN KEY ("actionId") REFERENCES "Action"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActionPeriodStatus" ADD CONSTRAINT "ActionPeriodStatus_accountId_actionId_fkey"
    FOREIGN KEY ("accountId", "actionId") REFERENCES "Action"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActionPeriodStatus" ADD CONSTRAINT "ActionPeriodStatus_accountId_periodId_fkey"
    FOREIGN KEY ("accountId", "periodId") REFERENCES "PlanPeriod"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
