import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { GoalTrackerApiClient } from '../client/apiClient';
import { checkWritesAllowed, formatErrorResult, sanitizeData } from './sanitize';

type Register = <Shape extends z.ZodRawShape>(
  name: string,
  config: { description: string; inputSchema: Shape; annotations: ToolAnnotations },
  callback: (input: z.output<z.ZodObject<Shape>>) => Promise<CallToolResult>
) => void;
const uuid = z.string().uuid();
const writeHints = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export function registerProjectTools(server: McpServer, api: GoalTrackerApiClient): void {
  const register = (server.registerTool as unknown as Register).bind(server);
  async function result(operation: () => Promise<unknown>, write = false): Promise<CallToolResult> {
    const profile = api.getProfile();
    if (write) {
      const blocked = checkWritesAllowed(profile);
      if (blocked) return blocked;
    }
    try {
      const data = sanitizeData(await operation());
      const output = Array.isArray(data) ? { projects: data } : (data as Record<string, unknown>);
      return {
        structuredContent: output,
        content: [{ type: 'text', text: JSON.stringify(output) }],
      };
    } catch (error) {
      return formatErrorResult(error, profile);
    }
  }

  register(
    'list_projects',
    {
      description: 'List your projects with stable IDs, names and descriptions.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => result(() => api.get('/api/projects'))
  );
  register(
    'get_project',
    {
      description: 'Get one project and its directly linked ideas, goals and tasks.',
      inputSchema: { projectId: uuid },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ projectId }) => result(() => api.get(`/api/projects/${projectId}`))
  );
  register(
    'list_project_items',
    {
      description:
        'List your ideas, goals and tasks with their current project IDs for membership changes.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => result(() => api.get('/api/projects/items'))
  );
  register(
    'create_project',
    {
      description:
        'Create a project. If a response is lost, list projects before retrying; names are unique per owner.',
      inputSchema: {
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(2000).nullable().optional(),
      },
      annotations: { ...writeHints, idempotentHint: false },
    },
    (input) => result(() => api.post('/api/projects', input), true)
  );
  register(
    'update_project',
    {
      description:
        'Update a project name and description. Supply the current name when only changing the description.',
      inputSchema: {
        projectId: uuid,
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(2000).nullable().optional(),
      },
      annotations: { ...writeHints, idempotentHint: true },
    },
    ({ projectId, ...body }) =>
      result(() => api.request(`/api/projects/${projectId}`, { method: 'PATCH', body }), true)
  );
  register(
    'set_project_membership',
    {
      description:
        'Link, move or unlink an existing item. Supply its observed previous project ID (null if unassigned); a stale value returns a conflict.',
      inputSchema: {
        kind: z.enum(['ideas', 'goals', 'tasks']),
        itemId: uuid,
        projectId: uuid.nullable(),
        previousProjectId: uuid.nullable(),
      },
      annotations: { ...writeHints, idempotentHint: true },
    },
    ({ kind, itemId, projectId, previousProjectId }) =>
      result(
        () => api.put(`/api/projects/items/${kind}/${itemId}`, { projectId, previousProjectId }),
        true
      )
  );
}
