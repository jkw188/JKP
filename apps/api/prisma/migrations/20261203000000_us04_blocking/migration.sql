CREATE TABLE "BlockingDay" (
    "accountId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    CONSTRAINT "BlockingDay_pkey" PRIMARY KEY ("accountId", "weekday"),
    CONSTRAINT "BlockingDay_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BlockingDay_weekday_check" CHECK ("weekday" BETWEEN 1 AND 7),
    CONSTRAINT "BlockingDay_revision_check" CHECK ("revision" >= 1)
);

CREATE TABLE "BlockingSlot" (
    "accountId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "note" TEXT,
    CONSTRAINT "BlockingSlot_pkey" PRIMARY KEY ("accountId", "weekday", "startMinute"),
    CONSTRAINT "BlockingSlot_day_fkey"
        FOREIGN KEY ("accountId", "weekday") REFERENCES "BlockingDay"("accountId", "weekday")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BlockingSlot_range_check"
        CHECK (0 <= "startMinute" AND "startMinute" < "endMinute" AND "endMinute" <= 1440),
    CONSTRAINT "BlockingSlot_label_check" CHECK (length(btrim("label")) > 0)
);
