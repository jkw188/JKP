CREATE TABLE "TimetableItem" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "location" TEXT,
    "note" TEXT,
    CONSTRAINT "TimetableItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TimetableItem_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TimetableItem_time_range_check"
        CHECK (0 <= "startMinute" AND "startMinute" < "endMinute" AND "endMinute" <= 1440)
);

CREATE INDEX "TimetableItem_week_idx" ON "TimetableItem"("accountId", "date", "startMinute", "id");

CREATE TABLE "TimetableRequest" (
    "accountId" UUID NOT NULL,
    "clientRequestId" VARCHAR(128) NOT NULL,
    "payloadHash" CHAR(64) NOT NULL,
    "itemId" UUID,
    CONSTRAINT "TimetableRequest_pkey" PRIMARY KEY ("accountId", "clientRequestId"),
    CONSTRAINT "TimetableRequest_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TimetableRequest_itemId_fkey"
        FOREIGN KEY ("itemId") REFERENCES "TimetableItem"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TimetableRequest_itemId_key" ON "TimetableRequest"("itemId");
