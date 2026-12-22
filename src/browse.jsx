// Choisir une vidéo sans copier de lien : un vrai navigateur dans l'appli (voir electron/web.cjs).
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { parseVideo } from './party.jsx';

const search = q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
const isUrl = t => /^https?:\/\/\S+$/i.test(t) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t);
const toUrl = t => (isUrl(t) ? (/^https?:/i.test(t) ? t : 'https://' + t) : search(t));

/** onPick({ id, t }) : la personne a choisi une vidéo. */
export function Browse({ query, covered, onPick, onClose, busy }) {
  const box = useRef();
  const list = useRef('');
  const done = useRef(false);
  const [text, setText] = useState(query || '');
  const [page, setPage] = useState({});
  const [found, setFound] = useState(null); // fichier vidéo repéré sur la page
  const [note, setNote] = useState('');
  const pick = useRef(); pick.current = film => { if (done.current) return; done.current = true; window.api.webClose(list.current); onPick(film); };

  useEffect(() => {
    const rect = () => { const b = box.current.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
    const off = window.api.onWeb((what, v) => {
      if (what === 'url') { setFound(null); setNote(''); const film = parseVideo(v.url); if (film) pick.current(film); }
      if (what === 'page') { setPage(v); if (!parseVideo(v.url)) list.current = v.url; }
      if (what === 'video') { setFound(v); setNote(''); }
      if (what === 'locked') setNote('Ce site garde sa vidéo pour lui. Ouvre-la dans ton navigateur, puis montre la fenêtre avec « Diffuser ».');
      if (what === 'fail') setNote('Cette page ne s’ouvre pas. Vérifie l’adresse ou ta connexion.');
    });
    window.api.webOpen(rect(), query ? toUrl(query) : '');
    const watch = new ResizeObserver(() => window.api.webMove(rect())); watch.observe(box.current);
    return () => { off(); watch.disconnect(); if (!done.current) window.api.webClose(list.current); };
  }, []);

  useEffect(() => { window.api.webShow(!covered); }, [covered]);

  const go = e => { e.preventDefault(); const t = text.trim(); if (!t) return; const film = parseVideo(t); if (film) pick.current(film); else { setNote(''); window.api.webGo(toUrl(t)); } };
  return (
    <section className="browse" aria-label="Choisir une vidéo">
      <header>
        {onClose && <button className="soft" onClick={onClose}>Revenir à la vidéo</button>}
        <button className="round small" onClick={() => window.api.webGo('back')} disabled={!page.back} aria-label="Page précédente"><Icon name="back" size={18} /></button>
        <button className="round small" onClick={() => window.api.webGo('forward')} disabled={!page.forward} aria-label="Page suivante"><Icon name="next" size={18} /></button>
        <form className="field" onSubmit={go}><input value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()} placeholder="Chercher sur YouTube, ou coller une adresse" aria-label="Chercher sur YouTube, ou coller une adresse" autoComplete="off" spellCheck={false} /><button className="soft">Chercher</button></form>
        {page.url && !/youtube\.com/.test(page.url) && <button className="soft" onClick={() => window.api.webGo('https://www.youtube.com/')}>YouTube</button>}
      </header>
      {found ? <p className="found"><span>Vidéo trouvée : <b>{found.title || 'sans titre'}</b></span><button className="go" onClick={() => pick.current({ id: found.url, t: 0 })}>La regarder ensemble</button></p>
        : <p className="found quiet">{busy ? 'Connexion…' : note || 'Clique sur une vidéo : elle se lance pour tout le monde.'}</p>}
      <div className="web" ref={box} />
    </section>
  );
}
