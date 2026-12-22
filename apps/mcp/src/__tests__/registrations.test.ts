import { getProfileConfig } from '../config';

const original = process.env;
beforeEach(() => {
  process.env = { ...original };
  delete process.env.GOAL_TRACKER_DELEGATED_TOKEN;
  delete process.env.GOAL_TRACKER_MCP_CLIENT_ID;
});
afterEach(() => {
  process.env = original;
});

it('keeps separate credentials and refresh locks for four registrations and the legacy login', () => {
  const legacy = getProfileConfig('production');
  expect(legacy.credentialsPath).toMatch(/auth-production[.]json$/);
  const paths = new Set([legacy.credentialsPath, legacy.lockPath]);
  for (const id of ['first', 'FIRST', 'third', 'fourth']) {
    process.env.GOAL_TRACKER_MCP_CLIENT_ID = id;
    const profile = getProfileConfig('production');
    expect(profile.auth0ClientId).toBe(id);
    paths.add(profile.credentialsPath);
    paths.add(profile.lockPath);
    expect(getProfileConfig('production').credentialsPath).toBe(profile.credentialsPath);
  }
  expect(paths.size).toBe(10);
});

it('fails closed for empty, malformed or conflicting registration settings', () => {
  for (const value of ['', '../other', ' ']) {
    process.env.GOAL_TRACKER_MCP_CLIENT_ID = value;
    expect(() => getProfileConfig('production')).toThrow('Invalid GOAL_TRACKER_MCP_CLIENT_ID');
  }
  process.env.GOAL_TRACKER_MCP_CLIENT_ID = 'first';
  expect(() => getProfileConfig('development')).toThrow('production device login');
  process.env.GOAL_TRACKER_DELEGATED_TOKEN = 'fixture';
  expect(() => getProfileConfig('production')).toThrow('production device login');
});
