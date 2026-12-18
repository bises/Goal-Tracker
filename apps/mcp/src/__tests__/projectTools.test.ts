import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { GoalTrackerApiClient } from '../client/apiClient';
import { registerProjectTools } from '../tools/projects';

describe('Project tools', () => {
  const original = process.env.GOAL_TRACKER_ALLOW_WRITES;
  const get = jest.fn(),
    post = jest.fn(),
    put = jest.fn(),
    request = jest.fn();
  let server: McpServer, client: Client;
  beforeEach(async () => {
    jest.clearAllMocks();
    process.env.GOAL_TRACKER_ALLOW_WRITES = 'true';
    server = new McpServer({ name: 'test', version: '1' });
    client = new Client({ name: 'test', version: '1' });
    registerProjectTools(server, {
      get,
      post,
      put,
      request,
      getProfile: () => 'development',
    } as unknown as GoalTrackerApiClient);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    await client.connect(a);
  });
  afterEach(async () => {
    if (original === undefined) delete process.env.GOAL_TRACKER_ALLOW_WRITES;
    else process.env.GOAL_TRACKER_ALLOW_WRITES = original;
    await client.close();
    await server.close();
  });
  it('lists, reads, creates, updates and assigns with stable identifiers', async () => {
    const id = randomUUID(),
      itemId = randomUUID();
    expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual([
      'create_project',
      'get_project',
      'list_project_items',
      'list_projects',
      'set_project_membership',
      'update_project',
    ]);
    get.mockResolvedValueOnce([{ id, name: 'Tracker' }]);
    expect(
      (await client.callTool({ name: 'list_projects', arguments: {} })).structuredContent
    ).toEqual({ projects: [{ id, name: 'Tracker' }] });
    get.mockResolvedValueOnce({ id, tasks: [] });
    await client.callTool({ name: 'get_project', arguments: { projectId: id } });
    expect(get).toHaveBeenLastCalledWith(`/api/projects/${id}`);
    get.mockResolvedValueOnce({ tasks: [] });
    await client.callTool({ name: 'list_project_items', arguments: {} });
    expect(get).toHaveBeenLastCalledWith('/api/projects/items');
    post.mockResolvedValueOnce({ id });
    await client.callTool({ name: 'create_project', arguments: { name: 'Tracker' } });
    expect(post).toHaveBeenCalledWith('/api/projects', { name: 'Tracker' });
    request.mockResolvedValueOnce({ id });
    await client.callTool({ name: 'update_project', arguments: { projectId: id, name: 'New' } });
    expect(request).toHaveBeenCalledWith(`/api/projects/${id}`, {
      method: 'PATCH',
      body: { name: 'New' },
    });
    put.mockResolvedValueOnce({ projectId: id });
    await client.callTool({
      name: 'set_project_membership',
      arguments: { kind: 'tasks', itemId, projectId: id, previousProjectId: null },
    });
    expect(put).toHaveBeenCalledWith(`/api/projects/items/tasks/${itemId}`, {
      projectId: id,
      previousProjectId: null,
    });
  });
  it('blocks writes without opt-in, validates IDs, and leaves reads available', async () => {
    delete process.env.GOAL_TRACKER_ALLOW_WRITES;
    expect(
      (await client.callTool({ name: 'create_project', arguments: { name: 'No' } })).isError
    ).toBe(true);
    expect(post).not.toHaveBeenCalled();
    expect(
      (await client.callTool({ name: 'get_project', arguments: { projectId: 'invalid' } })).isError
    ).toBe(true);
    get.mockResolvedValueOnce([]);
    expect(
      (await client.callTool({ name: 'list_projects', arguments: {} })).structuredContent
    ).toEqual({ projects: [] });
  });
});
