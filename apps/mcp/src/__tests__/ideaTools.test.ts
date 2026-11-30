import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { GoalTrackerApiClient } from '../client/apiClient';
import { registerIdeaTools } from '../tools/ideas';

describe('Idea MCP tools', () => {
  const originalWrites = process.env.GOAL_TRACKER_ALLOW_WRITES;
  let server: McpServer;
  let client: Client;
  const get = jest.fn();
  const post = jest.fn();
  const id = randomUUID();

  beforeEach(async () => {
    get.mockReset();
    post.mockReset();
    process.env.GOAL_TRACKER_ALLOW_WRITES = 'true';
    server = new McpServer({ name: 'test-ideas', version: '1' });
    client = new Client({ name: 'test-client', version: '1' });
    const api = { get, post, getProfile: () => 'development' } as unknown as GoalTrackerApiClient;
    registerIdeaTools(server, api);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    if (originalWrites === undefined) delete process.env.GOAL_TRACKER_ALLOW_WRITES;
    else process.env.GOAL_TRACKER_ALLOW_WRITES = originalWrites;
    await client.close();
    await server.close();
  });

  it('registers capture, read, search, and append with stable identifiers', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'add_idea_update',
      'capture_idea',
      'get_idea',
      'search_ideas',
    ]);
    const input = {
      title: 'A cross-session idea',
      originalText: '  A cross-session idea  ',
      requestId: randomUUID(),
    };
    post.mockResolvedValueOnce({ id, title: 'A cross-session idea' });
    const saved = await client.callTool({ name: 'capture_idea', arguments: input });
    expect(post).toHaveBeenCalledWith('/api/ideas', input);
    expect(saved.structuredContent).toEqual({ id, title: 'A cross-session idea' });

    get.mockResolvedValueOnce({
      ideas: [{ id, title: 'A cross-session idea', originalText: input.originalText }],
      hasMore: false,
    });
    const matches = await client.callTool({
      name: 'search_ideas',
      arguments: { q: 'cross-session' },
    });
    expect(get).toHaveBeenCalledWith('/api/ideas', { q: 'cross-session' });
    expect(matches.structuredContent).toEqual({
      ideas: [{ id, title: 'A cross-session idea' }],
      hasMore: false,
    });

    get.mockResolvedValueOnce({ id, nextStep: 'Sketch it' });
    const detail = await client.callTool({
      name: 'get_idea',
      arguments: { ideaId: id, historyPage: 2 },
    });
    expect(get).toHaveBeenCalledWith(`/api/ideas/${id}`, { historyPage: 2 });
    expect(detail.structuredContent).toEqual({ id, nextStep: 'Sketch it' });

    const update = { requestId: randomUUID(), body: 'Decision recorded', nextStep: null };
    post.mockResolvedValueOnce({ id: randomUUID() });
    await client.callTool({ name: 'add_idea_update', arguments: { ideaId: id, ...update } });
    expect(post).toHaveBeenLastCalledWith(`/api/ideas/${id}/updates`, update);
  });

  it('requires title on capture_idea and rejects missing title', async () => {
    const invalid = await client.callTool({
      name: 'capture_idea',
      arguments: { originalText: 'Missing title', requestId: randomUUID() },
    });
    expect(invalid.isError).toBe(true);
    expect(post).not.toHaveBeenCalled();
  });

  it('allows reads while blocking writes without the existing opt-in', async () => {
    delete process.env.GOAL_TRACKER_ALLOW_WRITES;
    const denied = await client.callTool({
      name: 'capture_idea',
      arguments: { title: 'Do not save', originalText: 'Do not save', requestId: randomUUID() },
    });
    expect(denied.isError).toBe(true);
    expect(post).not.toHaveBeenCalled();
    get.mockResolvedValueOnce({ id });
    const found = await client.callTool({ name: 'get_idea', arguments: { ideaId: id } });
    expect(found.structuredContent).toEqual({ id });
  });
});
