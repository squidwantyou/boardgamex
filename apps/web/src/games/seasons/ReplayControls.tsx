import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, History, X } from 'lucide-react';
import type { MatchReplay } from '@bgx/protocol';
import type { SeasonsGameView } from '@bgx/protocol/games/seasons';
import type { StartedMatchView } from '../types';
import { api, errorMessage } from '../../lib/api';

export function useSeasonsReplay(view: StartedMatchView<SeasonsGameView>, mySeat: number | null) {
  const [active, setActive] = useState(false);
  const [frame, setFrame] = useState<MatchReplay<SeasonsGameView> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  useEffect(() => {
    request.current++;
    setActive(false);
    setFrame(null);
    setBusy(false);
    setError('');
    return () => { request.current++; };
  }, [view.matchId]);
  const load = async (step: number, seat: number) => {
    const id = ++request.current;
    setBusy(true);
    setError('');
    try {
      const next = await api.replay<SeasonsGameView>(view.matchId, step, seat);
      if (id === request.current) setFrame(next);
    } catch (cause) {
      if (id === request.current) setError(errorMessage(cause));
    } finally {
      if (id === request.current) setBusy(false);
    }
  };
  const exit = () => { request.current++; setActive(false); setBusy(false); setError(''); setFrame(null); };
  const seat = frame?.view.you.seat ?? mySeat ?? 0;
  const controls = view.status === 'finished' && !view.aborted ? <div className="ss-replay-bar" aria-label="对局回放">
    {!active ? <button type="button" className="ss-op-action" onClick={() => {
      setActive(true); void load(0, mySeat ?? 0);
    }}><History size={16} />回放</button> : <>
      <button type="button" className="ss-op-action ss-icon-button" aria-label="上一步" title="上一步"
        disabled={busy || !frame || frame.step === 0} onClick={() => void load(frame!.step - 1, seat)}>
        <ArrowLeft size={18} /></button>
      <button type="button" className="ss-op-action ss-icon-button" aria-label="下一步" title="下一步"
        disabled={busy || !frame || frame.step + 1 >= frame.totalSteps} onClick={() => void load(frame!.step + 1, seat)}>
        <ArrowRight size={18} /></button>
      <select aria-label="跳转回合" disabled={busy || !frame} value={frame?.currentRound ?? 0}
        onChange={(event) => void load(Number(event.target.value) === 0 ? 0 :
          frame!.rounds.find((round) => round.round === Number(event.target.value))!.step, seat)}>
        <option value={0}>轮抽与组牌</option>
        {frame?.rounds.map((round) => <option key={round.round} value={round.round}>
          第{round.round}回合（第{round.year}年{round.month}月）</option>)}
      </select>
      <select aria-label="回放视角" disabled={busy} value={seat}
        onChange={(event) => void load(frame?.step ?? 0, Number(event.target.value))}>
        {view.players.map((player) => <option key={player.seat} value={player.seat}>{player.name}</option>)}
      </select>
      <span className="ss-replay-position" aria-live="polite">{busy ? '加载中' : frame ? `${frame.step + 1} / ${frame.totalSteps}` : '回放'}</span>
      <button type="button" className="ss-op-action ss-icon-button" aria-label="退出回放" title="退出回放" onClick={exit}><X size={16} /></button>
      {error && <span role="alert" className="ss-replay-error">{error}
        <button type="button" className="ss-op-action" onClick={() => void load(frame?.step ?? 0, seat)}>重试</button></span>}
    </>}
  </div> : null;
  return { view: active && frame ? frame.view : view, mySeat: active && frame ? frame.view.you.seat : mySeat,
    active, controls };
}
