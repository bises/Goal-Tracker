CREATE TABLE "TaskChange" (
  "id" SERIAL PRIMARY KEY,
  "taskId" TEXT NOT NULL REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" INTEGER NOT NULL,
  "operation" TEXT NOT NULL,
  "actorKind" TEXT NOT NULL,
  "clientId" TEXT,
  "clientName" TEXT,
  "agentId" TEXT,
  "agentName" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX "TaskChange_taskId_id_idx" ON "TaskChange"("taskId", "id");
