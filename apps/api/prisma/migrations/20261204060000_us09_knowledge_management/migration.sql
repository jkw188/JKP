CREATE TYPE "KnowledgeStatus" AS ENUM ('BACKLOG', 'PLANNED', 'IN_PROGRESS', 'FINISHED', 'ON_HOLD');
CREATE TYPE "KnowledgePriority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

CREATE TABLE "TechnologyMapping" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "technology" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "technologyKey" TEXT NOT NULL,
    "prefixKey" TEXT NOT NULL,
    "lastSequence" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TechnologyMapping_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TechnologyMapping_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TechnologyMapping_lastSequence_nonnegative" CHECK ("lastSequence" >= 0)
);

CREATE UNIQUE INDEX "TechnologyMapping_accountId_id_key" ON "TechnologyMapping"("accountId", "id");
CREATE UNIQUE INDEX "TechnologyMapping_accountId_fieldKey_technologyKey_key" ON "TechnologyMapping"("accountId", "fieldKey", "technologyKey");
CREATE UNIQUE INDEX "TechnologyMapping_accountId_prefixKey_key" ON "TechnologyMapping"("accountId", "prefixKey");

CREATE TABLE "KnowledgeItem" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "mappingId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "topic" TEXT,
    "subtopic" TEXT NOT NULL,
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'BACKLOG',
    "priority" "KnowledgePriority",
    "activeDays" INTEGER,
    "relatedProject" TEXT,
    "targetDate" DATE,
    "description" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "KnowledgeItem_accountId_mappingId_fkey" FOREIGN KEY ("accountId", "mappingId") REFERENCES "TechnologyMapping"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "KnowledgeItem_activeDays_nonnegative" CHECK ("activeDays" >= 0)
);

CREATE UNIQUE INDEX "KnowledgeItem_accountId_code_key" ON "KnowledgeItem"("accountId", "code");
CREATE INDEX "KnowledgeItem_accountId_createdAt_id_idx" ON "KnowledgeItem"("accountId", "createdAt", "id");
CREATE INDEX "KnowledgeItem_accountId_mappingId_idx" ON "KnowledgeItem"("accountId", "mappingId");

CREATE TABLE "KnowledgeReference" (
    "knowledgeItemId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "label" TEXT,
    "url" TEXT NOT NULL,

    CONSTRAINT "KnowledgeReference_pkey" PRIMARY KEY ("knowledgeItemId", "position"),
    CONSTRAINT "KnowledgeReference_knowledgeItemId_fkey" FOREIGN KEY ("knowledgeItemId") REFERENCES "KnowledgeItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
