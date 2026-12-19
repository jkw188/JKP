CREATE TABLE "LearningSession" (
    "id" UUID NOT NULL,
    "lessonId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "LearningSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LearningSession_lessonId_date_key" ON "LearningSession"("lessonId", "date");

ALTER TABLE "LearningSession" ADD CONSTRAINT "LearningSession_lessonId_fkey"
    FOREIGN KEY ("lessonId") REFERENCES "LearningLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
