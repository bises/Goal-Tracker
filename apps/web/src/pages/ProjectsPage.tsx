import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  AlertCircle,
  CheckSquare,
  ChevronRight,
  Folder,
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
type Items = Record<Kind, Item[]>;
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

function ProjectScreen({ id }: { id?: string }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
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
      projectRequest<Project[]>(''),
      id ? projectRequest<Project & Items>('/' + id) : undefined,
      id ? projectRequest<Items>('/items') : undefined,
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
  }, [id, version]);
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
  return (
    <main className="mx-auto max-w-4xl space-y-6 pt-6 pb-20 text-[var(--deep-charcoal)]">
      {id && (
        <Link
          className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold hover:underline"
          to="/projects"
        >
          <ArrowLeft size={16} />
          All projects
        </Link>
      )}
      <header className="flex flex-wrap items-start justify-between gap-4 px-1">
        <div className="min-w-0 flex-1">
          <h1 className="break-words font-display text-3xl font-bold">
            {id ? detail?.name || 'Project' : 'Projects'}
          </h1>
          {detail?.description && (
            <p className="mt-2 break-words text-[var(--warm-gray)]">{detail.description}</p>
          )}
        </div>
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
          <ul className="grid gap-4 sm:grid-cols-2">
            {projects.map((p) => (
              <li key={p.id}>
                <Link
                  className="block h-full rounded-[var(--radius-squircle-lg)] focus-visible:ring-2"
                  to={'/projects/' + p.id}
                >
                  <SquircleCard className="flex h-full items-center gap-4">
                    <Folder aria-hidden className="shrink-0 text-[var(--energizing-orange)]" />
                    <div className="min-w-0 flex-1">
                      <span className="break-words font-display text-lg font-bold">{p.name}</span>
                      {p.description && (
                        <p className="line-clamp-2 break-words text-sm text-[var(--warm-gray)]">
                          {p.description}
                        </p>
                      )}
                    </div>
                    <ChevronRight aria-hidden size={16} />
                  </SquircleCard>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        detail &&
        items && (
          <>
            {kinds.map((kind) => {
              const Icon = icons[kind];
              const available = items[kind].filter((item) => item.projectId !== id);
              return (
                <section aria-labelledby={'section-' + kind} key={kind}>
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
                      {detail[kind].map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3">
                          <Link
                            className="min-w-0 break-words py-3 font-medium text-[var(--energizing-orange)] underline underline-offset-4"
                            to={'/' + kind + '/' + item.id}
                          >
                            {item.title}
                          </Link>
                          <Button
                            variant="ghost"
                            className="min-h-11 rounded-xl text-[var(--warm-gray)]"
                            disabled={busy}
                            onClick={() => assign(kind, item, null)}
                            aria-label={'Unlink ' + item.title}
                          >
                            Unlink
                          </Button>
                        </li>
                      ))}
                    </ul>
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
                          className="h-12 min-w-0 flex-1 rounded-xl border-2 border-[var(--card-border)] bg-white/80 px-4 text-base text-[var(--deep-charcoal)]"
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
                              className="min-h-11 rounded-lg text-sm focus:bg-[var(--light-peach)]"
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
                        className="min-h-11 rounded-2xl"
                      >
                        Link
                      </Button>
                    </form>
                  </SquircleCard>
                </section>
              );
            })}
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
