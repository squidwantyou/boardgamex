import { Link } from 'react-router-dom';
import type { EloLeaderboard } from '@bgx/protocol';

/** 大厅公开 Elo 榜单：每个游戏一张小卡，点击昵称进入玩家主页。 */
export function Leaderboards({ boards }: { boards: EloLeaderboard[] }) {
  if (!boards.length) return null;

  return (
    <section className="pv-leaders" aria-labelledby="pv-leaders-title">
      <div className="pv-leaders-head">
        <div>
          <p className="pv-label">Standings</p>
          <h2 id="pv-leaders-title">Elo 排行榜</h2>
        </div>
        <p className="pv-leaders-note">至少两名真人的结算对局才计分；组队、人机与中止不计。</p>
      </div>
      <div className="pv-leader-grid">
        {boards.map((board) => (
          <article
            key={board.gameId}
            className="pv-leader-card"
            aria-labelledby={`pv-leader-title-${board.gameId}`}
          >
            <div className="pv-leader-head">
              <h3 id={`pv-leader-title-${board.gameId}`}>{board.gameName}</h3>
              <span className="pv-leader-total">{board.total > 0 ? `${board.total} 人` : '暂无战绩'}</span>
            </div>
            {board.entries.length === 0 ? (
              <p className="pv-leader-empty">还没有结算的对局</p>
            ) : (
              <ol className="pv-leader-list">
                {board.entries.map((entry, index) => {
                  const record = `${entry.wins} 胜 ${entry.losses} 负 ${entry.draws} 和 · ${entry.games} 局`;
                  return (
                    <li key={entry.userId} className="pv-leader-row">
                      <span className="pv-leader-rank" aria-label={`第 ${index + 1} 名`}>
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <Link
                        to={`/p/${encodeURIComponent(entry.userId)}`}
                        className="pv-leader-name"
                        title={`查看 ${entry.name} 的主页`}
                      >
                        {entry.name}
                      </Link>
                      <span className="pv-leader-score" title={record}>
                        {entry.rating}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
