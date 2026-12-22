-- Run with psql against a disposable PostgreSQL database; transaction rolls back.
-- Synthetic data models 1,000 tasks with 100 sessions each.
BEGIN;
CREATE TEMP TABLE session_benchmark (
  id bigint PRIMARY KEY, task_id integer NOT NULL, status text NOT NULL,
  pinned boolean NOT NULL, linked_at timestamptz NOT NULL
);
INSERT INTO session_benchmark
SELECT n, (n % 1000), CASE WHEN (n / 1000) % 5 = 0 THEN 'ARCHIVED' ELSE 'UNKNOWN' END,
       (n / 1000) % 20 = 0, now() - n * interval '1 minute'
FROM generate_series(1, 100000) n;
CREATE INDEX ON session_benchmark (task_id, pinned, linked_at, id);
CREATE INDEX ON session_benchmark (task_id, status, linked_at, id);
ANALYZE session_benchmark;
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM session_benchmark WHERE task_id = 500
ORDER BY pinned DESC, linked_at DESC, id DESC LIMIT 21;
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM session_benchmark WHERE task_id = 500 AND status = 'ARCHIVED'
ORDER BY pinned DESC, linked_at DESC, id DESC LIMIT 21;
ROLLBACK;
