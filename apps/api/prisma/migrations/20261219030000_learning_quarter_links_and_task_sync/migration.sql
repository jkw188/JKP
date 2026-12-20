-- 1. Many-to-many relationship between QuarterProject and LearningRoadmap
CREATE UNIQUE INDEX "LearningRoadmap_accountId_id_key" ON "LearningRoadmap"("accountId", "id");

CREATE TABLE "QuarterProjectLearningRoadmap" (
    "accountId" UUID NOT NULL,
    "quarterProjectId" UUID NOT NULL,
    "roadmapId" UUID NOT NULL,
    CONSTRAINT "QuarterProjectLearningRoadmap_pkey" PRIMARY KEY ("accountId", "quarterProjectId", "roadmapId")
);

CREATE INDEX "QuarterProjectLearningRoadmap_accountId_roadmapId_idx" ON "QuarterProjectLearningRoadmap"("accountId", "roadmapId");

ALTER TABLE "QuarterProjectLearningRoadmap" ADD CONSTRAINT "QuarterProjectLearningRoadmap_accountId_quarterProjectId_fkey"
    FOREIGN KEY ("accountId", "quarterProjectId") REFERENCES "QuarterProject"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QuarterProjectLearningRoadmap" ADD CONSTRAINT "QuarterProjectLearningRoadmap_accountId_roadmapId_fkey"
    FOREIGN KEY ("accountId", "roadmapId") REFERENCES "LearningRoadmap"("accountId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Two-way sync between LearningSession and TaskAssignment
ALTER TABLE "TaskAssignment" ADD COLUMN "learningSessionId" UUID;

CREATE UNIQUE INDEX "TaskAssignment_learningSessionId_key" ON "TaskAssignment"("learningSessionId");

ALTER TABLE "TaskAssignment" ADD CONSTRAINT "TaskAssignment_learningSessionId_fkey"
    FOREIGN KEY ("learningSessionId") REFERENCES "LearningSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill existing LearningSessions into TaskAssignment with default priority IMPORTANT_NOT_URGENT
INSERT INTO "TaskAssignment" ("id", "accountId", "title", "priorityGroup", "dueDate", "completedAt", "learningSessionId")
SELECT
    gen_random_uuid(),
    r."accountId",
    CASE WHEN ls."generatedFromId" IS NOT NULL THEN 'Ôn tập: ' || l."title" ELSE l."title" END,
    'IMPORTANT_NOT_URGENT'::"TaskPriorityGroup",
    ls."date",
    CASE WHEN ls."completed" THEN COALESCE(ls."reviewedOn"::timestamptz, NOW()) ELSE NULL END,
    ls."id"
FROM "LearningSession" ls
JOIN "LearningLesson" l ON l."id" = ls."lessonId"
JOIN "LearningRoadmap" r ON r."id" = l."roadmapId"
WHERE NOT EXISTS (
    SELECT 1 FROM "TaskAssignment" ta WHERE ta."learningSessionId" = ls."id"
);
