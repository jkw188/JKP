CREATE TYPE "PeriodType" AS ENUM ('DAY', 'WEEK', 'MONTH', 'QUARTER', 'YEAR', 'TRIENNIALLY');

CREATE TABLE "PlanPeriod" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "periodType" "PeriodType" NOT NULL,
    "label" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    CONSTRAINT "PlanPeriod_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlanPeriod_date_range_check" CHECK (
        "startDate" >= DATE '0001-01-01' AND "endDate" <= DATE '9999-12-31' AND "startDate" <= "endDate"
    )
);

CREATE TABLE "QuarterProject" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "codeNormalized" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "quarterPeriodId" UUID NOT NULL,
    CONSTRAINT "QuarterProject_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuarterProduct" (
    "id" UUID NOT NULL,
    "quarterProjectId" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "progress" TEXT,
    CONSTRAINT "QuarterProduct_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlanPeriod_accountId_id_key" ON "PlanPeriod"("accountId", "id");
CREATE UNIQUE INDEX "PlanPeriod_accountId_periodType_startDate_key" ON "PlanPeriod"("accountId", "periodType", "startDate");
CREATE UNIQUE INDEX "QuarterProject_accountId_codeNormalized_key" ON "QuarterProject"("accountId", "codeNormalized");
CREATE INDEX "QuarterProject_accountId_quarterPeriodId_idx" ON "QuarterProject"("accountId", "quarterPeriodId");
CREATE INDEX "QuarterProduct_quarterProjectId_idx" ON "QuarterProduct"("quarterProjectId");

ALTER TABLE "PlanPeriod" ADD CONSTRAINT "PlanPeriod_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QuarterProject" ADD CONSTRAINT "QuarterProject_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QuarterProject" ADD CONSTRAINT "QuarterProject_accountId_quarterPeriodId_fkey"
    FOREIGN KEY ("accountId", "quarterPeriodId") REFERENCES "PlanPeriod"("accountId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "QuarterProduct" ADD CONSTRAINT "QuarterProduct_quarterProjectId_fkey"
    FOREIGN KEY ("quarterProjectId") REFERENCES "QuarterProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
