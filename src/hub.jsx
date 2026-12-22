// Le hub d'accueil : lancer un live en un clic, voir ses amis, rejoindre avec un code.
import { useEffect, useRef, useState } from 'react';
import { PLACES, PlaceChoice, savedPlace } from './browse.jsx';
import { Avatar, Icon, displayName, useAmbient, useElapsed } from './ui.jsx';

const hour = new Date().getHours();
const hello = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
const day = at => {
  const mid = d => new Date(d).setHours(0, 0, 0, 0), n = Math.round((mid(Date.now()) - mid(at)) / 864e5);
  return n === 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
};
const lasted = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'moins d’une minute' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };

export function Hub({ s, people, mates, here, last, canStream, quality, onGo, onPick, onFilm, onCode, onLive, onFriends, onInvite, onJoin, onKeys }) {
  const [screen, setScreen] = useState(null);
  const [code, setCode] = useState('');
  const [link, setLink] = useState('');
  const [place, setPlace] = useState(savedPlace);
  const film = e => { e.preventDefault(); if (canStream) onFilm(link.trim()); else onKeys(); };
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
      <header className="hub-top">
        <h1>{hello}{people?.me ? ' ' + people.me.name : ''}</h1>
        <form className="field code" onSubmit={e => { e.preventDefault(); if (code.trim()) onJoin(code.trim()); }}>
          <input value={code} onChange={e => setCode(e.target.value)} placeholder="Code d’invitation d’un ami" aria-label="Code d’invitation" autoComplete="off" /><button className="soft" disabled={!code.trim()}>Rejoindre</button>
        </form>
      </header>

      <section className={'hero' + (canStream ? '' : ' bare see')}>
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
              <div className="hero-do"><button className="go big" disabled={!screen || s.busy} onClick={() => onGo(screen.id)}>{s.busy && <span className="spinner" />}{s.busy ? 'Connexion…' : 'Passer en direct'}</button><button className="soft" onClick={onPick}>Choisir autre chose</button></div>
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

      <form className="act cine show" onSubmit={film}>
        <div className="art" aria-hidden="true"><i className="screen"><Icon name="play" size={30} /></i><Avatar id="Alex" size={34} /><Avatar id="Sam" size={34} /></div>
        <PlaceChoice place={place} onChange={setPlace} disabled={!!s.live} />
        <h2>Regarder ensemble</h2>
        <p>Choisis une vidéo : elle se lance au même moment chez tout le monde.</p>
        <div className="field"><input value={link} onChange={e => setLink(e.target.value)} placeholder={PLACES[place].hint} aria-label={PLACES[place].hint} autoComplete="off" disabled={!!s.live} /><button className="go" disabled={!!s.live || s.busy}>{link.trim() ? 'Chercher' : 'Choisir'}</button></div>
      </form>

      <section className={'act dev' + (canStream ? ' see' : '')}>
        <div className="art" aria-hidden="true"><i className="lines">{[[0, 34, 52], [1, 60, 30], [1, 26, 74], [2, 48, 0], [1, 40, 36], [0, 18, 0]].map(([d, x, y], k) => <span key={k} style={{ marginLeft: d * 16 }}><b style={{ width: x }} /><b style={{ width: y }} /></span>)}</i><em><i /><b>Léa</b></em></div>
        <h2>Coder avec Claude</h2>
        <p>Texte bien net. Tes amis montrent du doigt et proposent des idées.</p>
        <button className="go" disabled={!!s.live || s.busy} onClick={canStream ? onCode : onKeys}>Partager mon code</button>
      </section>

      <section className="crew">
        <header><h2>Tes amis</h2><button className="soft" onClick={onFriends}>{waiting ? `${waiting} ${waiting > 1 ? 'demandes' : 'demande'}` : people?.me ? 'Gérer' : 'Activer'}</button></header>
        <ul>
          {mates.map(f => {
            const on = here.includes(f.name), label = on ? 'Te regarde' : s.live && canStream ? 'Inviter' : f.muted ? 'En silence' : '';
            return <li key={f.id}><button onClick={() => (s.live && !on ? onInvite(f) : onFriends())} title={s.live && !on ? `Inviter ${f.name}` : f.name}><Avatar id={f.name} size={52} online={on || undefined} /><span>{f.name}{label && <small>{label}</small>}</span></button></li>;
          })}
          <li><button className="seat" onClick={onFriends}><i><Icon name="addUser" size={21} /></i><span>{people?.me ? 'Ajouter' : 'Choisir un pseudo'}<small>{mates.length ? 'un ami' : people?.me ? 'ton premier ami' : 'pour inviter tes amis'}</small></span></button></li>
        </ul>
      </section>

      <section className="recent">
        <h2>Dernier live</h2>
        {last ? (
          <div className="last"><p>{day(last.at)}, {lasted(last.ms)}<small>{last.who.length ? 'Avec ' + last.who.slice(0, 3).join(', ') + (last.who.length > 3 ? ` et ${last.who.length - 3} de plus` : '') : 'Sans spectateur'}</small></p>
            <span className="pile">{last.who.slice(0, 4).map(n => <Avatar key={n} id={n} size={34} />)}</span></div>
        ) : <p className="hint">{canStream ? 'Sa durée et tes spectateurs s’afficheront ici.' : 'Rien pour l’instant.'}</p>}
      </section>
    </main>
  );
}
