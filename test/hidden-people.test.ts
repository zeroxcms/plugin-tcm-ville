import { afterEach, expect, it, vi } from 'vitest';
import worker from '../src/index';
import type { PluginEnv } from '../src/types';

const plugin = worker as unknown as { fetch(request: Request, env: PluginEnv): Promise<Response> };
const env = { CMS_URL: 'https://cms.test', PLUGIN_SECRET: 's' } as PluginEnv;
const get = (path: string) => new Request(`https://plugin.test/__plugin/admin${path}`, {
  headers: { 'x-plugin-secret': 's', 'x-cms-user': '{"id":"7","name":"***","email":"***","role":"viewer","acting_token":"signed"}' },
});

afterEach(() => vi.unstubAllGlobals());

it('calls a player by number, since the CMS sends no real name, and proves who saves', async () => {
  const calls: Array<{ method: string; body: any; headers: Headers; redirect?: string }> = [];
  vi.stubGlobal('fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: init?.method ?? 'GET', body, headers: new Headers(init?.headers), redirect: init?.redirect });
    return Response.json(init?.method === 'GET' ? { pages: [], total: 0 } : { page: { id: 1, lect: {}, ...body } });
  });
  expect(await (await plugin.fetch(get(''), env)).json()).toMatchObject({ playerName: 'Player 7' });
  expect((await plugin.fetch(get('/api/state'), env)).status).toBe(200);
  expect(calls.find(({ method }) => method === 'POST')?.body.name).toBe('TCM Ville — Player 7');
  const saved = calls.find(({ method }) => method === 'PUT')!;
  expect([saved.headers.get('x-acting-user-id'), saved.headers.get('x-acting-user-token')]).toEqual(['7', 'signed']);
  for (const { redirect } of calls) expect(redirect).toBe('manual');
});
