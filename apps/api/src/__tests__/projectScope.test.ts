import type { Request, Response } from 'express';
import { projectScope } from '../routes/projects';

describe('project permissions', () => {
  const previous = process.env.AUTH0_WEB_CLIENT_ID;
  beforeEach(() => {
    process.env.AUTH0_WEB_CLIENT_ID = 'web-test';
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.AUTH0_WEB_CLIENT_ID;
    else process.env.AUTH0_WEB_CLIENT_ID = previous;
  });
  function check(client: string, scope: string, required: string) {
    const req = { auth: { payload: { azp: client, scope } } } as unknown as Request;
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;
    const next = jest.fn();
    projectScope(required)(req, res, next);
    return { res, next };
  }
  it('allows the established web client but requires exact project scope elsewhere', () => {
    expect(check('web-test', '', 'read:projects').next).toHaveBeenCalled();
    expect(check('mcp', 'read:goals', 'read:projects').res.status).toHaveBeenCalledWith(403);
    expect(check('mcp', 'read:projects', 'read:projects').next).toHaveBeenCalled();
    expect(check('mcp', 'read:projects', 'write:projects').res.status).toHaveBeenCalledWith(403);
    expect(check('mcp', 'read:projects write:projects', 'write:projects').next).toHaveBeenCalled();
  });
});
