import { lazy, Suspense } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Header } from './components/Header';
import { NoticeWatcher } from './components/NoticeWatcher';
import { Preview } from './pages/Preview';

// 2026-12-26 B44：只有大厅首屏立即用到的页面同步进主包，其余路由按需加载。
// 以前 App.tsx 静态 import 所有页面，首页也会下载对局页（55KB）、赛事页（26KB）等。
const MatchPage = lazy(() => import('./pages/MatchPage').then((mod) => ({ default: mod.MatchPage })));
const ReplayPage = lazy(() => import('./pages/ReplayPage').then((mod) => ({ default: mod.ReplayPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((mod) => ({ default: mod.ProfilePage })));
const FriendsPage = lazy(() => import('./pages/FriendsPage').then((mod) => ({ default: mod.FriendsPage })));
const LeaderboardsPage = lazy(() =>
  import('./pages/LeaderboardsPage').then((mod) => ({ default: mod.LeaderboardsPage })),
);
const TournamentsPage = lazy(() =>
  import('./pages/TournamentsPage').then((mod) => ({ default: mod.TournamentsPage })),
);
const TournamentPage = lazy(() =>
  import('./pages/TournamentPage').then((mod) => ({ default: mod.TournamentPage })),
);

function RouteFallback() {
  return (
    <div className="page">
      <p className="muted" role="status" aria-live="polite" style={{ padding: '4rem 1rem', textAlign: 'center' }}>
        正在加载…
      </p>
    </div>
  );
}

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
      <Suspense fallback={<RouteFallback />}>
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
      </Suspense>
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
      <NoticeWatcher />
    </div>
  );
}
