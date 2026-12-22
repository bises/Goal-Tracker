CREATE TABLE "TaskSession" (
  "id" TEXT NOT NULL, "taskId" TEXT NOT NULL, "sessionId" TEXT NOT NULL,
  "platform" TEXT NOT NULL, "title" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'UNKNOWN',
  "checkedAt" TIMESTAMP(3), "pinned" BOOLEAN NOT NULL DEFAULT false,
  "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaskSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TaskSession_status_check" CHECK ("status" IN ('UNKNOWN','ACTIVE','ARCHIVED','DELETED')),
  CONSTRAINT "TaskSession_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TaskSession_taskId_platform_sessionId_key" ON "TaskSession"("taskId", "platform", "sessionId");
CREATE INDEX "TaskSession_taskId_pinned_linkedAt_id_idx" ON "TaskSession"("taskId", "pinned", "linkedAt", "id");
CREATE INDEX "TaskSession_taskId_status_linkedAt_id_idx" ON "TaskSession"("taskId", "status", "linkedAt", "id");
