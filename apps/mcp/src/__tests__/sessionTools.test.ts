import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { GoalTrackerApiClient } from '../client/apiClient';
import { registerSessionTools } from '../tools/sessions';

test('session tools forward association and paginated retrieval and guard writes', async () => {
  const tools = new Map<string, any>();
  const server = { tool: (name: string, _description: string, schema: any, handler: any) => tools.set(name, { schema, handler }) } as unknown as McpServer;
  const api = { get: jest.fn().mockResolvedValue({ sessions: [{ sessionId: 'one' }, { sessionId: 'two' }] }), post: jest.fn().mockResolvedValue({ id: 'link' }), getProfile: () => 'development' } as unknown as GoalTrackerApiClient;
  registerSessionTools(server, api);
  const previous = process.env.GOAL_TRACKER_ALLOW_WRITES;
  try {
    process.env.GOAL_TRACKER_ALLOW_WRITES = 'true';
    await tools.get('save_task_session').handler({ taskId: 'task', sessionId: 'one', platform: 'Codex', title: 'Work' });
    expect(api.post).toHaveBeenCalledWith('/api/tasks/task/sessions', { sessionId: 'one', platform: 'Codex', title: 'Work' });
    const result = await tools.get('list_task_sessions').handler({ taskId: 'task', page: 2, status: 'ARCHIVED' });
    expect(api.get).toHaveBeenCalledWith('/api/tasks/task/sessions', { page: 2, status: 'ARCHIVED' });
    expect(result.content[0].text).toContain('two');
    delete process.env.GOAL_TRACKER_ALLOW_WRITES;
    expect((await tools.get('save_task_session').handler({ taskId: 'task' })).isError).toBe(true);
  } finally {
    if (previous === undefined) delete process.env.GOAL_TRACKER_ALLOW_WRITES; else process.env.GOAL_TRACKER_ALLOW_WRITES = previous;
  }
});
