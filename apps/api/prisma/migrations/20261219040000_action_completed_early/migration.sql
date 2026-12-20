-- Add early completion metadata to Action for "COMPLETED EARLY" and lossless undo
ALTER TABLE "Action" ADD COLUMN "completedEarlyDate" DATE;
ALTER TABLE "Action" ADD COLUMN "completedEarlySnapshot" JSONB;
