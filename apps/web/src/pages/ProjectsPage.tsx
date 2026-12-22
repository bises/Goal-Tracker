import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  AlertCircle,
  CheckSquare,
  ChevronRight,
  Folder,
  Search,
  CircleCheck,
  Play,
  ListTodo,
  Lightbulb,
  Pencil,
  Plus,
  Target,
} from 'lucide-react';
import { SquircleCard } from '../components/SquircleCard';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { projectRequest } from '../api';
import { Button } from '../components/ui/button';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Spinner } from '../components/ui/spinner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';

type Project = { id: string; name: string; description: string | null };
type Item = { id: string; title: string; projectId: string | null };
const kinds = ['ideas', 'goals', 'tasks'] as const;
type Kind = (typeof kinds)[number];
type ProjectTask = Item & {
  isCompleted?: boolean;
  isInProgress?: boolean;
  completedAt?: string | null;
};
type Items = { goals: Item[]; ideas: Item[]; tasks: ProjectTask[] };
const field = 'block min-h-11 min-w-0 w-full';
const icons = { ideas: Lightbulb, goals: Target, tasks: CheckSquare };

function ProjectForm({
  project,
  save,
  busy,
}: {
  project?: Project;
  save: (name: string, description: string) => void;
  busy: boolean;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save(String(data.get('name')).trim(), String(data.get('description')).trim());
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block space-y-1 text-sm font-semibold">
        <span className="block">Project name</span>
        <input
          name="name"
          className={field}
          required
          maxLength={100}
          defaultValue={project?.name}
        />
      </label>
      <label className="block space-y-1 text-sm font-semibold">
        <span className="block">Description</span>
        <textarea
          name="description"
          className={field}
          maxLength={2000}
          defaultValue={project?.description ?? ''}
        />
      </label>
      <Button type="submit" className="primary-btn min-h-11" disabled={busy}>
        {project ? 'Save project' : 'Create project'}
      </Button>
    </form>
  );
}

function ProjectRecap({ tasks }: { tasks: ProjectTask[] }) {
  const finished = tasks.filter((task) => task.isCompleted);
  const last = finished
    .filter((t): t is ProjectTask & { completedAt: string } => !!t.completedAt)
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))[0];
  const active = tasks.filter((task) => !task.isCompleted && task.isInProgress);
  const pending = tasks.filter((task) => !task.isCompleted && !task.isInProgress);
  const progress = tasks.length ? Math.round((finished.length / tasks.length) * 100) : 0;
  return (
    <section aria-label="Project recap" className="recap">
      <div>
        <h2>Project recap</h2>
        {tasks.length ? (
          <>
            <p>
              {finished.length} of {tasks.length} tasks completed
            </p>
            <span className="meter">
              <span style={{ width: progress + '%' }} />
            </span>
          </>
        ) : (
          <p>Link a task below to track progress.</p>
        )}
      </div>
      <div>
        <h3>
          <CircleCheck size={17} />
          Last completed
        </h3>
        {last ? (
          <>
            <Link
              aria-label={'Last completed: ' + last.title}
              to={'/tasks/' + last.id + '#history'}
            >
              {last.title}
            </Link>
            <time dateTime={last.completedAt}>
              {new Date(last.completedAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </time>
          </>
        ) : (
          <p>{finished.length ? 'No completion dates recorded.' : 'No completed tasks yet.'}</p>
        )}
      </div>
      <div>
        <h3>
          {active.length ? (
            <>
              <Play size={16} />
              In progress ({active.length})
            </>
          ) : (
            <>
              <ListTodo size={17} />
              Up next
            </>
          )}
        </h3>
        {active.length || pending.length ? (
          (active.length ? active : pending).slice(0, 2).map((task) => (
            <Link key={task.id} aria-label={'Continue: ' + task.title} to={'/tasks/' + task.id}>
              {task.title}
            </Link>
          ))
        ) : (
          <p>{tasks.length ? 'All linked tasks are done.' : 'No open tasks.'}</p>
        )}
        {!!active.length && <p>{pending.length} pending</p>}
      </div>
    </section>
  );
}

function ProjectScreen({ id }: { id?: string }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [managing, setManaging] = useState(false);
  const [query, setQuery] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [detail, setDetail] = useState<Project & Items>();
  const [items, setItems] = useState<Items>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<Kind, string>>({
    ideas: '',
    goals: '',
    tasks: '',
  });
  const [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      !id || managing ? projectRequest<Project[]>('') : [],
      id ? projectRequest<Project & Items>('/' + id) : undefined,
      id && managing ? projectRequest<Items>('/items') : undefined,
    ])
      .then(([list, project, options]) => {
        if (active) {
          setProjects(list);
          setDetail(project);
          setItems(options);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, version, managing]);
  async function run(change: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await change();
      refresh((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save changes');
    } finally {
      setBusy(false);
    }
  }
  function save(name: string, description: string) {
    void run(async () => {
      const project = await projectRequest<Project>(id ? '/' + id : '', id ? 'PATCH' : 'POST', {
        name,
        description,
      });
      setEditing(false);
      if (!id) navigate('/projects/' + project.id);
    });
  }
  function assign(kind: Kind, item: Item, projectId: string | null) {
    void run(async () => {
      await projectRequest('/items/' + kind + '/' + item.id, 'PUT', {
        projectId,
        previousProjectId: item.projectId,
      });
      setSelected((current) => ({ ...current, [kind]: '' }));
    });
  }
  const visible = projects.filter((p) =>
    [p.name, p.description].some((value) =>
      value?.toLowerCase().includes(query.trim().toLowerCase())
    )
  );
  return (
    <main className="page-stack">
      <header className="toolbar">
        {id && (
          <Link
            className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold hover:underline"
            to="/projects"
          >
            <ArrowLeft size={16} />
            All projects
          </Link>
        )}
        {!id && <h1>Projects</h1>}
        {(!id || detail) && (
          <Dialog open={editing} onOpenChange={setEditing}>
            <DialogTrigger asChild>
              <Button
                className={id ? 'min-h-11 rounded-2xl' : 'primary-btn min-h-11'}
                variant={id ? 'outline' : 'default'}
              >
                {id ? <Pencil /> : <Plus />}
                {id ? 'Edit project' : 'New project'}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] overflow-y-auto bg-white text-[var(--deep-charcoal)]">
              <DialogHeader>
                <DialogTitle className="font-display text-[var(--deep-charcoal)]">
                  {id ? 'Edit project' : 'New project'}
                </DialogTitle>
              </DialogHeader>
              <ProjectForm project={detail} busy={busy} save={save} />
              {error && (
                <p role="alert" className="text-destructive">
                  {error}
                </p>
              )}
            </DialogContent>
          </Dialog>
        )}
      </header>
      {detail && (
        <div className="space-y-2">
          <h1 className="break-words">{detail.name}</h1>
          {detail.description && (
            <p className="break-words whitespace-pre-wrap text-muted-foreground">
              {detail.description}
            </p>
          )}
        </div>
      )}
      {error && !editing && (
        <Alert variant="destructive" className="rounded-2xl border-2">
          <AlertCircle className="h-5 w-5" />
          <AlertDescription className="space-y-3">
            <p>{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setError('');
                refresh((v) => v + 1);
              }}
            >
              Reload
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {loading ? (
        <SquircleCard className="p-8 text-center" role="status">
          <Spinner className="mx-auto mb-4 h-12 w-12 text-[var(--energizing-orange)]" />
          <p className="text-sm text-[var(--warm-gray)]">Loading projects…</p>
        </SquircleCard>
      ) : !id && !error ? (
        <>
          {projects.length === 0 && (
            <SquircleCard className="text-center text-[var(--warm-gray)]">
              No projects yet.
            </SquircleCard>
          )}
          {projects.length > 0 && (
            <label className="search-box">
              <Search size={18} />
              <input
                type="search"
                aria-label="Search projects"
                placeholder="Search projects"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          {!!projects.length && !visible.length && <p role="status">No matching projects.</p>}
          <ul className="card-grid">
            {visible.map((p) => (
              <li key={p.id}>
                <Link className="surface project-card" to={'/projects/' + p.id}>
                  <span className="goal-symbol">
                    <Folder size={21} />
                  </span>
                  <ChevronRight aria-hidden size={18} />
                  <h2>{p.name}</h2>
                  {p.description && <p className="line-clamp-3">{p.description}</p>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        detail && (
          <>
            <ProjectRecap tasks={detail.tasks} />
            <div className="toolbar">
              <h2>Linked work</h2>
              <Button
                variant="outline"
                className="min-h-11"
                aria-pressed={managing}
                disabled={busy}
                onClick={() => setManaging(!managing)}
              >
                {managing ? 'Done' : 'Manage links'}
              </Button>
            </div>
            <div className="project-columns">
              {kinds.map((kind) => {
                const Icon = icons[kind];
                const available = items?.[kind].filter((item) => item.projectId !== id) ?? [];
                return (
                  <section className="min-w-0" aria-labelledby={'section-' + kind} key={kind}>
                    <SquircleCard className="space-y-3">
                      <div className="flex items-center gap-2.5">
                        <Icon size={20} aria-hidden className="text-[var(--energizing-orange)]" />
                        <h2
                          id={'section-' + kind}
                          className="font-display text-xl font-bold capitalize"
                        >
                          {kind}
                        </h2>
                        <span className="rounded-full bg-[var(--light-peach)] px-2 py-0.5 text-xs font-semibold">
                          {detail[kind].length}
                        </span>
                      </div>
                      {detail[kind].length === 0 && (
                        <p className="text-sm text-[var(--warm-gray)]">No linked {kind}.</p>
                      )}
                      <ul className="divide-y divide-[var(--card-border)]">
                        {detail[kind].map((item: ProjectTask) => (
                          <li key={item.id} className="flex items-center justify-between gap-3">
                            <Link
                              className="min-w-0 flex-1 break-words py-3 text-sm font-semibold hover:text-primary hover:underline underline-offset-4"
                              aria-label={item.title}
                              to={'/' + kind + '/' + item.id}
                            >
                              {item.title}
                              {kind === 'tasks' && (
                                <span className="block text-xs font-medium text-muted-foreground">
                                  {item.isCompleted
                                    ? 'Completed'
                                    : item.isInProgress
                                      ? 'In progress'
                                      : 'Pending'}
                                </span>
                              )}
                            </Link>
                            {managing && (
                              <Button
                                variant="ghost"
                                className="min-h-11 rounded-xl text-[var(--warm-gray)]"
                                disabled={busy}
                                onClick={() => assign(kind, item, null)}
                                aria-label={'Unlink ' + item.title}
                              >
                                Unlink
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                      {managing && items && (
                        <form
                          className="flex items-center gap-2 border-t border-[var(--card-border)] pt-3"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const item = items[kind].find((i) => i.id === selected[kind]);
                            if (item) assign(kind, item, detail.id);
                          }}
                        >
                          <Select
                            value={selected[kind]}
                            onValueChange={(value) =>
                              setSelected((current) => ({ ...current, [kind]: value }))
                            }
                            disabled={busy || available.length === 0}
                          >
                            <SelectTrigger
                              aria-label={'Choose from existing ' + kind}
                              className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--card-border)] bg-white px-3 text-sm text-[var(--deep-charcoal)]"
                            >
                              <SelectValue
                                placeholder={
                                  available.length
                                    ? 'Choose from existing ' + kind
                                    : 'No available ' + kind
                                }
                              />
                            </SelectTrigger>
                            <SelectContent className="w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] rounded-xl border-[var(--card-border)] bg-white text-[var(--deep-charcoal)]">
                              {available.map((i) => (
                                <SelectItem
                                  key={i.id}
                                  value={i.id}
                                  className="min-h-11 rounded-lg break-all text-sm focus:bg-[var(--light-peach)]"
                                >
                                  {i.title}
                                  {i.projectId
                                    ? ' (move from ' +
                                      projects.find((p) => p.id === i.projectId)?.name +
                                      ')'
                                    : ''}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            disabled={busy || !selected[kind]}
                            type="submit"
                            variant="outline"
                            className="min-h-11 rounded-xl"
                          >
                            Link
                          </Button>
                        </form>
                      )}
                    </SquircleCard>
                  </section>
                );
              })}
            </div>
          </>
        )
      )}
    </main>
  );
}

export function ProjectsPage() {
  const { id } = useParams();
  return <ProjectScreen key={id ?? 'list'} id={id} />;
}
