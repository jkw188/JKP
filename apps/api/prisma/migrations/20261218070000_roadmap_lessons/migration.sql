ALTER TABLE "LearningLesson"
    ADD COLUMN "roadmapId" UUID;

UPDATE "LearningLesson" lesson
SET "roadmapId" = subject."roadmapId"
FROM "LearningSubject" subject
WHERE lesson."subjectId" = subject."id";

ALTER TABLE "LearningLesson"
    ALTER COLUMN "roadmapId" SET NOT NULL,
    ALTER COLUMN "subjectId" DROP NOT NULL;

ALTER TABLE "LearningLesson" DROP CONSTRAINT IF EXISTS "LearningLesson_subjectId_fkey";
ALTER TABLE "LearningLesson" ADD CONSTRAINT "LearningLesson_subjectId_fkey"
    FOREIGN KEY ("subjectId") REFERENCES "LearningSubject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "LearningLesson" ADD CONSTRAINT "LearningLesson_roadmapId_fkey"
    FOREIGN KEY ("roadmapId") REFERENCES "LearningRoadmap"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "LearningLesson_roadmapId_subjectId_position_id_idx"
    ON "LearningLesson"("roadmapId", "subjectId", "position", "id");
