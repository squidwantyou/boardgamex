import type { SeasonsAction } from '@bgx/protocol/games/seasons';
import type { SeasonsState } from '../engine.js';
import type { ReduceResult } from '../../types.js';

export function canUndo(state: SeasonsState, seat: number | null): boolean {
  return seat !== null && state.phase === 'play' && state.turnOwner === seat &&
    state.undo?.seat === seat && state.undo.frames.length > 0;
}

/** Learning unknown draw/discard information permanently closes the old history. */
export function reduceWithUndo(
  state: SeasonsState,
  seat: number,
  action: SeasonsAction,
  reduce: () => ReduceResult<SeasonsState>,
): ReduceResult<SeasonsState> {
  if (action.type === 'undo') {
    if (!canUndo(state, seat)) return { ok: false, code: 'undo_unavailable', message: '当前没有可撤回的主动操作' };
    const frames = state.undo!.frames;
    const restored = structuredClone(frames[frames.length - 1]!);
    return { ok: true, state: { ...restored, actionSeq: state.actionSeq + 1,
      undo: { seat, frames: frames.slice(0, -1) } },
      events: [{ type: 'undo', seat, restoredActionSeq: restored.actionSeq }] };
  }
  const result = reduce();
  if (!result.ok) return result;
  const next = result.state;
  const { undo: _history, ...bare } = next;
  const newPending = [next.pendingChoice, ...next.pendingQueue].filter(Boolean);
  const hiddenIds = new Set([...state.deck, ...state.discard].map((card) => card.u));
  const newlyShown = (next.pendingCards ?? []).some((card) => hiddenIds.has(card.u)) ||
    next.players.some((player) => player.hand.some((card) => hiddenIds.has(card.u))) || newPending.some((pending) =>
    [...(pending!.cards ?? []), ...(Array.isArray(pending!.options.cards) ? pending!.options.cards : []),
      ...(pending!.options.card ? [pending!.options.card] : [])]
      .some((card) => card && typeof card === 'object' && 'u' in card && hiddenIds.has(Number(card.u))));
  const barrier = next.phase !== 'play' || state.turnOwner !== seat || next.turnOwner !== seat ||
    state.month !== next.month || action.type === 'end-turn' ||
    (next.drawCount ?? 0) !== (state.drawCount ?? 0) ||
    newlyShown || next.log.slice(state.log.length).some((entry) => entry.msg.includes('展示手牌')) ||
    (state.pendingChoice && state.pendingChoice.choosingSeat !== seat);
  if (barrier) return { ...result, state: bare };
  const frames = state.undo?.seat === seat ? state.undo.frames : [];
  const active = !state.pendingChoice &&
    ['summon', 'summon-otus', 'activate', 'transmute', 'transmute-batch', 'use-badge'].includes(action.type);
  if (!active) return { ...result, state: { ...bare, ...(frames.length ? { undo: { seat, frames } } : {}) } };
  const { undo: _oldHistory, ...snapshot } = state;
  return { ...result, state: { ...bare, undo: { seat, frames: [...frames, structuredClone(snapshot)] } } };
}
