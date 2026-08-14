import { gameActionNames } from './game-engine';
import type { ActionInput } from './types';

export const MAX_ACTIONS_PER_BATCH = 500;

// Mirrors MAX_SEED_PLAN in the shared rules. The engine caps the plan again
// when it stores it; this stops an oversized array being parsed at all.
export const MAX_SEED_PLAN = 100;

const toIndex = (value: unknown): number | undefined => (
  Number.isInteger(value) && Number(value) >= 0 && Number(value) < 1000
    ? Number(value)
    : undefined
);

const toPlan = (value: unknown): string[] | undefined => (
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string').slice(0, MAX_SEED_PLAN)
    : undefined
);

export function parseAction(value: unknown): { action?: ActionInput; error?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: '請求格式不正確' };
  const body = value as Record<string, unknown>;
  if (typeof body.type !== 'string') return { error: '缺少 action type' };
  if (!gameActionNames.includes(body.type)) return { error: `未知動作 ${body.type}` };

  return {
    action: {
      type: body.type,
      plot: toIndex(body.plot),
      herbId: typeof body.herbId === 'string' ? body.herbId : undefined,
      formulaId: body.formulaId === null ? null : typeof body.formulaId === 'string' ? body.formulaId : undefined,
      index: toIndex(body.index),
      qty: typeof body.qty === 'number' && Number.isFinite(body.qty)
        ? Math.max(1, Math.floor(body.qty))
        : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      plan: toPlan(body.plan),
    },
  };
}

/**
 * Accept the legacy one-action body as well as the throttled client's batch
 * envelope. Keeping the single-action form makes rolling deploys harmless.
 */
export function parseActions(value: unknown): { actions?: ActionInput[]; error?: string } {
  if (value && typeof value === 'object' && !Array.isArray(value)
    && 'actions' in value) {
    const body = value as Record<string, unknown>;
    if (!Array.isArray(body.actions) || body.actions.length === 0) {
      return { error: '批次至少要有一個動作' };
    }
    if (body.actions.length > MAX_ACTIONS_PER_BATCH) {
      return { error: `批次最多 ${MAX_ACTIONS_PER_BATCH} 個動作` };
    }

    const actions: ActionInput[] = [];
    for (let i = 0; i < body.actions.length; i += 1) {
      const parsed = parseAction(body.actions[i]);
      if (!parsed.action) {
        return { error: `第 ${i + 1} 個動作無效：${parsed.error}` };
      }
      actions.push(parsed.action);
    }
    return { actions };
  }

  const parsed = parseAction(value);
  return parsed.action ? { actions: [parsed.action] } : { error: parsed.error };
}
