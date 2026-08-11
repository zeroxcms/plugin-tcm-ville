import { gameActionNames } from './game-engine';
import type { ActionInput } from './types';

const toIndex = (value: unknown): number | undefined => (
  Number.isInteger(value) && Number(value) >= 0 && Number(value) < 1000
    ? Number(value)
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
    },
  };
}
