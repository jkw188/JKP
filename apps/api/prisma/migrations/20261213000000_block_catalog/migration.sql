BEGIN;

CREATE TABLE "BLOCK" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    CONSTRAINT "BLOCK_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BLOCK_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BLOCK_accountId_id_key" ON "BLOCK"("accountId", "id");
CREATE UNIQUE INDEX "BLOCK_accountId_code_key" ON "BLOCK"("accountId", "code");
CREATE UNIQUE INDEX "BLOCK_accountId_name_key" ON "BLOCK"("accountId", "name");

INSERT INTO "BLOCK" ("id", "accountId", "code", "name")
SELECT gen_random_uuid(), "accountId",
       'LEGACY-' || row_number() OVER (PARTITION BY "accountId" ORDER BY "label"), "label"
FROM (SELECT DISTINCT "accountId", "label" FROM "BlockingSlot") AS labels;

ALTER TABLE "BlockingSlot" RENAME TO "BLOCK_TIME";
ALTER TABLE "BLOCK_TIME" RENAME CONSTRAINT "BlockingSlot_pkey" TO "BLOCK_TIME_pkey";
ALTER TABLE "BLOCK_TIME" RENAME CONSTRAINT "BlockingSlot_day_fkey" TO "BLOCK_TIME_accountId_weekday_fkey";
ALTER TABLE "BLOCK_TIME" RENAME CONSTRAINT "BlockingSlot_range_check" TO "BLOCK_TIME_range_check";
ALTER TABLE "BLOCK_TIME" ADD COLUMN "blockId" UUID;

UPDATE "BLOCK_TIME" AS t SET "blockId" = b."id"
FROM "BLOCK" AS b
WHERE b."accountId" = t."accountId" AND b."name" = t."label";

ALTER TABLE "BLOCK_TIME" ALTER COLUMN "blockId" SET NOT NULL;
ALTER TABLE "BLOCK_TIME" DROP COLUMN "label";
ALTER TABLE "BLOCK_TIME" ADD CONSTRAINT "BLOCK_TIME_accountId_blockId_fkey"
    FOREIGN KEY ("accountId", "blockId") REFERENCES "BLOCK"("accountId", "id")
    ON DELETE NO ACTION ON UPDATE CASCADE;
CREATE INDEX "BLOCK_TIME_accountId_blockId_idx" ON "BLOCK_TIME"("accountId", "blockId");

COMMIT;
