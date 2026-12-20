-- Add archivedAt to FinanceCategory for user-managed expense categories
ALTER TABLE "FinanceCategory" ADD COLUMN "archivedAt" TIMESTAMP(3);

-- Add optional sourceUrl to Project
ALTER TABLE "Project" ADD COLUMN "sourceUrl" TEXT;

-- Link QuarterProduct optionally to a Project
ALTER TABLE "QuarterProduct" ADD COLUMN "linkedProjectId" UUID;

CREATE UNIQUE INDEX "QuarterProduct_quarterProjectId_linkedProjectId_key"
ON "QuarterProduct"("quarterProjectId", "linkedProjectId");

CREATE INDEX "QuarterProduct_linkedProjectId_idx"
ON "QuarterProduct"("linkedProjectId");

ALTER TABLE "QuarterProduct"
ADD CONSTRAINT "QuarterProduct_linkedProjectId_fkey"
FOREIGN KEY ("linkedProjectId") REFERENCES "Project"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
