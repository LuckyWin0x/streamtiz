// Choisir une vidéo sans copier de lien : un vrai navigateur dans l'appli (voir electron/web.cjs).
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { parseVideo } from './party.jsx';

/* Où chercher : YouTube, ou tout Internet. Le choix est retenu. */
export const PLACES = {
  youtube: { label: 'YouTube', hint: 'Chercher sur YouTube', home: 'https://www.youtube.com/', search: 'https://www.youtube.com/results?search_query=' },
  web: { label: 'Internet', hint: 'Chercher sur Internet', home: 'https://duckduckgo.com/', search: 'https://duckduckgo.com/?q=' },
};
const last = { youtube: PLACES.youtube.home, web: PLACES.web.home }; // la page à retrouver dans chacun
const placeOf = url => { try { return /(^|\.)youtube\.com$/.test(new URL(url).hostname) ? 'youtube' : 'web'; } catch { return 'web'; } };
export const savedPlace = () => (localStorage.getItem('chercherOu') === 'web' ? 'web' : 'youtube');
export const PlaceChoice = ({ place, onChange, disabled }) => (
  <div className="seg place" role="group" aria-label="Où chercher la vidéo">
    {Object.entries(PLACES).map(([k, p]) => <button key={k} type="button" className={place === k ? 'on' : ''} aria-pressed={place === k} disabled={disabled} onClick={() => { localStorage.setItem('chercherOu', k); onChange(k); }}>{p.label}</button>)}
  </div>
);

const isUrl = t => /^https?:\/\/\S+$/i.test(t) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t);
const toUrl = (t, place) => (isUrl(t) ? (/^https?:/i.test(t) ? t : 'https://' + t) : PLACES[place].search + encodeURIComponent(t));

/** onPick({ id, t }) : la personne a choisi une vidéo. */
export function Browse({ query, covered, onPick, onClose, onShow, busy }) {
  const box = useRef();
  const list = useRef('');
  const done = useRef(false);
  const [text, setText] = useState(query || '');
  const [place, setPlace] = useState(savedPlace);
  const [page, setPage] = useState({});
  const [found, setFound] = useState([]); // vidéos repérées sur la page : { id, title }
  const [locked, setLocked] = useState(false); // il y en a une, mais le site la garde pour lui
  const [note, setNote] = useState('');
  const [ad, setAd] = useState(null); // autre site que la page voulait ouvrir
  const pick = useRef(); pick.current = film => { if (done.current) return; done.current = true; window.api.webClose(list.current); onPick(film); };

  useEffect(() => {
    const rect = () => { const b = box.current.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
    const off = window.api.onWeb((what, v) => {
      if (what === 'blocked') setAd(v);
      if (what === 'url') { setFound([]); setLocked(false); setNote(''); setAd(null); const film = parseVideo(v.url); if (film) pick.current(film); }
      if (what === 'page') { setPage(v); if (!parseVideo(v.url)) { const k = placeOf(v.url); list.current = last[k] = v.url; setPlace(k); } }
      if (what === 'videos') { setFound(v.list); setLocked(v.locked); if (v.list.length) setAd(null); }
      if (what === 'fail') setNote('Cette page ne s’ouvre pas. Vérifie l’adresse ou ta connexion.');
    });
    window.api.webOpen(rect(), query ? toUrl(query, place) : last[place]);
    const watch = new ResizeObserver(() => window.api.webMove(rect())); watch.observe(box.current);
    return () => { off(); watch.disconnect(); if (!done.current) window.api.webClose(list.current); };
  }, []);

  useEffect(() => { window.api.webShow(!covered); }, [covered]);

  const go = e => { e.preventDefault(); const t = text.trim(); if (!t) return; const film = parseVideo(t); if (film) pick.current(film); else { setNote(''); window.api.webGo(toUrl(t, place)); } };
  const move = k => { if (k === place) { setNote(''); setText(''); window.api.webGo(last[k] = PLACES[k].home); return; } setPlace(k); setNote(''); setFound([]); window.api.webGo(text.trim() && !isUrl(text.trim()) ? toUrl(text.trim(), k) : last[k]); }; // la recherche déjà tapée suit
  const hint = PLACES[place].hint + ', ou coller une adresse';
  return (
    <section className="browse" aria-label="Choisir une vidéo">
      <header>
        {onClose && <button className="soft" onClick={onClose}>Revenir à la vidéo</button>}
        <button className="round small" onClick={() => window.api.webGo('back')} disabled={!page.back} aria-label="Page précédente"><Icon name="back" size={18} /></button>
        <button className="round small" onClick={() => window.api.webGo('forward')} disabled={!page.forward} aria-label="Page suivante"><Icon name="next" size={18} /></button>
        <PlaceChoice place={place} onChange={move} />
        <form className="field" onSubmit={go}><input value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()} placeholder={hint} aria-label={hint} autoComplete="off" spellCheck={false} /><button className="soft">Chercher</button></form>
      </header>
      {ad ? <p className="found"><span>Pub bloquée : cette page voulait ouvrir <b>{ad.host}</b></span><button className="soft" onClick={() => window.api.webGo(ad.url)}>Ouvrir quand même</button>{found.length > 0 && <button className="go" onClick={() => setAd(null)}>Voir la vidéo</button>}</p>
        : found.length === 1 ? <p className="found" role="status"><span>Vidéo trouvée : <b>{found[0].title || 'sans titre'}</b></span><button className="go" onClick={() => pick.current({ id: found[0].id, t: 0 })}>La regarder ensemble</button></p>
        : found.length ? <div className="found" role="status"><span>{found.length} vidéos trouvées. Laquelle regarder ensemble ?</span><div className="picks">{found.map(v => <button key={v.id} className="soft" title={v.title} onClick={() => pick.current({ id: v.id, t: 0 })}>{v.title}</button>)}</div></div>
        : locked ? <p className="found" role="status"><span>Ce site garde sa vidéo pour lui. Ouvre-la dans ton navigateur, puis montre sa fenêtre à tes amis.</span>{onShow && <button className="go" onClick={() => { window.open(page.url); onShow(); }}>Ouvrir et diffuser</button>}</p>
        : <p className="found quiet">{busy ? 'Connexion…' : note || (place === 'youtube' ? 'Clique sur une vidéo : elle se lance pour tout le monde.' : 'Ouvre une page avec une vidéo : elle est repérée toute seule, et je te propose de la regarder ensemble.')}</p>}
      <div className="web" ref={box} />
    </section>
  );
}
