BEGIN;

CREATE TABLE "TODAY_BLOCKING_DAY" (
    "accountId" UUID NOT NULL,
    "date" DATE NOT NULL,
    CONSTRAINT "TODAY_BLOCKING_DAY_pkey" PRIMARY KEY ("accountId", "date"),
    CONSTRAINT "TODAY_BLOCKING_DAY_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "TODAY_BLOCK_TIME" (
    "accountId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "blockId" UUID NOT NULL,
    "note" TEXT,
    CONSTRAINT "TODAY_BLOCK_TIME_pkey" PRIMARY KEY ("accountId", "date", "startMinute"),
    CONSTRAINT "TODAY_BLOCK_TIME_accountId_date_fkey" FOREIGN KEY ("accountId", "date")
        REFERENCES "TODAY_BLOCKING_DAY"("accountId", "date") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TODAY_BLOCK_TIME_accountId_blockId_fkey" FOREIGN KEY ("accountId", "blockId")
        REFERENCES "BLOCK"("accountId", "id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "TODAY_BLOCK_TIME_range_check"
        CHECK (0 <= "startMinute" AND "startMinute" < "endMinute" AND "endMinute" <= 1440)
);

CREATE INDEX "TODAY_BLOCK_TIME_accountId_blockId_idx" ON "TODAY_BLOCK_TIME"("accountId", "blockId");

COMMIT;
