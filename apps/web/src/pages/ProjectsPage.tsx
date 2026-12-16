import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { projectRequest } from '../api';
import { Button } from '../components/ui/button';

type Project = { id: string; name: string; description: string | null };
type Item = { id: string; title: string; projectId: string | null };
const kinds = ['ideas', 'goals', 'tasks'] as const;
type Kind = (typeof kinds)[number];
type Items = Record<Kind, Item[]>;
const field = 'block w-full rounded-lg border bg-white p-2';
const panel = 'space-y-3 rounded-2xl border bg-white p-5 shadow-sm';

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
    <form onSubmit={submit} className={panel}>
      <label>
        Project name
        <input
          name="name"
          className={field}
          required
          maxLength={100}
          defaultValue={project?.name}
        />
      </label>
      <label>
        Description
        <textarea
          name="description"
          className={field}
          maxLength={2000}
          defaultValue={project?.description ?? ''}
        />
      </label>
      <Button type="submit" disabled={busy}>
        {project ? 'Save project' : 'Create project'}
      </Button>
    </form>
  );
}

function ProjectScreen({ id }: { id?: string }) {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[]>([]);
  const [detail, setDetail] = useState<Project & Items>();
  const [items, setItems] = useState<Items>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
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
      if (!id) navigate('/projects/' + project.id);
    });
  }
  function assign(kind: Kind, item: Item, projectId: string | null) {
    void run(async () => {
      await projectRequest('/items/' + kind + '/' + item.id, 'PUT', {
        projectId,
        previousProjectId: item.projectId,
      });
    });
  }
  return (
    <main className="mx-auto max-w-4xl space-y-5 pt-6 pb-20">
      {id && (
        <Link to="/projects" className="underline">
          All projects
        </Link>
      )}
      <h1 className="text-3xl font-bold">{id ? detail?.name || 'Project' : 'Projects'}</h1>
      {error && (
        <div role="alert">
          {error}{' '}
          <button
            className="underline"
            onClick={() => {
              setError('');
              refresh((v) => v + 1);
            }}
          >
            Reload
          </button>
        </div>
      )}
      {loading ? (
        <p>Loading projects…</p>
      ) : !id ? (
        <>
          <ul className="space-y-2">
            {projects.map((p) => (
              <li key={p.id}>
                <Link className="underline" to={'/projects/' + p.id}>
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
          <ProjectForm busy={busy} save={save} />
        </>
      ) : (
        detail &&
        items && (
          <>
            {detail.description && <p>{detail.description}</p>}
            <details>
              <summary>Edit project</summary>
              <ProjectForm project={detail} save={save} busy={busy} />
            </details>
            {kinds.map((kind) => (
              <section className={panel} key={kind}>
                <h2 className="text-xl font-semibold capitalize">{kind}</h2>
                {detail[kind].length === 0 && <p>No linked {kind}.</p>}
                <ul>
                  {detail[kind].map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3">
                      <Link className="underline" to={'/' + kind + '/' + item.id}>
                        {item.title}
                      </Link>
                      <button
                        disabled={busy}
                        onClick={() => assign(kind, item, null)}
                        aria-label={'Unlink ' + item.title}
                      >
                        Unlink
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const selected = new FormData(e.currentTarget).get('item');
                    const item = items[kind].find((i) => i.id === selected);
                    if (item) assign(kind, item, detail.id);
                  }}
                >
                  <select
                    required
                    name="item"
                    aria-label={'Choose from existing ' + kind}
                    defaultValue=""
                    className={field}
                  >
                    <option value="">Choose from existing {kind}</option>
                    {items[kind]
                      .filter((i) => i.projectId !== id)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.title}
                          {i.projectId
                            ? ' (move from ' +
                              projects.find((p) => p.id === i.projectId)?.name +
                              ')'
                            : ''}
                        </option>
                      ))}
                  </select>
                  <Button disabled={busy} type="submit">
                    Link
                  </Button>
                </form>
              </section>
            ))}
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
