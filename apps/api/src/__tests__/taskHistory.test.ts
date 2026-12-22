import type { Request } from 'express';
import { taskActor } from '../services/taskHistory';

const agents = [
  { clientId: 'broker', subject: 'agent-1', name: 'Atlas' },
  { clientId: 'broker', subject: 'agent-2', name: 'Nova' },
];
const resolve = (claims: object) =>
  taskActor(
    {
      auth: { payload: { sub: 'owner', ...claims } },
      headers: { 'x-agent-id': 'agent-1' },
      body: { actorKind: 'AGENT', agentName: 'Atlas', act: { sub: 'agent-1' } },
    } as unknown as Request,
    agents
  );

it.each(agents)('uses registered names for $subject under the same owner', (agent) => {
  expect(resolve({ client_id: 'broker', act: { sub: agent.subject, name: 'fake' } })).toEqual({
    actorKind: 'AGENT',
    agentId: agent.subject,
    agentName: agent.name,
  });
});

it.each([
  {},
  { azp: 'shared' },
  { azp: 'broker' },
  { azp: 'broker', act: { sub: 'unknown' } },
  { azp: 'other', act: { sub: 'agent-1' } },
  { azp: 'broker', client_id: 'other', act: { sub: 'agent-1' } },
  { azp: 'broker', act: { sub: 'agent-1', iss: 'foreign' } },
  { azp: 'broker', act: { act: { sub: 'agent-1' } } },
])('refuses spoofing and ambiguous claims %j', (claims) => {
  expect(resolve(claims)).toEqual({ actorKind: 'UNVERIFIED' });
});

it('distinguishes direct clients from unrecognized delegation', () => {
  const before = process.env.AUTH0_WEB_CLIENT_ID;
  try {
    process.env.AUTH0_WEB_CLIENT_ID = 'web';
    expect(resolve({ azp: 'web' }).actorKind).toBe('USER');
    expect(resolve({ azp: 'web', act: {} }).actorKind).toBe('UNVERIFIED');
  } finally {
    if (before === undefined) delete process.env.AUTH0_WEB_CLIENT_ID;
    else process.env.AUTH0_WEB_CLIENT_ID = before;
  }
});
