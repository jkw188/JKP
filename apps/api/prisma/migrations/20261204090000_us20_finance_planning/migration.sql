ALTER TABLE "FinanceTracking" ADD COLUMN "outsideOpeningVnd" BIGINT NOT NULL DEFAULT 0;

CREATE TABLE "FinanceFund" (
    "accountId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "categoryGroup" "FinanceCategoryGroup" NOT NULL DEFAULT 'FUND',
    "openingVnd" BIGINT NOT NULL DEFAULT 0,
    "targetVnd" BIGINT,
    CONSTRAINT "FinanceFund_pkey" PRIMARY KEY ("accountId", "categoryId"),
    CONSTRAINT "FinanceFund_category_fkey" FOREIGN KEY ("accountId", "categoryId", "categoryGroup")
        REFERENCES "FinanceCategory"("accountId", "id", "group") ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT "FinanceFund_group_check" CHECK ("categoryGroup" = 'FUND'),
    CONSTRAINT "FinanceFund_target_check" CHECK ("targetVnd" >= 0)
);

CREATE UNIQUE INDEX "FinanceFund_accountId_categoryId_categoryGroup_key" ON "FinanceFund"("accountId", "categoryId", "categoryGroup");

CREATE TABLE "FinanceMonthlyBudget" (
    "accountId" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "plannedIncomeVnd" BIGINT NOT NULL,
    CONSTRAINT "FinanceMonthlyBudget_pkey" PRIMARY KEY ("accountId", "month"),
    CONSTRAINT "FinanceMonthlyBudget_accountId_fkey" FOREIGN KEY ("accountId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FinanceMonthlyBudget_month_check" CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' AND left("month", 4) <> '0000'),
    CONSTRAINT "FinanceMonthlyBudget_income_check" CHECK ("plannedIncomeVnd" >= 0)
);

CREATE TABLE "FinanceBudgetAllocation" (
    "accountId" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "categoryId" UUID NOT NULL,
    "categoryGroup" "FinanceCategoryGroup" NOT NULL,
    "plannedVnd" BIGINT NOT NULL,
    CONSTRAINT "FinanceBudgetAllocation_pkey" PRIMARY KEY ("accountId", "month", "categoryId"),
    CONSTRAINT "FinanceBudgetAllocation_budget_fkey" FOREIGN KEY ("accountId", "month")
        REFERENCES "FinanceMonthlyBudget"("accountId", "month") ON DELETE CASCADE ON UPDATE CASCADE,
    -- The account cascades to both the budget and the catalog.
    CONSTRAINT "FinanceBudgetAllocation_category_fkey" FOREIGN KEY ("accountId", "categoryId", "categoryGroup")
        REFERENCES "FinanceCategory"("accountId", "id", "group") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT "FinanceBudgetAllocation_group_check" CHECK ("categoryGroup" IN ('EXPENSE', 'FUND')),
    CONSTRAINT "FinanceBudgetAllocation_amount_check" CHECK ("plannedVnd" >= 0)
);

CREATE INDEX "FinanceBudgetAllocation_accountId_categoryId_categoryGroup_idx"
    ON "FinanceBudgetAllocation"("accountId", "categoryId", "categoryGroup");

CREATE TABLE "FinanceBalanceSnapshot" (
    "accountId" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "asOfDate" DATE NOT NULL,
    "actualOutsideVnd" BIGINT NOT NULL,
    CONSTRAINT "FinanceBalanceSnapshot_pkey" PRIMARY KEY ("accountId", "month"),
    CONSTRAINT "FinanceBalanceSnapshot_accountId_fkey" FOREIGN KEY ("accountId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FinanceBalanceSnapshot_month_check" CHECK (
        "month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' AND left("month", 4) <> '0000'
        AND to_char("asOfDate", 'YYYY-MM') = "month" AND "asOfDate" >= DATE '0001-01-01'
    )
);
