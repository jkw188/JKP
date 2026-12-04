CREATE TYPE "TaskPriorityGroup" AS ENUM (
    'IMPORTANT_URGENT', 'IMPORTANT_NOT_URGENT', 'URGENT_NOT_IMPORTANT', 'NOT_IMPORTANT_NOT_URGENT'
);

CREATE TABLE "TaskAssignment" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "priorityGroup" "TaskPriorityGroup" NOT NULL,
    "dueDate" DATE,
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TaskAssignment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TaskAssignment_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "TaskAssignment_board_idx"
    ON "TaskAssignment"("accountId", "priorityGroup", "completedAt", "createdAt", "id");
CREATE INDEX "TaskAssignment_summary_idx"
    ON "TaskAssignment"("accountId", "completedAt", "dueDate");
