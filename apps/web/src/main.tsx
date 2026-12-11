import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import './styles/theme.css';
import './styles.css';
import './styles/waiting-paper.css';
import './styles/profile.css';
import './styles/friends.css';
import './styles/chat-drawer.css';
import './styles/chat-compose.css';
import './styles/theme-ji.css';

const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

const container = document.getElementById('root');
if (!container) throw new Error('missing #root');

createRoot(container).render(
  <StrictMode>
    <BrowserRouter basename={basename}>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
