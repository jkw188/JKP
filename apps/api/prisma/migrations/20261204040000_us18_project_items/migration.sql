-- CreateEnum
CREATE TYPE "ProjectTaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "DeliverableStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'DELIVERED');

-- CreateTable
CREATE TABLE "ProjectTask" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "milestoneId" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "dueDate" DATE,
    "status" "ProjectTaskStatus" NOT NULL DEFAULT 'TODO',

    CONSTRAINT "ProjectTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deliverable" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "milestoneId" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "dueDate" DATE,
    "status" "DeliverableStatus" NOT NULL DEFAULT 'PLANNED',

    CONSTRAINT "Deliverable_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectTask_projectId_dueDate_id_idx" ON "ProjectTask"("projectId", "dueDate", "id");

-- CreateIndex
CREATE INDEX "ProjectTask_projectId_milestoneId_dueDate_id_idx" ON "ProjectTask"("projectId", "milestoneId", "dueDate", "id");

-- CreateIndex
CREATE INDEX "Deliverable_projectId_dueDate_id_idx" ON "Deliverable"("projectId", "dueDate", "id");

-- CreateIndex
CREATE INDEX "Deliverable_projectId_milestoneId_dueDate_id_idx" ON "Deliverable"("projectId", "milestoneId", "dueDate", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Milestone_projectId_id_key" ON "Milestone"("projectId", "id");

-- AddForeignKey
ALTER TABLE "ProjectTask" ADD CONSTRAINT "ProjectTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectTask" ADD CONSTRAINT "ProjectTask_projectId_milestoneId_fkey" FOREIGN KEY ("projectId", "milestoneId") REFERENCES "Milestone"("projectId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_projectId_milestoneId_fkey" FOREIGN KEY ("projectId", "milestoneId") REFERENCES "Milestone"("projectId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;
