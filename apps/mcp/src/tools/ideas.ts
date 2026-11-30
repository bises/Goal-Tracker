import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { GoalTrackerApiClient } from '../client/apiClient';
import { checkWritesAllowed, formatErrorResult, sanitizeData } from './sanitize';

const id = z.string().uuid();
const page = z.number().int().min(1).max(1000).optional();
type IdeaResult = Record<string, unknown>;
type RegisterIdeaTool = <Shape extends z.ZodRawShape>(
  name: string,
  config: { description: string; inputSchema: Shape; annotations: ToolAnnotations },
  callback: (input: z.output<z.ZodObject<Shape>>) => Promise<CallToolResult>
) => void;

interface IdeaMatch {
  id: string;
  title: string;
  project: string | null;
  status: string;
  nextStep: string | null;
  updatedAt: string;
}

export function registerIdeaTools(server: McpServer, api: GoalTrackerApiClient): void {
  // This server uses Zod 3 raw input shapes and no declared output schema.
  const registerTool = (server.registerTool as unknown as RegisterIdeaTool).bind(server);
  async function result(operation: () => Promise<IdeaResult>, write = false): Promise<CallToolResult> {
    const profile = api.getProfile();
    if (write) {
      const blocked = checkWritesAllowed(profile);
      if (blocked) return blocked;
    }
    try {
      const data = sanitizeData(await operation());
      return {
        structuredContent: data,
        content: [{ type: 'text' as const, text: JSON.stringify(data) }],
      };
    } catch (error) {
      return formatErrorResult(error, profile);
    }
  }

  registerTool(
    'capture_idea',
    {
      description: 'Save an idea in Inbox. Reuse the request ID if the outcome is uncertain.',
      inputSchema: {
        title: z.string().trim().min(1).max(160).describe('A concise, descriptive title for the idea'),
        originalText: z.string().min(1).max(4000).describe('The original wording to save'),
        requestId: id.describe('A fresh UUID for this capture, reused on an identical retry'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (input) => result(() => api.post<IdeaResult>('/api/ideas', input), true)
  );

  registerTool(
    'search_ideas',
    {
      description: 'Find ideas by wording or project. Results include stable IDs and next steps.',
      inputSchema: {
        q: z.string().trim().max(200).optional(),
        status: z.enum(['INBOX', 'LATER', 'DROPPED', 'COMMITTED']).optional(),
        page,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (query) =>
      result(async () => {
        const data = await api.get<{ ideas: IdeaMatch[]; hasMore: boolean }>('/api/ideas', query);
        return {
          ideas: data.ideas.map(({ id, title, project, status, nextStep, updatedAt }) => ({
            id,
            title,
            project,
            status,
            nextStep,
            updatedAt,
          })),
          hasMore: data.hasMore,
        };
      })
  );

  registerTool(
    'get_idea',
    {
      description:
        'Read one idea with its original wording, current status, next step, and newest updates.',
      inputSchema: { ideaId: id, historyPage: page },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ ideaId, historyPage }) =>
      result(() => api.get<IdeaResult>(`/api/ideas/${ideaId}`, { historyPage }))
  );

  registerTool(
    'add_idea_update',
    {
      description:
        'Append an update to an existing idea. Omit nextStep to preserve it or pass null to clear it.',
      inputSchema: {
        ideaId: id,
        requestId: id.describe('A fresh UUID for this update, reused on an identical retry'),
        body: z.string().trim().min(1).max(2000),
        nextStep: z.string().trim().min(1).max(500).nullable().optional(),
        sourceUrl: z.string().max(2048).url().optional(),
        sourceName: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe('Optional self-reported name of the agent making the update'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ ideaId, ...input }) =>
      result(() => api.post<IdeaResult>(`/api/ideas/${ideaId}/updates`, input), true)
  );
}
