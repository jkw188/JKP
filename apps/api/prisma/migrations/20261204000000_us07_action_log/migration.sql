CREATE TYPE "ActionLogCategory" AS ENUM (
    'BOOK', 'PODCAST', 'HEALTH', 'TECH_EXPLORE', 'FINANCE', 'COMMUNITY_SOFTWARE', 'BRANDING'
);

CREATE TABLE "ActionLog" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "actionId" UUID NOT NULL,
    "logDate" DATE NOT NULL,
    "category" "ActionLogCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "source" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ActionLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ActionLog_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ActionLog_accountId_actionId_fkey"
        FOREIGN KEY ("accountId", "actionId") REFERENCES "Action"("accountId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE INDEX "ActionLog_date_idx" ON "ActionLog"("accountId", "logDate", "createdAt", "id");
CREATE INDEX "ActionLog_action_date_idx" ON "ActionLog"("accountId", "actionId", "logDate", "createdAt", "id");
CREATE INDEX "ActionLog_category_date_idx" ON "ActionLog"("accountId", "category", "logDate", "createdAt", "id");

CREATE TABLE "ActionLogRequest" (
    "accountId" UUID NOT NULL,
    "clientRequestId" VARCHAR(128) NOT NULL,
    "payloadHash" CHAR(64) NOT NULL,
    "logId" UUID,
    CONSTRAINT "ActionLogRequest_pkey" PRIMARY KEY ("accountId", "clientRequestId"),
    CONSTRAINT "ActionLogRequest_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ActionLogRequest_logId_fkey"
        FOREIGN KEY ("logId") REFERENCES "ActionLog"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ActionLogRequest_logId_key" ON "ActionLogRequest"("logId");
