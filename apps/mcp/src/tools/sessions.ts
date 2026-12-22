import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { GoalTrackerApiClient } from '../client/apiClient';
import { checkWritesAllowed, formatErrorResult, formatSuccessResult } from './sanitize';

export function registerSessionTools(server: McpServer, api: GoalTrackerApiClient): void {
  const id = z.string().uuid();
  const status = z.enum(['UNKNOWN', 'ACTIVE', 'ARCHIVED', 'DELETED']);
  const path = (taskId: string) => `/api/tasks/${taskId}/sessions`;
  const run = async (write: boolean, fn: () => Promise<unknown>) => {
    const blocked = write && checkWritesAllowed(api.getProfile());
    if (blocked) return blocked;
    try { return formatSuccessResult(JSON.stringify(await fn(), null, 2)); }
    catch (error) { return formatErrorResult(error, api.getProfile()); }
  };
  (server as any).tool('list_task_sessions', 'List associated sessions, newest first, with optional status filter and pagination.',
    { taskId: id, page: z.number().int().min(1).max(10000).optional(), limit: z.number().int().min(1).max(50).optional(), status: status.optional() },
    ({ taskId, ...query }: any) => run(false, () => api.get(path(taskId), query)));
  (server as any).tool('save_task_session', 'Associate a known host session ID with a task. Do not invent IDs.',
    { taskId: id, sessionId: z.string().min(1).max(500), platform: z.string().min(1).max(100), title: z.string().min(1).max(255) },
    ({ taskId, ...body }: any) => run(true, () => api.post(path(taskId), body)));
  (server as any).tool('update_task_session', 'Update a session title, pin, or reliably observed status. Status changes record the check time.',
    { taskId: id, associationId: id, title: z.string().min(1).max(255).optional(), pinned: z.boolean().optional(), status: status.optional() },
    ({ taskId, associationId, ...body }: any) => run(true, () => api.request(`${path(taskId)}/${associationId}`, { method: 'PATCH', body })));
  (server as any).tool('remove_task_session', 'Permanently remove one session association; requires confirmation.',
    { taskId: id, associationId: id, confirm: z.literal(true) },
    ({ taskId, associationId }: any) => run(true, () => api.delete(`${path(taskId)}/${associationId}`)));
  (server as any).tool('cleanup_task_sessions', 'Permanently remove unpinned associations linked before an ISO timestamp; requires confirmation.',
    { taskId: id, before: z.iso.datetime(), confirm: z.literal(true) },
    ({ taskId, before }: any) => run(true, () => api.post(`${path(taskId)}/cleanup`, { before, confirm: true })));
}
