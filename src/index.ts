import {
  adminView,
  handleTenantEnroll,
  handleTenantRevoke,
  parseCmsUser,
  requireTenant,
  serveViewAsset,
  tenantClientEnv,
} from '@lionrockjs/worker-cms-plugin';
import MANIFEST from './manifest.json';
import { parseActions } from './actions';
import { applyGameActions } from './game-engine';
import { readFarm, resetFarm, withFarm } from './store';
import type { ActingUser, PluginEnv } from './types';

const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, {
  ...init,
  headers: { 'cache-control': 'no-store', ...(init.headers ?? {}) },
});

/** The host sends a signed-in user's name and email as `***`, which names nobody. */
const shown = (value: string | undefined) => value?.includes('***') ? undefined : value;

function actingToken(header: string | null): string | undefined {
  try {
    const { acting_token: token } = JSON.parse(header ?? '{}') as { acting_token?: unknown };
    return typeof token === 'string' ? token : undefined;
  } catch {
    return undefined;
  }
}

function actingUser(request: Request): ActingUser | Response {
  const header = request.headers.get('x-cms-user');
  const parsed = parseCmsUser(header);
  if (!parsed.id) return json({ ok: false, msg: 'Authentication required' }, { status: 401 });
  return { id: parsed.id, token: actingToken(header), email: shown(parsed.email), name: shown(parsed.name), role: parsed.role };
}

async function gameAsset(request: Request, env: PluginEnv, path: string): Promise<Response> {
  const assetPath = path.slice('/__plugin/admin/game'.length) || '/';
  if (!assetPath.startsWith('/') || assetPath.includes('..')) return new Response('not found', { status: 404 });
  const url = new URL(request.url);
  url.pathname = assetPath === '/' ? '/index.html' : assetPath;
  return env.GAME.fetch(new Request(url, request));
}

async function api(request: Request, env: PluginEnv, path: string): Promise<Response> {
  const user = actingUser(request);
  if (user instanceof Response) return user;

  try {
    if (path === '/__plugin/admin/api/state' && request.method === 'GET') {
      const { state, outcome, version } = await readFarm(env, user);
      return json({ ok: true, playerId: user.id, state, events: outcome, version, serverNow: Date.now() });
    }

    if (path === '/__plugin/admin/api/action' && request.method === 'POST') {
      const parsed = parseActions(await request.json().catch(() => null));
      if (!parsed.actions) return json({ ok: false, msg: parsed.error }, { status: 400 });
      const actions = parsed.actions;
      const { state, outcome, version } = await withFarm(env, user, (farm, now) => {
        return applyGameActions(farm, actions, now);
      }, actions.length === 1 ? `tcm-ville.${actions[0].type}` : 'tcm-ville.batch');
      const results = outcome.results;
      return json({
        ok: true,
        playerId: user.id,
        state,
        // Keep `result` for older clients; new clients use the per-action list
        // so a batch can report a rejection without losing its position.
        result: results[results.length - 1],
        results,
        events: outcome.events,
        version,
        serverNow: Date.now(),
      });
    }

    if (path === '/__plugin/admin/api/reset' && request.method === 'POST') {
      const { state, outcome, version } = await resetFarm(env, user);
      return json({ ok: true, playerId: user.id, state, result: outcome, version, serverNow: Date.now() });
    }

    return json({ ok: false, msg: 'Not found' }, { status: 404 });
  } catch (error) {
    console.error(JSON.stringify({
      message: 'TCM Ville API request failed',
      path,
      error: error instanceof Error ? error.message : String(error),
    }));
    const conflict = error instanceof Error && /conflict/i.test(error.message);
    return json(
      { ok: false, msg: conflict ? '有另一個請求正在處理，請再試一次' : '伺服器出錯了' },
      { status: conflict ? 409 : 500 },
    );
  }
}

export default {
  async fetch(request: Request, baseEnv: PluginEnv): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/__plugin/tenants/enroll') {
      return handleTenantEnroll(request, baseEnv, { pluginId: MANIFEST.id });
    }
    if (path === '/__plugin/tenants/revoke') return handleTenantRevoke(request, baseEnv);

    if (path === '/__plugin/manifest') {
      return Response.json({
        ...MANIFEST,
        ...(baseEnv.CF_VERSION_METADATA ? { workerVersion: baseEnv.CF_VERSION_METADATA } : {}),
      });
    }

    if (path.startsWith('/assets/')) return serveViewAsset(baseEnv.GAME, path);

    if (!path.startsWith('/__plugin/admin')) return new Response('not found', { status: 404 });
    const tenant = await requireTenant(request, baseEnv);
    if (tenant instanceof Response) return tenant;
    const env = tenantClientEnv(baseEnv, tenant) as PluginEnv;

    if (path === '/__plugin/admin' || path === '/__plugin/admin/') {
      const user = actingUser(request);
      if (user instanceof Response) return user;
      return adminView(env.GAME, 'TCM Ville', 'game', { playerName: user.name ?? user.email ?? `Player ${user.id}` });
    }
    if (path.startsWith('/__plugin/admin/views/')) {
      return serveViewAsset(env.GAME, `/${path.slice('/__plugin/admin/views/'.length)}`);
    }
    if (path.startsWith('/__plugin/admin/game/')) return gameAsset(request, env, path);
    if (path.startsWith('/__plugin/admin/api/')) return api(request, env, path);

    return new Response('not found', { status: 404 });
  },
} satisfies ExportedHandler<PluginEnv>;
