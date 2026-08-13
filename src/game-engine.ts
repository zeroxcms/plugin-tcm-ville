// The simulation is deliberately shared byte-for-byte with the browser. It is
// plain JavaScript, so the Worker wrapper supplies the narrow TypeScript shape.
// @ts-expect-error Runtime JavaScript module copied from the original game.
import { ACTION_NAMES, advance, apply, createState, migrate } from '../public/shared/engine.js';
import type { ActionInput } from './types';

export interface GameState extends Record<string, unknown> {
  gold: number;
  xp: number;
}

export interface GameResult {
  ok: boolean;
  msg?: string;
  [key: string]: unknown;
}

export const gameActionNames = ACTION_NAMES as string[];
export const advanceGame = advance as (state: GameState, now: number) => Record<string, unknown>;
export const applyGameAction = apply as (state: GameState, action: Record<string, unknown>, now: number) => GameResult;
export const createGameState = createState as (now: number) => GameState;
export const migrateGameState = migrate as (state: unknown, now: number) => GameState;

/** Apply a request batch in order against one authoritative farm snapshot. */
export function applyGameActions(state: GameState, actions: ActionInput[], now: number) {
  const events = advanceGame(state, now);
  const results = actions.map((action) => applyGameAction(state, action, now));
  return { events, results };
}
