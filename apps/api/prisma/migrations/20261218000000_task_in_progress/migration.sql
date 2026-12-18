ALTER TABLE "Task" ADD COLUMN "isInProgress" BOOLEAN NOT NULL DEFAULT false;

-- Older clients can still complete tasks through existing routes or writes.
-- Clear the marker in the database so those paths cannot leave conflicting states.
CREATE FUNCTION clear_completed_task_in_progress() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."isCompleted" THEN
    NEW."isInProgress" := false;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER clear_completed_task_in_progress BEFORE INSERT OR UPDATE OF "isCompleted", "isInProgress" ON "Task"
FOR EACH ROW EXECUTE FUNCTION clear_completed_task_in_progress();
