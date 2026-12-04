CREATE TYPE "NotificationEventType" AS ENUM ('TASK_OVERDUE');

CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "eventType" "NotificationEventType" NOT NULL,
    "taskId" UUID NOT NULL,
    "taskTitle" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Notification_accountId_fkey"
        FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Notification_event_key" ON "Notification"("accountId", "eventType", "taskId", "dueDate");
CREATE INDEX "Notification_inbox_idx" ON "Notification"("accountId", "createdAt", "id");
CREATE INDEX "Notification_unread_idx" ON "Notification"("accountId", "readAt", "createdAt", "id");
