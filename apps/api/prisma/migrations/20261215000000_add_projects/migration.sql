BEGIN;
CREATE TABLE "Project" (
  "id" TEXT PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  UNIQUE ("userId", "name")
);
ALTER TABLE "Idea" ADD COLUMN "projectId" TEXT REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Idea_userId_projectId_idx" ON "Idea" ("userId", "projectId");
ALTER TABLE "Goal" ADD COLUMN "projectId" TEXT REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Goal_userId_projectId_idx" ON "Goal" ("userId", "projectId");
ALTER TABLE "Task" ADD COLUMN "projectId" TEXT REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Task_userId_projectId_idx" ON "Task" ("userId", "projectId");
-- Keep writes from older idea clients compatible during rollout.
CREATE FUNCTION sync_idea_project() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW."projectId" IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND NEW."projectId" IS DISTINCT FROM OLD."projectId") THEN
    SELECT name INTO NEW.project FROM "Project"
      WHERE id = NEW."projectId" AND "userId" = NEW."userId";
  ELSE
    NEW.project := NULLIF(btrim(NEW.project), '');
    IF NEW.project IS NULL THEN
      NEW."projectId" := NULL;
    ELSE
      INSERT INTO "Project" ("id", "userId", name, "updatedAt")
        VALUES (gen_random_uuid()::text, NEW."userId", NEW.project, CURRENT_TIMESTAMP)
        ON CONFLICT ("userId", name) DO UPDATE SET name = EXCLUDED.name
        RETURNING id INTO NEW."projectId";
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sync_idea_project BEFORE INSERT OR UPDATE OF project, "projectId" ON "Idea"
FOR EACH ROW EXECUTE FUNCTION sync_idea_project();
UPDATE "Idea" SET project = project WHERE project IS NOT NULL;
COMMIT;
