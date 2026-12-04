CREATE TYPE "LessonStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

CREATE TABLE "LearningRoadmap" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "LearningRoadmap_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LearningRoadmap_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "LearningSubject" (
    "id" UUID NOT NULL,
    "roadmapId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL,

    CONSTRAINT "LearningSubject_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LearningSubject_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "LearningRoadmap"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LearningSubject_position_positive" CHECK ("position" > 0)
);

CREATE TABLE "LearningLesson" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL,
    "status" "LessonStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "progressNote" TEXT,

    CONSTRAINT "LearningLesson_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LearningLesson_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "LearningSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LearningLesson_position_positive" CHECK ("position" > 0)
);

CREATE INDEX "LearningRoadmap_accountId_title_id_idx" ON "LearningRoadmap"("accountId", "title", "id");
CREATE INDEX "LearningSubject_roadmapId_position_id_idx" ON "LearningSubject"("roadmapId", "position", "id");
CREATE INDEX "LearningLesson_subjectId_position_id_idx" ON "LearningLesson"("subjectId", "position", "id");
