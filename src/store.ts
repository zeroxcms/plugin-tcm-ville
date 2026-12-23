import { CmsApiError, CmsClient, type CmsPage } from '@lionrockjs/worker-cms-plugin';
import { advanceGame, createGameState, migrateGameState, type GameState } from './game-engine';
import type { ActingUser, PluginEnv } from './types';

const PAGE_TYPE = 'tcm_player';
const MAX_ATTEMPTS = 8;

const backoff = (attempt: number) => new Promise<void>((resolve) => {
  setTimeout(resolve, Math.round((2 ** attempt) * 4 * (0.5 + Math.random())));
});

function stateFromPage(page: CmsPage, now: number): GameState {
  const raw = page.lect.state;
  if (typeof raw !== 'string') return createGameState(now);
  try {
    return migrateGameState(JSON.parse(raw), now);
  } catch {
    return createGameState(now);
  }
}

function versionFromPage(page: CmsPage): number {
  const version = Number(page.lect.version);
  return Number.isSafeInteger(version) && version >= 0 ? version : 0;
}

async function findPlayerPage(cms: CmsClient, user: ActingUser): Promise<CmsPage | null> {
  const result = await cms.list(PAGE_TYPE, {
    pointer: { key: 'player', value: user.id },
    limit: 10,
  });
  return result.pages
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)[0] ?? null;
}

async function createPlayerPage(cms: CmsClient, user: ActingUser, now: number): Promise<CmsPage> {
  const displayName = user.name?.trim() || user.email?.trim() || `Player ${user.id}`;
  return cms.create({
    page_type: PAGE_TYPE,
    name: `TCM Ville — ${displayName}`,
    slug: `tcm-player-${user.id}`,
    lect: {
      _pointers: { player: user.id },
      player_id: user.id,
      state: JSON.stringify(createGameState(now)),
      version: 0,
    },
  });
}

async function loadPlayerPage(cms: CmsClient, user: ActingUser, now: number): Promise<CmsPage> {
  return await findPlayerPage(cms, user) ?? await createPlayerPage(cms, user, now);
}

function client(env: PluginEnv, user: ActingUser): CmsClient {
  return new CmsClient({
    cmsUrl: env.CMS_URL,
    pluginSecret: env.PLUGIN_SECRET,
    pluginId: 'tcm-ville',
    fetcher: (input, init) => {
      const headers = new Headers(init?.headers);
      if (user.token && headers.has('x-acting-user-id')) headers.set('x-acting-user-token', user.token);
      // Every call carries the plugin secret, so a redirect is never followed.
      return fetch(input, { ...init, headers, redirect: 'manual' });
    },
  });
}

export async function withFarm<T>(
  env: PluginEnv,
  user: ActingUser,
  mutate: (state: GameState, now: number) => T,
  versionAction: string,
): Promise<{ state: GameState; outcome: T; version: number }> {
  const cms = client(env, user);
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await backoff(attempt);
    const now = Date.now();
    const page = await loadPlayerPage(cms, user, now);
    const state = stateFromPage(page, now);
    const outcome = mutate(state, now);
    const version = versionFromPage(page) + 1;

    try {
      await cms.request('PUT', `/pages/${page.id}`, {
        actingUserId: user.id,
        body: {
          lect: { state: JSON.stringify(state), version },
          if_lect: page.lect,
          version_action: versionAction,
        },
      });
      return { state, outcome, version };
    } catch (error) {
      if (error instanceof CmsApiError && error.status === 409 && error.code === 'version_conflict') {
        lastError = error;
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('write conflict');
}

export function readFarm(env: PluginEnv, user: ActingUser) {
  return withFarm(env, user, (state, now) => advanceGame(state, now), 'tcm-ville.tick');
}

export function resetFarm(env: PluginEnv, user: ActingUser) {
  return withFarm(env, user, (state, now) => {
    const fresh = createGameState(now);
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, fresh);
    return { ok: true, msg: '已重新開墾' };
  }, 'tcm-ville.reset');
}
