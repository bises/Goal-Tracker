import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { authConfig } from '../config/auth';

const identifier = z.string().trim().min(1);
const registry = z
  .array(
    z
      .object({
        clientId: identifier,
        subject: identifier,
        name: identifier.max(100),
      })
      .strict()
  )
  .parse(JSON.parse(process.env.AUTH0_TASK_AGENTS || '[]'));

if (new Set(registry.map((agent) => agent.subject)).size !== registry.length) {
  throw new Error('Duplicate AUTH0_TASK_AGENTS subject');
}

const clients = z
  .record(identifier, identifier.max(100))
  .parse(JSON.parse(process.env.AUTH0_TASK_CLIENTS || '{}'));

// Only call downstream of validateJWT and ensureUser. Client IDs alone never identify agents.
export function taskActor(req: Request, agents = registry, applications = clients) {
  const claims = req.auth?.payload;
  const unknown = { actorKind: 'UNVERIFIED' };
  if (
    !claims?.sub ||
    (claims.azp !== undefined && claims.client_id !== undefined && claims.azp !== claims.client_id)
  )
    return unknown;
  const clientId = claims.azp ?? claims.client_id;
  if (typeof clientId !== 'string' || !clientId) return unknown;
  if ('act' in claims) {
    const actor = z
      .object({ sub: z.string().min(1), iss: z.literal(authConfig.issuer).optional() })
      .safeParse(claims.act);
    if (!actor.success) return unknown;
    const agent = agents.find(
      (entry) => entry.clientId === clientId && entry.subject === actor.data.sub
    );
    return agent ? { actorKind: 'AGENT', agentId: agent.subject, agentName: agent.name } : unknown;
  }
  // An Auth0 public client identifies the registration used, never a verified actor.
  if (Object.prototype.hasOwnProperty.call(applications, clientId)) {
    return { actorKind: 'APPLICATION', clientId, clientName: applications[clientId] };
  }
  const direct = [
    process.env.AUTH0_WEB_CLIENT_ID,
    process.env.VITE_AUTH0_CLIENT_ID,
    process.env.AUTH0_MOBILE_CLIENT_ID,
  ];
  return direct.includes(clientId) && !agents.some((entry) => entry.clientId === clientId)
    ? { actorKind: 'USER' }
    : unknown;
}

type Operation =
  | 'Created'
  | 'Edited'
  | 'Completed'
  | 'Reopened'
  | 'Started'
  | 'Stopped'
  | 'Rescheduled'
  | 'Linked goal'
  | 'Unlinked goal'
  | 'Changed project';

export async function recordChange(
  tx: Prisma.TransactionClient,
  req: Request,
  userId: number,
  taskId: string,
  operation: Operation
) {
  await tx.taskChange.create({ data: { userId, taskId, operation, ...taskActor(req) } });
}
