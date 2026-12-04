CREATE TABLE "DailyReflection" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "entryDate" DATE NOT NULL,
    "gratitudeText" TEXT,
    "reflectionText" TEXT,
    "rating" INTEGER,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyReflection_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DailyReflection_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
    CONSTRAINT "DailyReflection_revision_check" CHECK ("revision" >= 1),
    CONSTRAINT "DailyReflection_content_check" CHECK (
        "rating" IS NOT NULL OR COALESCE("gratitudeText", '') ~ '[^[:space:]]' OR COALESCE("reflectionText", '') ~ '[^[:space:]]'
    )
);

CREATE UNIQUE INDEX "DailyReflection_accountId_entryDate_key" ON "DailyReflection"("accountId", "entryDate");

ALTER TABLE "DailyReflection" ADD CONSTRAINT "DailyReflection_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
