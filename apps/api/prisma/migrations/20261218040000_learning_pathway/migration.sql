ALTER TABLE "LearningRoadmap"
    ADD COLUMN "scheduleStartDate" DATE,
    ADD COLUMN "scheduleDays" INTEGER NOT NULL DEFAULT 50,
    ADD COLUMN "scheduleDailyLimit" INTEGER NOT NULL DEFAULT 2;

ALTER TABLE "LearningSession"
    ADD COLUMN "generatedFromId" UUID,
    ADD COLUMN "reviewedOn" DATE,
    ADD COLUMN "reviewQuality" INTEGER,
    ADD COLUMN "reviewEase" INTEGER,
    ADD COLUMN "reviewStreak" INTEGER,
    ADD COLUMN "reviewInterval" INTEGER,
    ADD COLUMN "replacedReviewDate" DATE;

CREATE UNIQUE INDEX "LearningSession_generatedFromId_key" ON "LearningSession"("generatedFromId");
CREATE INDEX "LearningSession_lessonId_reviewedOn_idx" ON "LearningSession"("lessonId", "reviewedOn");

ALTER TABLE "LearningSession" ADD CONSTRAINT "LearningSession_generatedFromId_fkey"
    FOREIGN KEY ("generatedFromId") REFERENCES "LearningSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "LearningSession" ADD CONSTRAINT "LearningSession_reviewQuality_check"
    CHECK ("reviewQuality" BETWEEN 0 AND 5);
