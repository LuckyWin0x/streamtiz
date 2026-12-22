// Page web des amis : un pseudo, un clic, et on regarde.
import { createRoot } from 'react-dom/client';
import { WatchMode } from './App.jsx';
import { ToastProvider } from './ui.jsx';
import '@fontsource-variable/gabarito';
import '@fontsource-variable/figtree';
import './styles.css';

const getCode = async pseudo => {
  const r = await fetch('join', { method: 'POST', body: JSON.stringify({ pseudo }) }).catch(() => null);
  if (!r?.ok) throw new Error('Ce stream est terminé, ou le lien a changé. Demande un nouveau lien à ton ami.');
  return r.text();
};

createRoot(document.getElementById('root')).render(
  <ToastProvider><div className="web"><WatchMode getCode={getCode} /></div></ToastProvider>,
);
