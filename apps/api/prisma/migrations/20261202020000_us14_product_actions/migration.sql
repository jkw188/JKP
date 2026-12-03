CREATE TABLE "QuarterProductAction" (
    "quarterProductId" UUID NOT NULL,
    "actionId" UUID NOT NULL,
    CONSTRAINT "QuarterProductAction_pkey" PRIMARY KEY ("quarterProductId", "actionId")
);

CREATE INDEX "QuarterProductAction_actionId_idx" ON "QuarterProductAction"("actionId");

ALTER TABLE "QuarterProductAction" ADD CONSTRAINT "QuarterProductAction_quarterProductId_fkey"
    FOREIGN KEY ("quarterProductId") REFERENCES "QuarterProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QuarterProductAction" ADD CONSTRAINT "QuarterProductAction_actionId_fkey"
    FOREIGN KEY ("actionId") REFERENCES "Action"("id") ON DELETE CASCADE ON UPDATE CASCADE;
