ALTER TABLE "FeaturePolicy"
    ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "updatedAt" TIMESTAMPTZ(3),
    ADD COLUMN "updatedByAccountId" UUID;

CREATE TYPE "AuditScope" AS ENUM ('OWN', 'SYSTEM');
CREATE TYPE "AuditEventType" AS ENUM ('FEATURE_POLICY_CHANGED', 'ACTION_PERIOD_STATUS_CHANGED');
CREATE TYPE "AuditObjectType" AS ENUM ('FEATURE_POLICY', 'ACTION_PERIOD_STATUS');

CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "scope" "AuditScope" NOT NULL,
    "scopeAccountId" UUID,
    "actorAccountId" UUID NOT NULL,
    "eventType" "AuditEventType" NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),
    "objectType" "AuditObjectType" NOT NULL,
    "objectId" VARCHAR(36) NOT NULL,
    "details" JSONB NOT NULL,
    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AuditEvent_event_scope_check" CHECK (
        ("scope" = 'OWN' AND "scopeAccountId" IS NOT NULL AND "scopeAccountId" = "actorAccountId"
            AND "eventType" = 'ACTION_PERIOD_STATUS_CHANGED' AND "objectType" = 'ACTION_PERIOD_STATUS')
        OR
        ("scope" = 'SYSTEM' AND "scopeAccountId" IS NULL
            AND "eventType" = 'FEATURE_POLICY_CHANGED' AND "objectType" = 'FEATURE_POLICY')
    )
);

CREATE INDEX "AuditEvent_scope_time_idx"
    ON "AuditEvent" ("scope", "scopeAccountId", "occurredAt" DESC, "id" DESC);
