import { X } from 'lucide-react';
import type { SeasonsGameView, SeasonsPlayerScore } from '@bgx/protocol/games/seasons';
import { useDialog } from '../../hooks/useDialog';

const SEAT_COLORS = ['#72520c', '#155d87', '#26652d', '#963620'];

function rankOf(all: SeasonsPlayerScore[], score: SeasonsPlayerScore) {
  return 1 + all.filter((other) => other.score > score.score ||
    (other.score === score.score && other.cardsInPlay > score.cardsInPlay)).length;
}

export function FinalScoreDialog({ game, mySeat, nameOf, onClose }: {
  game: SeasonsGameView;
  mySeat: number | null;
  nameOf: (seat: number) => string;
  onClose: () => void;
}) {
  const ref = useDialog(onClose);
  const result = game.result;
  if (!result) return null;
  const sorted = [...result.players].sort((a, b) =>
    b.score - a.score || b.cardsInPlay - a.cardsInPlay || a.seat - b.seat);

  return <div className="ss-modal-backdrop" onClick={onClose}>
    <div ref={ref} className="ss-final-dialog" role="dialog" aria-modal="true"
      aria-labelledby="ss-final-title" onClick={(event) => event.stopPropagation()}>
      <header>
        <div>
          <h2 id="ss-final-title">终局结算</h2>
          <p>{result.draw ? '平局' : result.winner === null ? '对局结束' : `${nameOf(result.winner)} 获胜`}</p>
        </div>
        <button type="button" title="关闭终局结算" aria-label="关闭终局结算" onClick={onClose}><X size={20} /></button>
      </header>
      <div className="ss-final-scroll" tabIndex={0}>
        <table className="ss-final-table">
          <thead><tr>
            <th scope="col">玩家</th>
            <th scope="col">第3年结束<br />时的分数</th>
            <th scope="col">卡牌：<br />原始得分</th>
            <th scope="col">卡牌：<br />终局效果</th>
            <th scope="col">特权行动</th>
            <th scope="col">手牌</th>
            <th scope="col" title="本局未启用能力片">能力片</th>
            <th scope="col">最终分数</th>
          </tr></thead>
          <tbody>{sorted.map((score) => <tr key={score.seat}
            className={`ss-result-row${score.seat === result.winner && !result.draw ? ' ss-result-first' : ''}${score.seat === mySeat ? ' ss-result-me' : ''}`}>
            <th scope="row">
              <span className="ss-result-rank" aria-label={`第 ${rankOf(result.players, score)} 名`}>{rankOf(result.players, score)}</span>
              <span className="ss-result-seat" style={{ color: SEAT_COLORS[score.seat % SEAT_COLORS.length] }}>
                {nameOf(score.seat)}
              </span>
            </th>
            <td data-score="crystals">{score.crystals}</td>
            <td data-score="cards">{score.cardPoints}</td>
            <td data-score="effects">{score.effectPoints}</td>
            <td data-score="badges">{-score.badgePenalty || 0}</td>
            <td data-score="hand">{-score.handPenalty || 0}</td>
            <td data-score="ability">0</td>
            <td data-score="total"><strong>{score.score}</strong></td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  </div>;
}
