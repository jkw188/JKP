CREATE TYPE "FinanceCategoryGroup" AS ENUM ('INCOME', 'EXPENSE', 'FUND');
CREATE TYPE "FinanceTransactionType" AS ENUM ('INCOME', 'EXPENSE', 'FUND_DEPOSIT', 'FUND_WITHDRAWAL');

CREATE TABLE "FinanceCategory" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "group" "FinanceCategoryGroup" NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "FinanceCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FinanceCategory_accountId_fkey" FOREIGN KEY ("accountId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "FinanceCategory_accountId_code_key" ON "FinanceCategory"("accountId", "code");
CREATE UNIQUE INDEX "FinanceCategory_accountId_id_group_key" ON "FinanceCategory"("accountId", "id", "group");

CREATE TABLE "FinanceTracking" (
    "accountId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    CONSTRAINT "FinanceTracking_pkey" PRIMARY KEY ("accountId"),
    CONSTRAINT "FinanceTracking_accountId_fkey" FOREIGN KEY ("accountId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "FinanceTransaction" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "transactionDate" DATE NOT NULL,
    "type" "FinanceTransactionType" NOT NULL,
    "categoryId" UUID NOT NULL,
    "categoryGroup" "FinanceCategoryGroup" NOT NULL,
    "amountVnd" BIGINT NOT NULL,
    "description" VARCHAR(240),
    "note" VARCHAR(2000),
    "clientRequestId" VARCHAR(128) NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "FinanceTransaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FinanceTransaction_accountId_fkey" FOREIGN KEY ("accountId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FinanceTransaction_category_fkey" FOREIGN KEY ("accountId", "categoryId", "categoryGroup")
        REFERENCES "FinanceCategory"("accountId", "id", "group") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "FinanceTransaction_amount_check" CHECK ("amountVnd" > 0),
    CONSTRAINT "FinanceTransaction_category_type_check" CHECK (
        ("type" = 'INCOME' AND "categoryGroup" = 'INCOME')
        OR ("type" = 'EXPENSE' AND "categoryGroup" = 'EXPENSE')
        OR ("type" IN ('FUND_DEPOSIT', 'FUND_WITHDRAWAL') AND "categoryGroup" = 'FUND')
    )
);

CREATE UNIQUE INDEX "FinanceTransaction_accountId_clientRequestId_key" ON "FinanceTransaction"("accountId", "clientRequestId");
CREATE INDEX "FinanceTransaction_accountId_deletedAt_transactionDate_id_idx"
    ON "FinanceTransaction"("accountId", "deletedAt", "transactionDate" DESC, "id" DESC);
CREATE INDEX "FinanceTransaction_accountId_categoryId_categoryGroup_idx"
    ON "FinanceTransaction"("accountId", "categoryId", "categoryGroup");
