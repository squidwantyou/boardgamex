import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { EloLeaderboard } from '@bgx/protocol';
import { Leaderboards } from '../components/Leaderboards';
import { api, errorMessage } from '../lib/api';
import { usePageMeta } from '../hooks/usePageMeta';
import '../styles/preview.css';
import '../styles/leaderboards.css';

/** 独立榜单页：大厅只留一个低调的入口，这里展示每个游戏的全部玩家。 */
export function LeaderboardsPage() {
  usePageMeta('Elo 排行榜 · BGX', 'BGX 各游戏公开 Elo 排行榜，按游戏查看全部玩家。');
  const [boards, setBoards] = useState<EloLeaderboard[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api
      .leaderboards(500)
      .then((res) => {
        if (alive) setBoards(res.boards);
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="page leaderboard-page">
      <Link to="/" className="back-link">
        ← 回到大厅
      </Link>
      {error ? (
        <div className="notice-card">
          <p className="eyebrow">Elo 排行榜</p>
          <h1>暂时看不到榜单</h1>
          <p className="muted">{error}</p>
          <Link to="/" className="btn btn-primary">
            回到大厅
          </Link>
        </div>
      ) : !boards ? (
        <div className="notice-card">
          <p className="eyebrow">Elo 排行榜</p>
          <p className="muted">正在读取榜单…</p>
        </div>
      ) : boards.length === 0 ? (
        <div className="notice-card">
          <p className="eyebrow">Elo 排行榜</p>
          <h1>还没有结算的对局</h1>
          <p className="muted">至少两名真人的结算对局才计分。</p>
          <Link to="/" className="btn btn-primary">
            去开一局
          </Link>
        </div>
      ) : (
        <div className="pv leaderboard-pv">
          <Leaderboards boards={boards} />
        </div>
      )}
    </div>
  );
}
