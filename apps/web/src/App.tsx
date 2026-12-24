import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Header } from './components/Header';
import { Preview } from './pages/Preview';
import { MatchPage } from './pages/MatchPage';
import { ProfilePage } from './pages/ProfilePage';
import { FriendsPage } from './pages/FriendsPage';
import { LeaderboardsPage } from './pages/LeaderboardsPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { TournamentPage } from './pages/TournamentPage';
import { ReplayPage } from './pages/ReplayPage';

function NotFound() {
  return (
    <div className="page">
      <div className="notice-card">
        <p className="eyebrow">404</p>
        <h1>走错地方了</h1>
        <p className="muted">这个页面不存在，回大厅开一局吧。</p>
        <Link to="/" className="btn btn-primary">
          回到大厅
        </Link>
      </div>
    </div>
  );
}

export function App() {
  const location = useLocation();
  // 新版大厅（/）与 /preview 共用一套独立皮肤：不套框架的 Header 与页脚。
  const bare = location.pathname.startsWith('/preview') || location.pathname === '/';
  return (
    <div className={bare ? 'app app-bare' : 'app'}>
      {!bare && <Header />}
      <Routes>
        <Route path="/" element={<Preview />} />
        <Route path="/m/:matchId" element={<MatchPage />} />
        <Route path="/m/:matchId/replay" element={<ReplayPage />} />
        <Route path="/p/:userId" element={<ProfilePage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/leaderboards" element={<LeaderboardsPage />} />
        <Route path="/tournaments" element={<TournamentsPage />} />
        <Route path="/t/:id" element={<TournamentPage />} />
        <Route path="/preview" element={<Preview />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      {!bare && (
        <footer className="site-footer">
        <span>BGX · 单服务器部署</span>
        <span className="footer-dot" aria-hidden>
          ·
        </span>
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
          京ICP备2025114848号-1
        </a>
        </footer>
      )}
    </div>
  );
}
