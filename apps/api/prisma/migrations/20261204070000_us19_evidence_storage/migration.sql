CREATE TYPE "EvidenceKind" AS ENUM ('FILE', 'LINK');

CREATE TABLE "Evidence" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "deliverableId" UUID NOT NULL,
    "kind" "EvidenceKind" NOT NULL,
    "title" VARCHAR(255),
    "url" TEXT,
    "fileName" VARCHAR(255),
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "clientRequestId" VARCHAR(128) NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "Evidence_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Evidence_kind_fields_check" CHECK (
        ("kind" = 'LINK' AND "url" IS NOT NULL AND "fileName" IS NULL AND "mimeType" IS NULL AND "sizeBytes" IS NULL)
        OR
        ("kind" = 'FILE' AND "url" IS NULL AND "fileName" IS NOT NULL AND "mimeType" IS NOT NULL
            AND "mimeType" IN ('application/pdf', 'image/png', 'image/jpeg')
            AND "sizeBytes" IS NOT NULL AND "sizeBytes" BETWEEN 1 AND 10485760)
    )
);

CREATE TABLE "EvidenceFile" (
    "storageKey" UUID NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "EvidenceFile_pkey" PRIMARY KEY ("storageKey"),
    CONSTRAINT "EvidenceFile_content_size_check" CHECK (octet_length("content") BETWEEN 1 AND 10485760)
);

CREATE UNIQUE INDEX "Evidence_accountId_deliverableId_clientRequestId_key"
    ON "Evidence"("accountId", "deliverableId", "clientRequestId");

CREATE INDEX "Evidence_deliverableId_removedAt_createdAt_id_idx"
    ON "Evidence"("deliverableId", "removedAt", "createdAt", "id");

ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_deliverableId_fkey"
    FOREIGN KEY ("deliverableId") REFERENCES "Deliverable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EvidenceFile" ADD CONSTRAINT "EvidenceFile_storageKey_fkey"
    FOREIGN KEY ("storageKey") REFERENCES "Evidence"("id") ON DELETE CASCADE ON UPDATE CASCADE;
