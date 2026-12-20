CREATE TABLE "UserAvatar" (
    "userId" UUID NOT NULL,
    "contentType" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserAvatar_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "UserAvatar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "QuarterProduct" ADD COLUMN "learningSubjectId" UUID;
CREATE UNIQUE INDEX "QuarterProduct_learningSubjectId_key" ON "QuarterProduct"("learningSubjectId");
ALTER TABLE "QuarterProduct" ADD CONSTRAINT "QuarterProduct_learningSubjectId_fkey"
    FOREIGN KEY ("learningSubjectId") REFERENCES "LearningSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "QuarterProduct" ("id", "quarterProjectId", "field", "name", "learningSubjectId")
SELECT gen_random_uuid(), earliest."quarterProjectId", 'Học tập', 'Hoàn thành môn học ' || subject."title", subject."id"
FROM "LearningSubject" AS subject
JOIN (
    SELECT DISTINCT ON (link."roadmapId") link."roadmapId", link."quarterProjectId"
    FROM "QuarterProjectLearningRoadmap" AS link
    JOIN "QuarterProject" AS project ON project."id" = link."quarterProjectId"
    JOIN "PlanPeriod" AS period ON period."id" = project."quarterPeriodId"
    ORDER BY link."roadmapId", period."startDate", project."id"
) AS earliest ON earliest."roadmapId" = subject."roadmapId";
