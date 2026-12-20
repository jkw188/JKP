ALTER TABLE "FinanceFund" ADD COLUMN "archivedAt" TIMESTAMP(3);

-- Keep legacy funds with settings or actual financial activity.
INSERT INTO "FinanceFund" ("accountId", "categoryId")
SELECT category."accountId", category."id"
FROM "FinanceCategory" AS category
WHERE category."group" = 'FUND'
  AND (
    EXISTS (
      SELECT 1 FROM "FinanceTransaction" AS entry
      WHERE entry."accountId" = category."accountId" AND entry."categoryId" = category."id"
        AND entry."deletedAt" IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM "FinanceBudgetAllocation" AS allocation
      WHERE allocation."accountId" = category."accountId" AND allocation."categoryId" = category."id"
        AND allocation."plannedVnd" > 0
    )
  )
ON CONFLICT ("accountId", "categoryId") DO NOTHING;
