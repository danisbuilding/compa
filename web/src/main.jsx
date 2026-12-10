import { createRoot } from 'react-dom/client';
import { LangProvider } from './i18n.jsx';
import { MoneyProvider } from './money.jsx';
import { useEffect } from 'react';
import { useLocation } from './lib.jsx';
import { countView, watchVitals } from './gossip.js';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import SellerApp from './pages/seller/SellerApp.jsx';
import Print from './pages/seller/Print.jsx';
import Sale from './pages/Sale.jsx';
import Request from './pages/Request.jsx';
import Privacy, { Terms } from './pages/Privacy.jsx';
import './styles.css';

function App() {
  const { path } = useLocation();
  useEffect(() => countView(path), [path]);
  let m;
  if (path === '/seller/login') return <Login />;
  if (path === '/seller/print') return <Print />;
  if (path.startsWith('/seller')) return <SellerApp path={path} />;
  if ((m = path.match(/^\/s\/([a-z0-9-]+)\/?$/))) return <Sale slug={m[1]} />;
  if ((m = path.match(/^\/r\/([A-Za-z0-9_-]+)\/?$/))) return <Request token={m[1]} />;
  if (path === '/privacidad' || path === '/privacy') return <Privacy />;
  if (path === '/terminos' || path === '/terms') return <Terms />;
  return <Home />;
}

watchVitals();
createRoot(document.getElementById('root')).render(
  <LangProvider>
    <MoneyProvider>
      <App />
    </MoneyProvider>
  </LangProvider>
);
