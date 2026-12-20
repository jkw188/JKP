-- Merge gratitudeText and reflectionText into a single content column
ALTER TABLE "DailyReflection" ADD COLUMN "content" TEXT;

UPDATE "DailyReflection"
SET "content" = NULLIF(
  CONCAT_WS(E'\n\n', NULLIF(BTRIM("gratitudeText"), ''), NULLIF(BTRIM("reflectionText"), '')),
  ''
);

ALTER TABLE "DailyReflection"
  DROP COLUMN "gratitudeText",
  DROP COLUMN "reflectionText";

-- Link personal reflection to an Action Plan action ("Nhật ký")
CREATE TABLE "ReflectionActionLink" (
  "accountId" UUID NOT NULL,
  "actionId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ReflectionActionLink_pkey" PRIMARY KEY ("accountId")
);

CREATE UNIQUE INDEX "ReflectionActionLink_actionId_key" ON "ReflectionActionLink"("actionId");
CREATE UNIQUE INDEX "ReflectionActionLink_accountId_actionId_key" ON "ReflectionActionLink"("accountId", "actionId");

ALTER TABLE "ReflectionActionLink"
  ADD CONSTRAINT "ReflectionActionLink_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ReflectionActionLink"
  ADD CONSTRAINT "ReflectionActionLink_accountId_actionId_fkey"
  FOREIGN KEY ("accountId", "actionId") REFERENCES "Action"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
