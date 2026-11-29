-- CreateEnum
CREATE TYPE "IdeaStatus" AS ENUM ('INBOX', 'LATER', 'DROPPED', 'COMMITTED');

-- CreateEnum
CREATE TYPE "IdeaSource" AS ENUM ('WEB', 'AGENT');

-- CreateTable
CREATE TABLE "Idea" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "originalText" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "project" TEXT,
    "nextStep" TEXT,
    "status" "IdeaStatus" NOT NULL DEFAULT 'INBOX',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "proposedGoalId" TEXT,
    "committedTaskId" TEXT,
    "source" "IdeaSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Idea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdeaUpdate" (
    "id" TEXT NOT NULL,
    "ideaId" TEXT NOT NULL,
    "requestId" TEXT,
    "body" TEXT NOT NULL,
    "source" "IdeaSource" NOT NULL,
    "sourceName" TEXT,
    "sourceUrl" TEXT,
    "nextStep" TEXT,
    "changesNextStep" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdeaUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Idea_committedTaskId_key" ON "Idea"("committedTaskId");

-- CreateIndex
CREATE INDEX "Idea_userId_updatedAt_id_idx" ON "Idea"("userId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "Idea_proposedGoalId_idx" ON "Idea"("proposedGoalId");

-- CreateIndex
CREATE UNIQUE INDEX "Idea_userId_requestId_key" ON "Idea"("userId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "IdeaUpdate_ideaId_requestId_key" ON "IdeaUpdate"("ideaId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "IdeaUpdate_ideaId_revision_key" ON "IdeaUpdate"("ideaId", "revision");

-- AddForeignKey
ALTER TABLE "Idea" ADD CONSTRAINT "Idea_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Idea" ADD CONSTRAINT "Idea_proposedGoalId_fkey" FOREIGN KEY ("proposedGoalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Idea" ADD CONSTRAINT "Idea_committedTaskId_fkey" FOREIGN KEY ("committedTaskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdeaUpdate" ADD CONSTRAINT "IdeaUpdate_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
