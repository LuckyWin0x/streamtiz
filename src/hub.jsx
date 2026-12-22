// Le hub d'accueil : lancer un live en un clic, voir ses amis, rejoindre avec un code.
import { useEffect, useRef, useState } from 'react';
import { Avatar, Icon, displayName, useAmbient, useElapsed } from './ui.jsx';

const hour = new Date().getHours();
const hello = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
const day = at => {
  const mid = d => new Date(d).setHours(0, 0, 0, 0), n = Math.round((mid(Date.now()) - mid(at)) / 864e5);
  return n === 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
};
const lasted = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'moins d’une minute' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };

export function Hub({ s, people, mates, here, last, canStream, quality, onGo, onPick, onParty, onLive, onFriends, onInvite, onJoin, onKeys }) {
  const [screen, setScreen] = useState(null);
  const [code, setCode] = useState('');
  const img = useRef();
  const video = useRef();
  const elapsed = useElapsed(s.live?.startedAt);
  useEffect(() => {
    if (!canStream || s.live) return;
    let on = true;
    window.api.listSources().then(l => on && setScreen(l.find(x => x.screen) || null));
    return () => { on = false; };
  }, [canStream, !!s.live]);
  useEffect(() => { if (s.live && video.current) video.current.srcObject = s.live.media; }, [s.live]);
  useAmbient(s.live ? video : img, s.live ? 'live' : screen?.id);
  const waiting = (people?.friends || []).filter(f => f.status === 'ask').length;

  return (
    <main className="hub">
      <h1>{hello}{people?.me ? ' ' + people.me.name : ''}</h1>

      <section className={'hero' + (canStream ? '' : ' bare')}>
        {s.live ? <video ref={video} autoPlay muted playsInline /> : screen && <img ref={img} src={screen.thumb} alt="" />}
        <div className="hero-in">
          {s.live ? (
            <>
              <h2>{s.live.party ? 'Vous regardez ensemble' : 'Tu es en direct'}</h2><p>{elapsed}, {here.length ? `${here.length} ${here.length > 1 ? 'amis regardent' : 'ami regarde'}` : 'personne ne regarde encore'}</p>
              <div className="hero-do"><button className="go big" onClick={onLive}>{s.live.party ? 'Revenir à la vidéo' : 'Revenir au live'}</button><button className="stop" onClick={s.stop}>Arrêter</button></div>
            </>
          ) : canStream ? (
            <>
              <h2>Montre ton écran</h2><p>{screen ? `${screen.name}, ${quality}` : 'Un instant…'}</p>
              <div className="hero-do"><button className="go big" disabled={!screen || s.busy} onClick={() => onGo(screen.id)}>{s.busy && <span className="spinner" />}{s.busy ? 'Connexion…' : 'Passer en direct'}</button><button className="soft" onClick={onPick}>Choisir autre chose</button><button className="soft" onClick={onParty}>YouTube à plusieurs</button></div>
              {s.error && <p className="error">{s.error}</p>}
            </>
          ) : (
            <>
              <h2>Regarde tes amis jouer</h2><p>Quand un ami t’invite, son invitation apparaît en bas à droite de ton écran.</p>
              <div className="hero-do"><button className="go big" onClick={onFriends}>{people?.me ? 'Ajouter un ami' : 'Commencer'}</button><button className="soft" onClick={onKeys}>Je veux diffuser</button></div>
            </>
          )}
        </div>
      </section>

      <section className="mates-box">
        <header><h2>Tes amis</h2><button className="soft" onClick={onFriends}>{waiting ? `${waiting} ${waiting > 1 ? 'demandes' : 'demande'}` : people?.me ? 'Gérer' : 'Activer'}</button></header>
        {mates.length ? (
          <ul>
            {mates.map(f => (
              <li key={f.id}><Avatar id={f.name} size={42} online={here.includes(f.name) || undefined} /><span>{f.name}<small>{here.includes(f.name) ? 'Te regarde' : f.muted ? 'Invitations coupées' : canStream ? (s.live ? 'Pas encore là' : 'Invitable pendant un live') : 'Peut t’inviter'}</small></span>
                {s.live && !here.includes(f.name) && <button className="go tiny" onClick={() => onInvite(f)}>Inviter</button>}</li>
            ))}
          </ul>
        ) : (
          <div className="alone">
            <div className="seats" aria-hidden="true"><i /><i /><i /></div>
            <p>{people?.me ? 'Donne ton code à un ami : il recevra tes invitations directement sur son PC.' : 'Choisis un pseudo pour inviter tes amis et recevoir leurs invitations.'}</p>
            <button className="go" onClick={onFriends}>{people?.me ? 'Ajouter un ami' : 'Choisir mon pseudo'}</button>
          </div>
        )}
      </section>

      <form className="tile join-tile" onSubmit={e => { e.preventDefault(); if (code.trim()) onJoin(code.trim()); }}>
        <h2>Rejoindre un ami</h2>
        <div className="field"><input value={code} onChange={e => setCode(e.target.value)} placeholder="Code d’invitation" aria-label="Code d’invitation" autoComplete="off" /><button className="soft" disabled={!code.trim()}>Regarder</button></div>
      </form>
      <section className="tile">
        <h2>Dernier live</h2>
        {last ? (
          <div className="last"><p>{day(last.at)}, {lasted(last.ms)}<small>{last.who.length ? 'Avec ' + last.who.slice(0, 3).join(', ') + (last.who.length > 3 ? ` et ${last.who.length - 3} de plus` : '') : 'Sans spectateur'}</small></p>
            <span className="pile">{last.who.slice(0, 4).map(n => <Avatar key={n} id={n} size={34} />)}</span></div>
        ) : <p className="hint">{canStream ? 'Sa durée et tes spectateurs s’afficheront ici.' : 'Rien pour l’instant.'}</p>}
      </section>
    </main>
  );
}

/* Clés LiveKit, pour diffuser depuis l'appli installée */
export function KeysCard({ onDone, onClose }) {
  const [v, setV] = useState({ url: '', key: '', secret: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setError('');
    const r = await window.api.saveKeys(v);
    setBusy(false);
    if (r.error) setError(r.error); else onDone();
  };
  const field = (k, label, type) => <input type={type} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} placeholder={label} aria-label={label} autoComplete="off" autoFocus={k === 'url'} />;
  return (
    <div className="veil" onMouseDown={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <form className="card discord" role="dialog" aria-modal="true" aria-label="Diffuser depuis ce PC" onSubmit={submit}>
        <header><h2>Diffuser depuis ce PC</h2><button type="button" className="round small" onClick={onClose} aria-label="Fermer la carte des clés"><Icon name="close" size={16} /></button></header>
        <p className="hint">Les vidéos passent par LiveKit. Crée un compte gratuit sur livekit.io, ouvre « API Keys » dans ton projet, et copie ces trois valeurs. Regarder un ami n’en demande aucune.</p>
        {field('url', 'Adresse du projet (wss://…)', 'text')}{field('key', 'API Key', 'text')}{field('secret', 'API Secret', 'password')}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="go" disabled={busy || !v.url || !v.key || !v.secret}>{busy ? 'Vérification…' : 'Enregistrer'}</button>
        <p className="hint">Elles restent chiffrées sur ce PC.</p>
      </form>
    </div>
  );
}
