import { type FormEvent, useEffect, useRef, useState } from 'react';
import {Plus, Lightbulb} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, ideaApi } from '../api';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { useGoalContext } from '../contexts/GoalContext';
import { useTaskContext } from '../contexts/TaskContext';
import type { Idea, IdeaDetail, IdeaStatus, ReviewStatus } from '../ideaTypes';
import type { Goal } from '../types';

const statuses: Record<IdeaStatus, string> = {
  INBOX: 'Inbox',
  LATER: 'Later',
  DROPPED: 'Dropped',
  COMMITTED: 'Committed',
};
const reviewStatuses: ReviewStatus[] = ['INBOX', 'LATER', 'DROPPED'];
const field =
  'block min-h-11 w-full rounded-xl border border-[var(--card-border)] bg-white px-4 py-2.5 text-base text-[var(--deep-charcoal)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--energizing-orange)]';
const panel =
  'min-w-0 space-y-4 rounded-xl border border-[var(--card-border)] bg-white p-5 text-[var(--deep-charcoal)] shadow-sm';
const link = 'font-medium text-[var(--energizing-orange)] underline underline-offset-4';

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function defaultTaskTitle(idea: Idea) {
  return (idea.nextStep || idea.title).slice(0, 160).replace(/[\uD800-\uDBFF]$/, '');
}

function useRequestId() {
  const previous = useRef<{ body: string; id: string }>();
  return {
    forBody(body: string) {
      if (previous.current?.body === body) return previous.current.id;
      const id = crypto.randomUUID();
      previous.current = { body, id };
      return id;
    },
    clear() {
      previous.current = undefined;
    },
  };
}

export function IdeasPage() {
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState<Idea | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<IdeaStatus | 'UNCOMMITTED' | ''>('UNCOMMITTED');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ ideas: Idea[]; hasMore: boolean }>();
  const [listError, setListError] = useState('');
  const request = useRequestId();

  useEffect(() => {
    let active = true;
    setResult(undefined);
    setListError('');
    ideaApi.list(query, status, page).then(
      (items) => {
        if (active) setResult(items);
      },
      (error: unknown) => {
        if (active) setListError(message(error));
      }
    );
    return () => {
      active = false;
    };
  }, [query, status, page, reload]);

  async function capture(event: FormEvent) {
    event.preventDefault();
    if (saving || !title.trim() || !draft.trim()) return;
    setSaving(true);
    setSaved(null);
    setSaveError('');
    try {
      const requestId = request.forBody(`${title}\0${draft}`);
      setSaved(await ideaApi.capture(title, draft, requestId));
      setTitle('');
      setDraft('');
      request.clear();
      setCaptureOpen(false);
      setQuery('');
      setSearch('');
      setStatus('UNCOMMITTED');
      setPage(1);
      setReload((value) => value + 1);
    } catch (error) {
      setSaveError(message(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold font-display text-[var(--deep-charcoal)]">Ideas</h1>
        <Button type="button" className="primary-btn" onClick={() => setCaptureOpen(true)}><Plus/>Log new idea</Button>
      </div>
      <div role="status">
        {saved && <>Idea saved. <Link className={link} to={`/ideas/${saved.id}`}>Open idea</Link></>}
      </div>
      <Dialog open={captureOpen} onOpenChange={(open) => { if (!saving) setCaptureOpen(open); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-h-[90dvh] overflow-y-auto bg-white text-[var(--deep-charcoal)]">
      <DialogHeader><DialogTitle className="text-[var(--deep-charcoal)]">Log new idea</DialogTitle></DialogHeader>
      <form className="space-y-4" onSubmit={capture}>
        <label className="block font-semibold" htmlFor="idea-title">
          Title
        </label>
        <input
          id="idea-title"
          type="text"
          className={field}
          maxLength={160}
          required
          value={title}
          disabled={saving}
          onChange={(event) => setTitle(event.target.value)}
        />
        <label className="block font-semibold" htmlFor="idea-capture">
          What’s your idea?
        </label>
        <textarea
          id="idea-capture"
          className={field}
          rows={3}
          maxLength={4000}
          required
          value={draft}
          disabled={saving}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            className="min-h-11 rounded-2xl px-5 font-semibold text-white"
            style={{
              background: 'var(--gradient-primary)',
              boxShadow: '0 4px 16px rgba(17, 96, 79, 0.3)',
            }}
            disabled={saving || !title.trim() || !draft.trim()}
          >
            {saving ? 'Saving…' : 'Save idea'}
          </Button>
        </div>
        {saveError && (
          <p role="alert" className="text-destructive">
            {saveError}
          </p>
        )}
      </form>
      </DialogContent>
      </Dialog>
      <section className={panel} aria-labelledby="backlog-title">
        <h2 id="backlog-title" className="text-xl font-semibold">
          Backlog
        </h2>
        <form
          className="grid gap-3 grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_auto_10rem] items-end"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search.trim());
            setPage(1);
          }}
        >
          <label className="block text-sm font-medium">
            Search ideas
            <input
              className={field}
              maxLength={200}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <Button variant="outline" className="min-h-11">
            Search
          </Button>
          <label className="block text-sm font-medium col-span-2 sm:col-span-1">
            Status
            <select
              className={field}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as IdeaStatus | 'UNCOMMITTED' | '');
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="UNCOMMITTED">Uncommitted</option>
              {Object.entries(statuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </form>
        {listError ? (
          <div>
            <p role="alert" className="text-destructive">
              {listError}
            </p>
            <Button type="button" variant="outline" onClick={() => setReload((value) => value + 1)}>
              Retry
            </Button>
          </div>
        ) : !result ? (
          <p role="status">Loading ideas…</p>
        ) : (
          <>
            {result.ideas.length === 0 && (
              <p className="text-muted-foreground">No ideas match this view.</p>
            )}
            <ul className="divide-y">
              {result.ideas.map((idea) => (
                <li key={idea.id}>
                  <Link
                    to={`/ideas/${idea.id}`}
                    className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-md px-2 py-4 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="row-span-2 bg-amber-50 text-amber-700 rounded-xl p-2 self-center"><Lightbulb size={20}/></span><span className="block break-words font-semibold">{idea.title}</span>
                    <span className="block break-words text-sm text-muted-foreground">
                      {statuses[idea.status]}
                      {idea.project && ` · ${idea.project}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {(page > 1 || result.hasMore) && (
              <div className="flex items-center gap-3">
                <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span>Page {page}</span>
                <Button
                  variant="outline"
                  disabled={!result.hasMore || page >= 1000}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}

export function IdeaDetailPage() {
  const { id } = useParams();
  const [idea, setIdea] = useState<IdeaDetail>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    ideaApi.get(id ?? '').then(
      (item) => {
        if (active) setIdea(item);
      },
      (error: unknown) => {
        if (active) setError(message(error));
      }
    );
    return () => {
      active = false;
    };
  }, [id, reload]);

  return (
    <main className="mx-auto max-w-4xl space-y-5">
      <Link className={link} to="/ideas">
        Back to ideas
      </Link>
      {error ? (
        <div>
          <p role="alert" className="text-destructive">
            {error}
          </p>
          <Button variant="outline" onClick={() => setReload((value) => value + 1)}>
            Retry
          </Button>
        </div>
      ) : idea?.id === id && idea ? (
        <IdeaWorkspace key={idea.id} initialIdea={idea} />
      ) : (
        <p role="status">Loading idea…</p>
      )}
    </main>
  );
}

function IdeaWorkspace({ initialIdea }: { initialIdea: IdeaDetail }) {
  const { refreshGoals } = useGoalContext();
  const { refreshTasks } = useTaskContext();
  const [idea, setIdea] = useState(initialIdea);
  const [reviewedIdea, setReviewedIdea] = useState<Idea>(initialIdea);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [goalsError, setGoalsError] = useState('');
  const [goalsLoading, setGoalsLoading] = useState(false);
  const [goalsReload, setGoalsReload] = useState(0);
  const [title, setTitle] = useState(idea.title);
  const [project, setProject] = useState(idea.project ?? '');
  const [nextStep, setNextStep] = useState(idea.nextStep ?? '');
  const [proposedGoal, setProposedGoal] = useState(idea.proposedGoalId ?? '');
  const [status, setStatus] = useState<ReviewStatus>(
    idea.status === 'COMMITTED' ? 'INBOX' : idea.status
  );
  const [taskTitle, setTaskTitle] = useState(defaultTaskTitle(idea));
  const [taskGoal, setTaskGoal] = useState(idea.proposedGoalId ?? '');
  const [taskDate, setTaskDate] = useState('');
  const [update, setUpdate] = useState('');
  const [source, setSource] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const feedbackRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const request = useRequestId();
  const committed = idea.status === 'COMMITTED';

  useEffect(() => {
    if (committed) return;
    let active = true;
    setGoalsLoading(true);
    setGoalsError('');
    api
      .fetchGoals(true)
      .then(
        (items) => {
          if (active) setGoals(items);
        },
        (error: unknown) => {
          if (active) setGoalsError(message(error));
        }
      )
      .finally(() => {
        if (active) setGoalsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [committed, goalsReload]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
    else if (feedback) feedbackRef.current?.focus();
  }, [error, feedback]);

  async function run(action: string, operation: () => Promise<void>) {
    if (busy) return;
    setBusy(action);
    setFeedback('');
    setError('');
    try {
      await operation();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy('');
    }
  }

  async function refreshHistory() {
    try {
      const fresh = await ideaApi.get(idea.id);
      setIdea(fresh);
      setHistoryPage(1);
      return fresh;
    } catch {
      setError('Saved. Reload the idea to refresh its history.');
    }
  }

  async function reloadIdea() {
    const fresh = await ideaApi.get(idea.id).catch(() => {
      throw new Error('Could not load the latest idea. Select Reload idea to try again.');
    });
    // Keep deliberate edits while showing new values in fields the user left untouched.
    setTitle((value) => (value === reviewedIdea.title ? fresh.title : value));
    setProject((value) => (value === (reviewedIdea.project ?? '') ? (fresh.project ?? '') : value));
    setNextStep((value) =>
      value === (reviewedIdea.nextStep ?? '') ? (fresh.nextStep ?? '') : value
    );
    setProposedGoal((value) =>
      value === (reviewedIdea.proposedGoalId ?? '') ? (fresh.proposedGoalId ?? '') : value
    );
    setStatus((value) =>
      value === reviewedIdea.status && fresh.status !== 'COMMITTED' ? fresh.status : value
    );
    setTaskTitle((value) =>
      value === defaultTaskTitle(reviewedIdea) ? defaultTaskTitle(fresh) : value
    );
    setTaskGoal((value) =>
      value === (reviewedIdea.proposedGoalId ?? '') ? (fresh.proposedGoalId ?? '') : value
    );
    setIdea(fresh);
    setReviewedIdea(fresh);
    setHistoryPage(1);
    setFeedback('Idea reloaded. Check your choices before saving.');
  }

  function goalOptions(selected: string) {
    return (
      <>
        <option value="">No goal</option>
        {selected && !goals.some((goal) => goal.id === selected) && (
          <option value={selected}>Selected goal unavailable</option>
        )}
        {goals.map((goal) => (
          <option key={goal.id} value={goal.id}>
            {goal.title}
            {goal.isMarkedComplete ? ' (completed)' : ''}
          </option>
        ))}
      </>
    );
  }

  return (
    <>
      <div className="space-y-2">
        <h1 className="break-words text-3xl font-bold font-display text-[var(--deep-charcoal)]">
          {idea.title}
        </h1>
        <p className="break-words text-muted-foreground">
          {statuses[idea.status]}
          {idea.project && ` · ${idea.project}`}
        </p>
      </div>
      <section className={panel}>
        <h2 className="text-xl font-semibold">Original idea</h2>
        <p className="whitespace-pre-wrap break-words">{idea.originalText}</p>
        <p className="break-words">
          <strong>Next step</strong> {idea.nextStep ?? 'None recorded'}
        </p>
      </section>
      <div ref={feedbackRef} role="status" tabIndex={-1} className="scroll-mt-24">
        {feedback}
      </div>
      {error && (
        <div
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="scroll-mt-24 rounded-md border border-destructive p-3"
        >
          <p>{error}</p>
          {error.includes('Reload') && (
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busy)}
              onClick={() => void run('reload', reloadIdea)}
            >
              Reload idea
            </Button>
          )}
        </div>
      )}
      {!committed && (
        <>
          {goalsError && (
            <p role="alert">
              {goalsError}{' '}
              <Button variant="outline" onClick={() => setGoalsReload((value) => value + 1)}>
                Retry goals
              </Button>
            </p>
          )}
          <form
            className={panel}
            onSubmit={(event) => {
              event.preventDefault();
              void run('review', async () => {
                const result = await ideaApi.review(idea.id, {
                  title,
                  project: project.trim() || null,
                  nextStep: nextStep.trim() || null,
                  proposedGoalId: proposedGoal || null,
                  status,
                  revision: reviewedIdea.revision,
                });
                setIdea((current) => ({ ...current, ...result }));
                setReviewedIdea(result);
                setTaskTitle(defaultTaskTitle(result));
                setTaskGoal(result.proposedGoalId ?? '');
                setFeedback('Review saved.');
                await refreshHistory();
              });
            }}
          >
            <h2 className="text-xl font-semibold">Review idea</h2>
            <fieldset disabled={Boolean(busy)} className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                Title
                <input
                  className={field}
                  value={title}
                  maxLength={160}
                  required
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label className="block">
                Project
                <input
                  className={field}
                  value={project}
                  maxLength={100}
                  onChange={(event) => setProject(event.target.value)}
                />
              </label>
              <label className="block">
                Status
                <select
                  className={field}
                  value={status}
                  onChange={(event) => setStatus(event.target.value as ReviewStatus)}
                >
                  {reviewStatuses.map((value) => (
                    <option key={value} value={value}>
                      {statuses[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                Possible goal
                <select
                  className={field}
                  value={proposedGoal}
                  onChange={(event) => setProposedGoal(event.target.value)}
                >
                  {goalOptions(proposedGoal)}
                </select>
              </label>
              <label className="block">
                Next step
                <input
                  className={field}
                  value={nextStep}
                  maxLength={500}
                  onChange={(event) => setNextStep(event.target.value)}
                />
              </label>
              <Button className="min-h-11 justify-self-start">
                {busy === 'review' ? 'Saving…' : 'Save review'}
              </Button>
            </fieldset>
          </form>
          {idea.status !== 'DROPPED' ? (
            <form
              className={panel}
              onSubmit={(event) => {
                event.preventDefault();
                void run('commit', async () => {
                  const result = await ideaApi.commit(idea.id, {
                    revision: reviewedIdea.revision,
                    title: taskTitle,
                    goalId: taskGoal || null,
                    scheduledDate: taskDate || null,
                  });
                  setIdea((current) => ({ ...current, ...result }));
                  setFeedback('Idea committed.');
                  void refreshTasks();
                  void refreshGoals();
                  await refreshHistory();
                });
              }}
            >
              <h2 className="text-xl font-semibold">Commit to work</h2>
              <p className="text-sm text-muted-foreground">
                Create a task when you’ve decided to do the work.
              </p>
              <fieldset disabled={Boolean(busy)} className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  Task title
                  <input
                    className={field}
                    value={taskTitle}
                    maxLength={160}
                    required
                    onChange={(event) => setTaskTitle(event.target.value)}
                  />
                </label>
                <label className="block">
                  Goal
                  <select
                    className={field}
                    value={taskGoal}
                    onChange={(event) => setTaskGoal(event.target.value)}
                  >
                    {goalOptions(taskGoal)}
                  </select>
                </label>
                <label className="block">
                  Scheduled date{' '}
                  <span className="text-sm text-muted-foreground">(blank for Unscheduled)</span>
                  <input
                    className={field}
                    type="date"
                    value={taskDate}
                    onChange={(event) => setTaskDate(event.target.value)}
                  />
                </label>
                <Button
                  className="min-h-11 justify-self-start"
                  disabled={goalsLoading && Boolean(taskGoal)}
                >
                  {busy === 'commit' ? 'Committing…' : 'Commit and create task'}
                </Button>
              </fieldset>
            </form>
          ) : (
            <p>Move this idea to Inbox or Later before committing it.</p>
          )}
        </>
      )}
      {committed && (
        <section className={panel}>
          <h2 className="text-xl font-semibold">Committed task</h2>
          {idea.committedTask ? (
            <>
              <p className="break-words">{idea.committedTask.title}</p>
              <Link className={link} to={`/tasks/${encodeURIComponent(idea.committedTaskId!)}`}>
                View task
              </Link>
            </>
          ) : (
            <p>Task deleted. The idea and its history are still available.</p>
          )}
        </section>
      )}
      <section className={panel}>
        <h2 className="text-xl font-semibold">History</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!update.trim()) return;
            void run('append', async () => {
              const item = await ideaApi.append(
                idea.id,
                update,
                source,
                request.forBody(JSON.stringify([update, source]))
              );
              setIdea((current) => ({
                ...current,
                updates: [item, ...current.updates.filter(({ id }) => id !== item.id)],
              }));
              setUpdate('');
              setSource('');
              request.clear();
              setFeedback('Update added.');
              const fresh = await refreshHistory();
              if (
                fresh?.revision === reviewedIdea.revision + 1 &&
                fresh.updates[0]?.id === item.id
              ) {
                setReviewedIdea(fresh);
              }
            });
          }}
        >
          <fieldset disabled={Boolean(busy)} className="space-y-3">
            <label className="block">
              Add an update
              <textarea
                className={field}
                value={update}
                required
                rows={2}
                maxLength={2000}
                onChange={(event) => setUpdate(event.target.value)}
              />
            </label>
            <label className="block">
              Source URL <span className="text-sm text-muted-foreground">(optional)</span>
              <input
                className={field}
                type="url"
                value={source}
                maxLength={2048}
                onChange={(event) => setSource(event.target.value)}
              />
            </label>
            <Button className="min-h-11" variant="outline" disabled={!update.trim()}>
              {busy === 'append' ? 'Adding…' : 'Add update'}
            </Button>
          </fieldset>
        </form>
        {idea.updates.length === 0 && <p className="text-muted-foreground">No updates yet.</p>}
        <ol className="divide-y">
          {idea.updates.map((entry) => (
            <li key={entry.id} className="space-y-1 py-3">
              <p className="break-words text-sm text-muted-foreground">
                <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString()}</time>
                {' · '}
                {entry.source === 'WEB' ? 'Goal Tracker' : 'Agent'}
                {entry.sourceName && ` · ${entry.sourceName} (reported)`}
              </p>
              <p className="whitespace-pre-wrap break-words">{entry.body}</p>
              {entry.changesNextStep && (
                <p className="break-words text-sm">
                  <strong>Next step</strong> {entry.nextStep ?? 'Cleared'}
                </p>
              )}
              {entry.sourceUrl && (
                <a className={link} href={entry.sourceUrl} target="_blank" rel="noreferrer">
                  Open source
                </a>
              )}
            </li>
          ))}
        </ol>
        {idea.hasMore && (
          <Button
            variant="outline"
            disabled={Boolean(busy) || historyPage >= 1000}
            onClick={() => {
              void run('history', async () => {
                const next = await ideaApi.get(idea.id, historyPage + 1);
                setIdea((current) => ({
                  ...current,
                  hasMore: next.hasMore,
                  updates: [
                    ...current.updates,
                    ...next.updates.filter(
                      (entry) => !current.updates.some(({ id }) => id === entry.id)
                    ),
                  ],
                }));
                setHistoryPage(historyPage + 1);
              });
            }}
          >
            Older updates
          </Button>
        )}
      </section>
    </>
  );
}
