import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { QUALITIES, bestQuality, startStream, watchStream } from './stream.js';
import { FollowTube, Player, hostParty } from './party.jsx';
import { Browse } from './browse.jsx';
import { GridButton, MAX_SCREENS, ME, Screens, useDiet, useStage } from './salon.jsx';
import { IdeaForm, clean, IdeasCard, MarkWindow, Marks, frameOf, useMarks } from './coder.jsx';
import { Guide, Intro, Start } from './welcome.jsx';
import { Fluide } from './fluide.jsx';
import { Hub } from './hub.jsx';
import { Avatar, Icon, Logo, TitleBar, ToastProvider, avatarColor, chime, displayName, useAmbient, useElapsed, useThud, useToast } from './ui.jsx';

const spring = { type: 'spring', stiffness: 360, damping: 32 };
const QUALITY_HINT = { '720p30': 'Petit PC ou connexion faible', '1080p30': 'Bureau, films', '1080p60': 'Jeux', texte: 'Code et terminal : lettres bien nettes, 15 i/s' };

// Réglages gardés d'une fois sur l'autre
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export default function App() {
  return (
    <ToastProvider>
      <Room />
    </ToastProvider>
  );
}

/* ================= Logique du streamer ================= */
function useStreamer() {
  const toast = useToast();
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [viewers, setViewers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [stats, setStats] = useState(null);
  const [groupLink, setGroupLink] = useState(null);
  const [sent, setSent] = useState(false); // lien envoyé dans Discord
  const [preparing, setPreparing] = useState(false); // lien du groupe en cours de création
  const [muted, setMuted] = useState(false);
  const [view, setView] = useState(null); // l'image que voient les amis
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false); pausedRef.current = paused;
  const [changing, setChanging] = useState(false);
  const [lost, setLost] = useState(false); // la fenêtre partagée s'est fermée
  const [screens, setScreens] = useState([]); // les écrans des amis qui diffusent aussi
  const screensRef = useRef([]);
  const banned = useRef(new Set()); // coupés par l'hôte pendant ce live
  const [salon, setSalonState] = useState(() => load('salon', true));
  const salonRef = useRef(salon); salonRef.current = salon;
  const setSalon = on => { save('salon', on); setSalonState(on); liveRef.current?.desk?.setSalon(on); };
  const [ideas, setIdeas] = useState([]);
  const [marks, addMark] = useMarks();
  const [aim, setAimState] = useState(false);
  const setAim = (on, session = liveRef.current) => { session?.desk?.setAim(on); setAimState(on); window.api.marksOn(on); };
  const [friends, setFriends] = useState(() => load('friends', [])); // pseudos déjà invités
  useEffect(() => save('friends', friends), [friends]);
  const liveRef = useRef(null);
  const met = useRef(new Set()); // tous ceux qui sont passés pendant ce live
  const [last, setLast] = useState(() => load('dernierLive', null));

  useEffect(() => {
    if (!live) return;
    let hard = 0, slow = 0; // secondes d'affilée où l'encodage, ou la connexion, n'arrive pas à suivre
    const t = setInterval(async () => {
      const v = await live.stats(); setStats(v);
      hard = v?.tired ? hard + 1 : 0;
      slow = v?.tight ? slow + 1 : 0;
      if (slow === 12) toast(live.quality === '720p30' ? 'Ta connexion est trop juste : tes amis voient une image allégée' : 'Ta connexion est trop juste : tes amis voient une image allégée. Une qualité plus basse sera plus régulière', 'warn');
      if (hard === 12 && live.quality !== '720p30') toast('Ton PC a du mal à suivre. Choisis une qualité plus légère avec le bouton « Changer de fenêtre »', 'warn');
    }, 1000);
    return () => clearInterval(t);
  }, [live]);

  const stop = () => {
    const was = liveRef.current;
    if (was) { const l = { at: was.startedAt, ms: Date.now() - was.startedAt, who: [...met.current] }; save('dernierLive', l); setLast(l); }
    met.current = new Set();
    was?.stop();
    liveRef.current = null;
    setLive(null); setViewers([]); setInvites([]); setStats(null); setMuted(false); setView(null); setPaused(false); setChanging(false); setLost(false); setGroupLink(null); setSent(false); setPreparing(false); setIdeas([]); setAimState(false); setScreens([]); screensRef.current = []; banned.current = new Set();
    window.api.marksOn(false); window.api.shareStop();
  };

  const start = (sourceId, quality) => open(cb => startStream({ sourceId, quality, ...cb }));
  const startParty = film => open(async cb => Object.assign(await hostParty(cb), { film }));
  const open = async make => {
    setBusy(true); setError('');
    try {
      const session = await make({
        onViewers: (all, ev) => {
          // La fenêtre "Voir comme un ami" n'est pas un vrai spectateur : on la masque.
          const isPreview = id => String(id).startsWith('__apercu');
          setViewers(all.filter(id => !isPreview(id)));
          if (ev && isPreview(ev.who)) return;
          if (ev && load('sounds', true)) chime(ev.type);
          if (ev?.type === 'join') met.current.add(displayName(ev.who));
          if (ev?.type === 'join') toast(`${displayName(ev.who)} a rejoint le salon`, 'ok');
          if (ev?.type === 'leave') toast(`${displayName(ev.who)} est parti`);
        },
        onEnded: () => { if (liveRef.current) { stop(); toast('Stream arrêté'); } },
        onView: setView,
        onMark: m => { if (pausedRef.current) return; addMark(m); const t = liveRef.current?.media.getVideoTracks()[0].getSettings(); if (t?.width) window.api.mark({ ...m, ratio: t.width / t.height }); },
        onIdea: i => { setIdeas(l => (l.length < 30 ? [...l, i] : l)); toast(`${displayName(i.who)} propose une idée`); },
        onScreens: list => {
          for (const x of list) if (!screensRef.current.some(o => o.who === x.who)) toast(`${displayName(x.who)} diffuse aussi`, 'ok');
          screensRef.current = list; setScreens(list);
        },
        // Répond null si c'est accepté, sinon la raison du refus
        onWish: async who => {
          if (!salonRef.current || banned.current.has(who)) return 'non';
          if (screensRef.current.length + 1 >= MAX_SCREENS) return 'plein';
          return (await window.api.allow(liveRef.current.roomName, who, true)).error ? 'erreur' : null;
        },
        onLost: () => { setPaused(true); setLost(true); toast('Plus rien à montrer. Tes amis voient un écran de pause', 'warn'); },
      });
      session.startedAt = Date.now();
      setView(session.media || null);
      liveRef.current = session;
      setLive(session);
      session.desk?.setSalon(salonRef.current);
      if (session.quality === 'texte') setAim(true, session); // mode Coder
      // Le lien du groupe se prépare en arrière-plan, puis il est copié tout seul
      setPreparing(true);
      window.api.shareStart(session.roomName).then(async res => {
        if (!res || liveRef.current !== session) return;
        setGroupLink(res.link); setSent(!!res.sent);
        if (res.sent) return; // la carte l'affiche déjà
        await window.api.copy(res.link);
        if (res.sent === false) toast('Discord a refusé le message. Le lien est copié, colle-le toi-même', 'warn');
      }).catch(() => { if (liveRef.current === session) toast('Lien du groupe indisponible, invite tes amis un par un', 'warn'); })
        .finally(() => { if (liveRef.current === session) setPreparing(false); });
      if (session.direct) toast('Capture de secours : l’image passe, mais les couleurs HDR peuvent être plus claires', 'warn');
      if (session.audioError) toast("Le son du PC n'est pas capturé, seule l'image part", 'warn');
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  };

  const cut = async who => {
    banned.current.add(who);
    const r = await window.api.allow(live.roomName, who, false);
    toast(r.error ? 'Ça n’a pas marché, réessaie' : `La diffusion de ${displayName(who)} est coupée`, r.error ? 'warn' : 'ok');
  };
  const clearError = () => setError('');
  const invite = async pseudo => {
    const inv = await window.api.createInvite(live.roomName, pseudo);
    const who = displayName(inv.name);
    setInvites(list => [inv, ...list]);
    if (pseudo.trim()) setFriends(list => [who, ...list.filter(f => f !== who)].slice(0, 12));
    await window.api.copy(inv.link);
    toast(`Lien pour ${displayName(inv.name)} copié`, 'ok');
  };

  const toggleMute = () => { live.setMuted(!muted); setMuted(!muted); };
  const togglePause = async () => {
    if (changing || lost) return;
    try { await live.pause(!paused); setPaused(!paused); } catch (e) { toast(e.message || String(e), 'warn'); }
  };
  const change = async (sourceId, quality) => {
    if (changing) return false;
    setChanging(true);
    try {
      const was = live.quality;
      await live.change(sourceId, quality);
      if (was !== quality && (was === 'texte' || quality === 'texte')) setAim(quality === 'texte');
      if (lost) { await live.pause(false); setPaused(false); setLost(false); } // on repart avec la nouvelle fenêtre
      if (live.direct) toast('Capture de secours : l’image passe, mais les couleurs HDR peuvent être plus claires', 'warn');
      return true;
    } catch (e) { if (liveRef.current === live) toast(e.message || String(e), 'warn'); return false; }
    finally { setChanging(false); }
  };
  const takeIdea = async i => { await window.api.copy(i.text); live.desk.answer(i, true); setIdeas(l => l.filter(x => x !== i)); toast('Idée copiée. Colle-la dans Claude', 'ok'); };
  const refuseIdea = i => { live.desk.answer(i, false); setIdeas(l => l.filter(x => x !== i)); };
  const forget = who => setFriends(list => list.filter(f => f !== who));

  return { last, live, busy, error, viewers, invites, stats, muted, friends, groupLink, sent, preparing, start, startParty, clearError, stop, invite, toggleMute, forget, view, paused, changing, lost, togglePause, change, ideas, marks, aim, setAim, takeIdea, refuseIdea, screens, salon, setSalon, cut };
}

/* ================= La fenêtre : colonne à gauche, scène à droite ================= */
// Fenêtre "Voir comme un ami" : ouverte par l'appli avec #apercu=<code> dans l'adresse.
const PREVIEW_CODE = location.hash.startsWith('#apercu=') ? location.hash.slice('#apercu='.length) : null;

const hashData = key => { try { return location.hash.startsWith(key) ? JSON.parse(decodeURIComponent(location.hash.slice(key.length))) : null; } catch { return null; } };
const INVITE = hashData('#invitation='); // notification en bas à droite
const FRIEND = hashData('#ami='); // fenêtre pour regarder un ami

function Room() {
  if (location.hash === '#repere') return <MarkWindow />;
  if (INVITE) return <InvitePopup {...INVITE} />;
  if (FRIEND) return <FriendWindow {...FRIEND} />;
  if (PREVIEW_CODE) {
    return (
      <div className="room solo">
        <TitleBar>Vue d’un ami<span>Ton stream tel qu’il arrive chez tes amis</span></TitleBar>
        <WatchMode autoCode={PREVIEW_CODE} />
      </div>
    );
  }
  return <MainRoom />;
}

/* Invitation reçue, en bas à droite de l'écran */
function InvitePopup({ inv, name, life }) {
  const reply = what => window.api.replyInvite(inv, what);
  useEffect(() => { if (load('sounds', true)) chime('join'); }, []);
  return (
    <section className="popup" role="alertdialog" aria-label={`${name} t’invite`}>
      <div className="popup-who"><Avatar id={name} size={46} /><p><strong>{name}</strong>t’invite à regarder son écran</p>
        <button className="quiet" onClick={() => reply('hour')} title={`Ne plus voir les invitations de ${name} pendant une heure`}>Silence 1 h</button></div>
      <div className="popup-do">
        <button className="go" onClick={() => reply('big')}>Regarder</button>
        <button className="soft" onClick={() => reply('mini')}><Icon name="shrink" size={18} />En petit</button>
        <button className="soft" onClick={() => reply('no')}>Refuser</button>
      </div>
      <i className="life" style={{ animationDuration: life + 'ms' }} />
    </section>
  );
}

/* Fenêtre pour regarder un ami : petite dans un coin, ou grande */
function FriendWindow({ code, name, mini: first }) {
  const [mini, setMini] = useState(first);
  useEffect(() => document.documentElement.classList.add('clear'), []); // fenêtre transparente : les coins sont dessinés ici
  const resize = m => { window.api.viewerMini(m); setMini(m); };
  return (
    <div className={'room solo own' + (mini ? ' mini' : '')}>
      {!mini && <TitleBar>{name}<span>en direct</span></TitleBar>}
      <WatchMode autoCode={code} hostName={name} mini={mini} onMini={resize} onLeave={() => window.api.windowDo('close')} />
    </div>
  );
}

/* Nouvelle version : télécharger, puis redémarrer quand on veut */
function UpdateButton() {
  const [u, setU] = useState({ status: 'none' });
  const [looking, setLooking] = useState(false);
  const look = async () => {
    setLooking(true);
    const r = await window.api.updateLook();
    setLooking(false);
    toast({ ready: 'Une nouvelle version est disponible', latest: 'Tu as déjà la dernière version', test: 'Cette copie de test ne se met pas à jour. Installe le setup pour recevoir les nouvelles versions', error: 'Recherche impossible. Vérifie ta connexion, puis réessaie' }[r], r === 'latest' || r === 'ready' ? 'ok' : 'warn');
  };
  const toast = useToast();
  useEffect(() => { window.api?.updateGet().then(setU); window.api?.onUpdate(v => setU(o => ({ ...o, ...v }))); }, []);
  useEffect(() => { if (u.error) toast(u.error, 'warn'); }, [u.error]);
  if (u.status === 'none') return u.current ? <button className={'version' + (looking ? ' busy' : '')} onClick={look} disabled={looking} title="Rechercher une mise à jour" aria-label={`Version ${u.current}. Rechercher une mise à jour`}>{looking ? 'Recherche…' : 'Version ' + u.current}<Icon name="refresh" size={13} /></button> : null;
  const go = async () => { const r = await window.api.updateGo(); if (r.error) toast(r.error, 'warn'); };
  return (
    <button className="update" onClick={go} disabled={u.status === 'loading'} style={{ '--p': (u.percent || 0) + '%' }}
      title={u.status === 'done' ? 'L’appli se ferme, se met à jour et se rouvre' : `Passer à la version ${u.version}`}>
      {u.status === 'ready' ? `Mettre à jour (${u.version})` : u.status === 'loading' ? `Téléchargement ${u.percent || 0} %` : 'Redémarrer pour installer'}
    </button>
  );
}

function MainRoom() {
  useEffect(() => { if (!load('quality')) bestQuality().then(q => { if (!load('quality')) save('quality', q); }); }, []); // première ouverture
  const [canStream, setCanStream] = useState(window.api?.canStream ?? true); // faux tant qu'il n'y a pas de clés LiveKit
  const [mode, setMode] = useState('hub');
  const [joinCode, setJoinCode] = useState(null);
  const [query, setQuery] = useState(''); // recherche tapée sur l'accueil
  const [coding, setCoding] = useState(false); // arrivé par « Coder avec Claude »
  const [start, setStart] = useState(() => !canStream && !load('startDone', false) ? 'choice' : null); // parcours de départ : 'choice', 0 (compte) ou fermé
  const keysOpen = start !== null;
  const closeStart = () => { setStart(null); save('startDone', true); };
  const [settled, setSettled] = useState(false); // ouverture terminée
  const [people, setPeople] = useState(null); // moi, mes amis et mes réglages (voir friends.cjs)
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [config, setConfig] = useState(null);
  const [intro, setIntro] = useState(true);
  const [guide, setGuide] = useState(() => canStream && !load('guideDone', false));
  const [inviting, setInviting] = useState(false);
  const [discordOpen, setDiscordOpen] = useState(false);
  const [discord, setDiscord] = useState(null); // { name } si un salon est relié
  useEffect(() => { window.api?.discordStatus().then(setDiscord); }, []);
  const [sounds, setSounds] = useState(() => load('sounds', true));
  useThud(() => load('sounds', true));
  const toggleSounds = () => { save('sounds', !sounds); setSounds(!sounds); if (!sounds) { chime('join'); setTimeout(() => chime('leave'), 1100); toast('D’abord une arrivée, puis un départ'); } };
  const closeGuide = () => { setGuide(false); save('guideDone', true); };
  const s = useStreamer();
  const frame = useRef(null), reduced = useReducedMotion();
  const tab = s.live?.party && mode === 'stream' ? 'party' : mode; // une session vidéo remplace l'écran « Diffuser »
  const toast = useToast();
  useEffect(() => { window.api?.config().then(setConfig); }, []);
  // Dès que le live démarre, l'étape suivante est évidente : inviter quelqu'un
  useEffect(() => { setInviting(!!s.live); }, [s.live]);

  useEffect(() => {
    window.api?.friends().then(setPeople);
    window.api?.onFriends(st => setPeople(p => ({ ...p, ...st })), n => toast(n.text, n.kind));
  }, []);
  const here = s.viewers.map(displayName);
  const mates = (people?.friends || []).filter(f => f.status === 'ok');
  const asks = (people?.friends || []).filter(f => f.status === 'ask').length;
  const inviteMate = async f => {
    if (!canStream) return setFriendsOpen(true);
    if (here.includes(f.name)) return toast(`${f.name} te regarde déjà`, 'ok');
    if (!s.live) return toast(`Passe en direct pour inviter ${f.name}`);
    const r = await window.api.inviteFriend(f.id, s.live.roomName);
    toast(r.error || `Invitation envoyée à ${f.name}`, r.error ? 'warn' : 'ok');
  };
  // Dans la colonne : ceux qui regardent, puis les amis qui ont l'appli
  const column = [...here.filter(n => !mates.some(f => f.name === n)).map((name, i) => ({ id: 'v' + name + i, name })), ...mates]
    .sort((a, b) => here.includes(b.name) - here.includes(a.name));

  return (
    <>
    <AnimatePresence>{intro && <Intro onDone={() => setIntro(false)} />}</AnimatePresence>
    <Fluide root={frame} back={.3} run={!intro && !keysOpen && !reduced && tab === 'hub' && !s.live} kick={tab + !!s.live + canStream + settled + !!people + intro} />
    <div ref={frame} className={'room app' + (s.live ? ' on-air' : '') + (settled ? ' settled' : intro ? '' : ' open')} onTransitionEnd={e => e.target === e.currentTarget && e.propertyName === 'transform' && setSettled(true)}>
      <TitleBar><Logo size={20} />Streamtiz<UpdateButton /></TitleBar>

      <nav className="rail" aria-label="Navigation">
        {[['hub', 'home', 'Accueil'], ['stream', 'monitor', 'Diffuser'], ['party', 'tv', 'Vidéo à plusieurs'], ['watch', 'play', 'Regarder un ami']].filter(([k]) => canStream || (k !== 'stream' && k !== 'party')).map(([k, icon, label]) => (
          <button key={k} className={'nav' + (tab === k ? ' on' : '')} aria-current={tab === k ? 'page' : undefined} aria-label={label} data-tip={label} onClick={() => { setJoinCode(null); setCoding(false); setQuery(''); setMode(k); }}>
            {tab === k && <motion.span layoutId="nav-bg" className="nav-bg" transition={spring} />}
            <Icon name={icon} size={21} />
            {s.live && k === (s.live.party ? 'party' : 'stream') && <i className="live-dot" />}
          </button>
        ))}
        <span className="sep" />
        <div className="friends">
          <AnimatePresence initial={false}>
            {column.map(({ id, name: who, ...f }) => (
              <motion.button key={id} layout className={'friend' + (here.includes(who) ? ' here' : '')} onClick={() => inviteMate({ id, name: who, ...f })}
                aria-label={here.includes(who) ? `${who} te regarde` : canStream ? `Inviter ${who}` : who} data-tip={here.includes(who) ? `${who} te regarde` : canStream ? `Inviter ${who}` : who}
                initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }} transition={spring}>
                <Avatar id={who} size={44} online={here.includes(who) ? true : undefined} />
              </motion.button>
            ))}
          </AnimatePresence>
          <button className="add" onClick={() => setFriendsOpen(true)} aria-label="Mes amis" data-tip={asks ? 'Demande d’ami reçue' : 'Mes amis'}><Icon name="users" size={20} />{asks > 0 && <i className="count">{asks}</i>}</button>
        </div>
        <span className="push" />
        {canStream && <button className="nav chat" onClick={() => setDiscordOpen(true)} aria-label="Relier Discord" data-tip={discord ? 'Discord est relié' : 'Relier Discord'}><Icon name="chat" size={20} />{discord && <i className="live-dot ok" />}</button>}
        <button className="nav bell" onClick={toggleSounds} aria-pressed={sounds} aria-label="Sons de l’appli" data-tip={sounds ? 'Couper les sons' : 'Activer les sons'}><Icon name={sounds ? 'bell' : 'bellOff'} size={20} /></button>
        {canStream && <button className="nav help" onClick={() => { setMode('stream'); setGuide(true); }} aria-label="Comment ça marche ?" data-tip="Comment ça marche ?">?</button>}
      </nav>

      {(tab === 'party' || s.live?.party) && <PartyMode s={s} query={query} covered={friendsOpen || discordOpen || keysOpen} hidden={tab !== 'party'} mates={mates.filter(f => !here.includes(f.name))} inviteMate={inviteMate} inviting={inviting} setInviting={setInviting} onLive={() => setMode('stream')} onShow={() => { setCoding(false); setMode('stream'); }} />}
      {tab === 'hub' && <Hub s={s} people={people} mates={mates} here={here} last={s.last} canStream={canStream} quality={(QUALITIES[load('quality')] || QUALITIES['1080p60']).label}
        onGo={async id => { await s.start(id, QUALITIES[load('quality')] ? load('quality') : '1080p60'); setMode('stream'); }}
        onPick={() => { setCoding(false); setMode('stream'); }} onCode={() => { setCoding(true); setMode('stream'); }} onFilm={q => { s.clearError(); setQuery(q); setMode('party'); }} onLive={() => setMode('stream')} onFriends={() => setFriendsOpen(true)} onInvite={inviteMate} onKeys={() => setStart(0)}
        onJoin={c => { setJoinCode(c); setMode('watch'); }} />}
      {tab === 'stream'
        ? <StreamMode s={s} coding={coding} mates={mates.filter(f => !here.includes(f.name))} inviteMate={inviteMate} config={config} inviting={inviting} setInviting={setInviting}
            guide={guide && !intro && <Guide key="guide" group={!!s.groupLink} preparing={s.preparing} sent={s.sent} step={!s.live ? 0 : s.viewers.length ? 3 : s.invites.length ? 2 : 1} onClose={closeGuide} />} />
        : tab === 'watch' && <WatchMode autoCode={joinCode} />}
      {keysOpen && !intro && <Start from={start} onClose={closeStart} onWatch={() => { closeStart(); if (!people?.me) setFriendsOpen(true); }}
        onDone={() => { closeStart(); setCanStream(true); window.api.config().then(setConfig); setGuide(!load('guideDone', false)); setMode('stream'); toast('Tu peux diffuser', 'ok'); }} />}
      <AnimatePresence>{friendsOpen && people && <FriendsCard people={people} setPeople={setPeople} canStream={canStream} onClose={() => setFriendsOpen(false)} />}</AnimatePresence>
      <AnimatePresence>{discordOpen && <DiscordCard discord={discord} onChange={setDiscord} onClose={() => setDiscordOpen(false)} />}</AnimatePresence>
    </div>
    </>
  );
}

const Glow = () => <div className="glow" aria-hidden="true"><i className="l" /><i className="r" /></div>;
const rise = { initial: { opacity: 0, y: 26 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 26 }, transition: spring };

/* Mes amis : mon code, les demandes, la liste et les réglages des invitations */
function FriendsCard({ people, setPeople, canStream, onClose }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  useEffect(() => {
    const esc = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const act = async (...a) => { const r = await window.api.friendsDo(...a); setError(r.error || ''); return !r.error; };
  const submit = async e => {
    e.preventDefault(); setBusy(true);
    const ok = await act(people.me ? 'add' : 'activate', text);
    setBusy(false);
    if (ok) { setText(''); if (people.me) toast('Demande envoyée', 'ok'); }
  };
  const copy = async () => { await window.api.copy(people.me.code); setCopied(true); setTimeout(() => setCopied(false), 1400); };
  const boot = on => { window.api.friendsBoot(on); setPeople(p => ({ ...p, boot: on })); };
  const order = { ask: 0, ok: 1, sent: 2 };
  const list = [...people.friends].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <motion.div className="veil" onMouseDown={e => e.target === e.currentTarget && onClose()} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className="card discord" role="dialog" aria-modal="true" aria-label="Mes amis" initial={{ y: 14, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 14, scale: 0.97 }} transition={spring}>
        <header><h2>{people.me ? 'Mes amis' : 'Reçois les invitations de tes amis'}</h2><button className="round small" onClick={onClose} aria-label="Fermer la carte Amis"><Icon name="close" size={16} /></button></header>
        {people.me ? (
          <>
            <button className="soft wide" onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={17} />{copied ? 'Code copié' : 'Copier mon code ami'}</button>
            <p className="hint">Envoie ton code à un ami, ou colle le sien. Un seul des deux suffit, l’autre accepte.</p>
          </>
        ) : <p className="hint">Choisis le pseudo que tes amis verront. Une invitation apparaîtra en bas à droite de ton écran, même pendant un jeu en fenêtre. Elle passe chiffrée par ntfy.sh, un service gratuit.</p>}
        <form className="field" onSubmit={submit}>
          <input id="friend" key={people.me ? 'code' : 'nom'} autoFocus value={text} onChange={e => setText(e.target.value)} placeholder={people.me ? 'Code d’un ami' : 'Ton pseudo'} aria-label={people.me ? 'Code d’un ami' : 'Ton pseudo'} maxLength={people.me ? 600 : 24} autoComplete="off" />
          <button className="go" type="submit" disabled={!text.trim() || busy}>{people.me ? 'Ajouter' : 'Activer'}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {list.length > 0 && (
          <ul className="pending mates">
            {list.map(f => (
              <li key={f.id}>
                <Avatar id={f.name} size={34} /><span>{f.name}<small>{f.status === 'ask' ? 'Veut t’ajouter' : f.status === 'sent' ? 'N’a pas encore accepté' : f.muted ? 'Invitations coupées' : canStream ? 'Peut être invité' : 'Peut t’inviter'}</small></span>
                {f.status === 'ask' && <button className="go tiny" onClick={() => act('accept', f.id)}>Accepter</button>}
                {f.status === 'ok' && <button className="round small" aria-pressed={f.muted} aria-label={f.muted ? `Recevoir les invitations de ${f.name}` : `Couper les invitations de ${f.name}`} title={f.muted ? 'Recevoir ses invitations' : 'Couper ses invitations'} onClick={() => act('mute', f.id, !f.muted)}><Icon name={f.muted ? 'bellOff' : 'bell'} size={16} /></button>}
                <button className="round small" aria-label={f.status === 'ask' ? `Refuser ${f.name}` : `Retirer ${f.name}`} title={f.status === 'ask' ? 'Refuser' : 'Retirer'} onClick={() => act('remove', f.id)}><Icon name="close" size={15} /></button>
              </li>
            ))}
          </ul>
        )}
        {people.me && (
          <div className="switches">
            <Switch label="Ne pas déranger" hint="Aucune invitation ne s’affiche" on={people.dnd} set={v => act('set', 'dnd', v)} />
            <Switch label="Rester joignable" hint="Fermer la fenêtre laisse l’appli près de l’horloge" on={people.stay} set={v => act('set', 'stay', v)} />
            {people.boot !== null && <Switch label="Lancer avec Windows" hint="Sans ouvrir de fenêtre" on={people.boot} set={boot} />}
          </div>
        )}
      </motion.section>
    </motion.div>
  );
}
const Switch = ({ label, hint, on, set }) => (
  <button className={'switch' + (on ? ' on' : '')} role="switch" aria-checked={!!on} onClick={() => set(!on)}><span>{label}<small>{hint}</small></span><i /></button>
);

/* Relier un salon Discord : le lien du live y est envoyé tout seul */
function DiscordCard({ discord, onChange, onClose }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    const esc = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setError('');
    const res = await window.api.discordConnect(url);
    setBusy(false);
    if (res.error) return setError(res.error);
    setUrl(''); onChange(res.ok); toast('Discord est relié', 'ok');
  };
  const forget = async () => { await window.api.discordForget(); onChange(null); };

  return (
    <motion.div className="veil" onMouseDown={e => e.target === e.currentTarget && onClose()} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className="card discord" role="dialog" aria-modal="true" aria-label="Relier Discord" initial={{ y: 14, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 14, scale: 0.97 }} transition={spring}>
        <header><h2>{discord ? 'Discord est relié' : 'Relier un salon Discord'}</h2><button className="round small" onClick={onClose} aria-label="Fermer la carte Discord"><Icon name="close" size={16} /></button></header>
        {discord ? (
          <>
            <p className="hint">À chaque live, le lien part tout seul avec le webhook « {discord.name} ». À la fin, le message devient « Le live est terminé ».</p>
            <button className="soft" onClick={forget}>Ne plus envoyer</button>
          </>
        ) : (
          <>
            <p className="hint">Le lien de chaque live y sera envoyé tout seul. À faire une seule fois.</p>
            <ol>
              <li>Dans Discord, ouvre les paramètres du salon (la roue dentée).</li>
              <li>Va dans Intégrations, puis Webhooks, et crée un webhook.</li>
              <li>Copie son URL et colle-la ici.</li>
            </ol>
            <form className="field" onSubmit={submit}>
              <input id="webhook" type="password" autoFocus value={url} onChange={e => setUrl(e.target.value)} placeholder="URL du webhook" aria-label="URL du webhook" autoComplete="off" />
              <button className="go" type="submit" disabled={!url.trim() || busy}>{busy ? 'Vérification…' : 'Relier'}</button>
            </form>
            {error ? <p className="error" role="alert">{error}</p> : <p className="hint">Garde cette URL pour toi : elle permet d’écrire dans le salon. Elle reste chiffrée sur ton PC.</p>}
          </>
        )}
      </motion.section>
    </motion.div>
  );
}

/* ================= Diffuser ================= */
function StreamMode({ s, coding, mates, inviteMate, config, guide, inviting, setInviting }) {
  const [sources, setSources] = useState(null);
  const [kind, setKind] = useState(coding ? 'window' : 'screen');
  const [sourceId, setSourceId] = useState(null);
  const [quality, setQuality] = useState(() => (coding ? 'texte' : QUALITIES[load('quality')] ? load('quality') : '1080p60'));
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => { if (quality !== 'texte') save('quality', quality); }, [quality]); // « Texte net » ne devient jamais le choix par défaut : trop saccadé pour un jeu
  const imgRef = useRef();
  const elapsed = useElapsed(s.live?.startedAt);
  const disabled = !config?.configured;

  const refresh = async () => {
    setRefreshing(true);
    const list = await window.api.listSources();
    setSources(list); setRefreshing(false);
    setSourceId(id => (list.some(x => x.id === id) ? id : list.find(x => x.screen !== coding)?.id ?? list[0]?.id ?? null));
  };
  useEffect(() => { if (!s.live) refresh(); }, [!!s.live]);
  const tiles = s.live ? [{ who: ME, stream: s.view }, ...s.screens] : [];
  const stage = useStage(tiles, ME, true);
  const [heard, setHeard] = useState(null); // l'hôte joue : il choisit s'il veut entendre un ami
  const audioRef = useRef();
  useDiet(s.screens, { main: stage.main, grid: stage.grid, heard, sleepy: true });
  useSound(audioRef, s.screens, heard, 1);
  const [switcher, setSwitcher] = useState(false);
  const [desk, setDesk] = useState(false);
  useEffect(() => { if (!s.live) { setSwitcher(false); setDesk(false); } }, [!!s.live]);
  useEffect(() => { if (inviting) setDesk(false); }, [inviting]);
  useEffect(() => { if (s.lost) { setInviting(false); setDesk(false); setSwitcher(true); } }, [s.lost]);

  const selected = sources?.find(x => x.id === sourceId);
  useAmbient(s.live ? stage.mainRef : imgRef, s.live ? 'live' : sourceId);
  const shown = (sources || []).filter(x => (kind === 'screen' ? x.screen : !x.screen));
  const target = s.live ? QUALITIES[s.live.quality].fps : 0;
  const sending = s.stats && s.stats.fps > 0; // vrai dès que quelqu'un regarde, Vue d'un ami comprise
  const health = !sending ? 'idle' : s.stats.fps >= target * 0.8 ? 'good' : s.stats.fps >= target * 0.5 ? 'mid' : 'bad';

  return (
    <main className="stage">
      <Glow />
      {/* Le grand moment : au passage en direct, l'image recule puis s'ouvre en plein cadre */}
      <motion.div className="picture" animate={s.live ? { scale: [0.9, 1], borderRadius: ['34px', '0px'] } : { scale: 1 }} transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}>
        {s.live
          ? <Screens tiles={tiles} main={stage.main} grid={stage.grid} els={stage.els} marks={s.marks} marksOn={ME} heard={heard} onPick={stage.pick} onHear={setHeard} onStop={s.cut} />
          : selected && <motion.img key={selected.id} ref={imgRef} src={selected.thumb} alt={'Aperçu : ' + selected.name} initial={{ opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }} />}
      </motion.div>
      <audio ref={audioRef} autoPlay />
      <AnimatePresence>{!s.live && <motion.div key="shade" className="shade" exit={{ opacity: 0 }} />}</AnimatePresence>

      <div className="top">
        {s.live && (
          <>
            {s.paused ? <span className="chip rest">En pause, ton écran est caché</span> : <span className="chip red"><i className="live-dot" />En direct</span>}
            <span className={'chip stats ' + health} title={sending ? `${(s.stats.kbps / 1000).toFixed(1)} Mbit/s` : undefined}>
              <Icon name="signal" size={14} />{sending ? `${s.stats.width}×${s.stats.height}, ${s.stats.fps} i/s` : 'En attente d’un ami'}
            </span>
            {s.live.hdr && !s.paused && <span className="chip hdr" title="Tes amis voient les bonnes couleurs, même sans écran HDR">HDR converti</span>}
          </>
        )}
        <div className="bubbles">
          <AnimatePresence>
            {s.live && s.viewers.slice(0, 5).map(v => (
              <motion.span key={v} layout className="bubble" style={{ '--c': avatarColor(v) }} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4 }} transition={spring}>
                <Avatar id={v} size={34} />{displayName(v)}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence>{guide}</AnimatePresence>
      {config && !config.configured && <p className="notice"><Icon name="alert" size={16} />Remplis le fichier <code>.env</code> avec tes clés LiveKit, puis relance l’appli.</p>}

      <AnimatePresence mode="wait">
        {!s.live ? (
          <motion.section key="pick" className="pick" {...rise}>
            <div className="pick-head">
              <h1>{selected ? selected.name : sources ? 'Rien à montrer' : 'Un instant…'}</h1>
              {selected?.hdr && <span className="chip hdr" title="Converti pour que tes amis voient les bonnes couleurs">HDR</span>}
            </div>
            <div className="pick-tools">
              <div className="seg">
                {[['screen', 'Écrans'], ['window', 'Fenêtres']].map(([k, label]) => (
                  <button key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>
                ))}
              </div>
              <button className={'round small' + (refreshing ? ' busy' : '')} onClick={refresh} title="Actualiser" aria-label="Actualiser la liste"><Icon name="refresh" size={17} /></button>
              <div className="seg quality" role="radiogroup" aria-label="Qualité">
                {Object.entries(QUALITIES).map(([k, q]) => (
                  <button key={k} role="radio" aria-checked={k === quality} className={k === quality ? 'on' : ''} title={QUALITY_HINT[k]} onClick={() => setQuality(k)}>{q.label}</button>
                ))}
              </div>
            </div>
            <div className="pick-row">
              <div className="film">
                {shown.map(x => (
                  <button key={x.id} className={'frame' + (x.id === sourceId ? ' on' : '')} title={x.name} aria-label={x.name} aria-pressed={x.id === sourceId} onClick={() => setSourceId(x.id)}>
                    <img src={x.thumb} alt="" /><span>{x.name}</span>
                  </button>
                ))}
                {sources && !shown.length && <p className="none">{kind === 'screen' ? 'Aucun écran trouvé.' : 'Aucune fenêtre ouverte. Lance ton jeu, puis actualise.'}</p>}
              </div>
              <button className="go" onClick={() => s.start(sourceId, quality)} disabled={disabled || s.busy || !sourceId}>
                {s.busy && <span className="spinner" />}{s.busy ? 'Connexion…' : 'Passer en direct'}
              </button>
            </div>
            {s.error && <p className="error">{s.error}</p>}
          </motion.section>
        ) : (
          <motion.div key="bar" className="dock" {...rise}>
            <AnimatePresence>{inviting && <InviteCard s={s} mates={mates} inviteMate={inviteMate} onClose={() => setInviting(false)} />}</AnimatePresence>
            <AnimatePresence>{desk && <IdeasCard ideas={s.ideas} aim={s.aim} onAim={s.setAim} onTake={s.takeIdea} onRefuse={s.refuseIdea} onClose={() => setDesk(false)} />}</AnimatePresence>
            <AnimatePresence>{switcher && <SwitchCard s={s} onClose={() => setSwitcher(false)} onQuality={setQuality} />}</AnimatePresence>
            <div className="bar">
              <span className="time">{elapsed}</span>
              <button className={'round' + (s.muted ? ' off' : '')} onClick={s.toggleMute} disabled={!s.live.hasSound} aria-pressed={s.muted}
                aria-label={s.muted ? 'Remettre le son' : 'Couper le son'} data-tip={!s.live.hasSound ? 'Son du PC indisponible' : s.muted ? 'Remettre le son pour tes amis' : 'Couper le son pour tes amis'}>
                <Icon name={s.muted || !s.live.hasSound ? 'mute' : 'volume'} size={20} />
              </button>
              <button className={'round' + (s.paused ? ' off' : '')} onClick={s.togglePause} disabled={s.changing || s.lost} aria-pressed={s.paused}
                aria-label={s.paused ? 'Reprendre' : 'Mettre en pause'} data-tip={s.paused ? 'Remontrer ton écran' : 'Pause : cache ton écran et coupe le son'}><Icon name={s.paused ? 'play' : 'pause'} size={20} /></button>
              <button className={'round' + (switcher ? ' on' : '')} onClick={() => { setInviting(false); setDesk(false); setSwitcher(v => !v); }} aria-expanded={switcher} aria-label="Changer de fenêtre" data-tip="Changer de fenêtre ou de qualité"><Icon name="swap" size={20} /></button>
              <button className={'round' + (inviting ? ' on' : '')} onClick={() => { setSwitcher(false); setInviting(v => !v); }} aria-expanded={inviting} aria-label="Inviter un ami" data-tip="Inviter un ami"><Icon name="addUser" size={20} /></button>
              <button className={'round' + (desk ? ' on' : '')} onClick={() => { setInviting(false); setSwitcher(false); setDesk(v => !v); }} aria-expanded={desk} aria-label="Idées de tes amis" data-tip="Idées et pointeur"><Icon name="bulb" size={20} />{s.ideas.length > 0 && <i className="count">{s.ideas.length}</i>}</button>
              {tiles.length > 1 && <GridButton view={stage} />}
              <button className="round" onClick={() => window.api.openPreview(s.live.roomName)} aria-label="Voir comme un ami" data-tip="Voir comme un ami"><Icon name="eye" size={20} /></button>
              <button className="stop" onClick={s.stop}>Arrêter</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

/* Regarder une vidéo à plusieurs : l'hôte se sert du lecteur, les amis suivent */
function PartyMode({ s, hidden, covered, query, mates, inviteMate, inviting, setInviting, onLive, onShow }) {
  const toast = useToast();
  const [browsing, setBrowsing] = useState(false);
  const [state, setState] = useState(-1);
  const tube = useRef();
  const stage = useRef();
  const on = useRef(true);
  const elapsed = useElapsed(s.live?.startedAt);
  const live = s.live?.party ? s.live : null;
  useEffect(() => {
    if (!live) return;
    on.current = true;
    live.follow(() => { const n = tube.current?.now(); return n?.id && { id: n.id, t: n.t, on: on.current }; });
  }, [live]);
  const changed = st => {
    setState(st);
    if (st !== 3 && st !== -1) on.current = st === 1; // pendant un chargement, rien ne change pour les amis
    live?.tell();
  };
  const pick = film => { setBrowsing(false); if (live) tube.current.do('loadVideoById', film.id, film.t); else s.startParty(film); };
  const failed = code => toast(code === 'file' ? 'Ce site refuse que sa vidéo soit lue ailleurs. Choisis-en une autre' : code === 100 ? 'Cette vidéo n’existe plus, ou elle est privée' : 'YouTube interdit de lire cette vidéo ailleurs que sur son site. Choisis-en une autre', 'warn');

  return (
    <main ref={stage} className={'stage' + (live ? ' cinema' : '')} style={hidden ? { display: 'none' } : undefined}>
      <Glow />
      {live && <Player ref={tube} id={live.film.id} t={live.film.t} controls onChange={changed} onError={failed} />}
      {live && browsing && !hidden && <Browse covered={covered} onPick={pick} onClose={() => setBrowsing(false)} />}
      {!live ? (
        s.live || s.busy || s.error ? (
          <motion.section className="card join" {...rise}>
            <h1>Vidéo à plusieurs</h1>
            {s.live ? <><p className="hint">Tu es déjà en direct. Arrête ton live pour lancer une vidéo ensemble.</p><button className="go" onClick={onLive}>Revenir au live</button></>
              : s.busy ? <p className="hint wait"><span className="spinner" />Je prépare le salon…</p>
              : <><p className="error">{s.error}</p><button className="go" onClick={s.clearError}>Choisir une vidéo</button></>}
          </motion.section>
        ) : !hidden && <Browse key={query} query={query} covered={covered} onPick={pick} onShow={onShow} />
      ) : (
        <>
          <div className="top">
            <span className="chip red"><i className="live-dot" />Ensemble</span>
            <span className="chip stats">{s.viewers.length ? `${s.viewers.length} ${s.viewers.length > 1 ? 'amis regardent' : 'ami regarde'} avec toi` : 'En attente d’un ami'}</span>
          </div>
          <div className="dock">
            <AnimatePresence>{inviting && <InviteCard s={s} mates={mates} inviteMate={inviteMate} onClose={() => setInviting(false)} />}</AnimatePresence>
            <div className="bar">
              <span className="time">{elapsed}</span>
              <button className="round" onClick={() => tube.current.do(state === 1 ? 'pauseVideo' : 'playVideo')} aria-label={state === 1 ? 'Pause pour tout le monde' : 'Lecture pour tout le monde'} data-tip={state === 1 ? 'Pause pour tout le monde' : 'Lecture pour tout le monde'}><Icon name={state === 1 ? 'pause' : 'play'} size={20} /></button>
              <button className="soft" onClick={() => { setInviting(false); setBrowsing(true); }}>Changer de vidéo</button>
              <button className={'round' + (inviting ? ' on' : '')} onClick={() => setInviting(v => !v)} aria-expanded={inviting} aria-label="Inviter un ami" data-tip="Inviter un ami"><Icon name="addUser" size={20} /></button>
              <button className="round" onClick={() => stage.current.requestFullscreen()} aria-label="Plein écran" data-tip="Plein écran (Échap pour sortir)"><Icon name="expand" size={20} /></button>
              <button className="stop" onClick={s.stop}>Arrêter</button>
            </div>
          </div>
        </>
      )}
    </main>
  );
}

/* Changer de fenêtre ou de qualité sans couper le live. Un clic suffit. */
function SwitchCard({ s, title, onClose, onQuality, children }) {
  const [list, setList] = useState(null);
  const [kind, setKind] = useState(() => (!s.live.sourceId || s.live.sourceId.startsWith('screen') ? 'screen' : 'window'));
  const refresh = () => { setList(null); window.api.listSources().then(setList); };
  useEffect(refresh, []);
  const shown = (list || []).filter(x => (kind === 'screen' ? x.screen : !x.screen));
  const pick = async id => { if (await s.change(id, s.live.quality)) onClose(); };
  const setQ = async k => { if (await s.change(s.live.sourceId, k)) onQuality(k); };
  return (
    <motion.section className="card swapper" aria-label="Changer de fenêtre" aria-busy={s.changing} {...rise}>
      <header><h2>{title || (s.changing ? 'Changement en cours…' : s.lost ? 'Choisis quoi montrer' : 'Montrer autre chose')}</h2><button className="round small" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button></header>
      <div className="pick-tools">
        <div className="seg">
          {[['screen', 'Écrans'], ['window', 'Fenêtres']].map(([k, label]) => <button key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>)}
        </div>
        <button className={'round small' + (list ? '' : ' busy')} onClick={refresh} title="Actualiser" aria-label="Actualiser la liste"><Icon name="refresh" size={17} /></button>
      </div>
      <div className="grid">
        {shown.map(x => (
          <button key={x.id} className={'frame' + (x.id === s.live.sourceId && !s.lost ? ' on' : '')} disabled={s.changing || (x.id === s.live.sourceId && !s.lost)} title={x.name} aria-label={'Montrer ' + x.name} onClick={() => pick(x.id)}>
            <img src={x.thumb} alt="" /><span>{x.name}</span>
          </button>
        ))}
        {!shown.length && <p className="none">{!list ? 'Un instant…' : kind === 'screen' ? 'Aucun écran trouvé.' : 'Aucune fenêtre ouverte.'}</p>}
      </div>
      {!s.lost && <div className="seg quality" role="radiogroup" aria-label="Qualité du live">
        {Object.entries(QUALITIES).map(([k, q]) => <button key={k} role="radio" aria-checked={k === s.live.quality} disabled={s.changing} className={k === s.live.quality ? 'on' : ''} title={QUALITY_HINT[k]} onClick={() => k !== s.live.quality && setQ(k)}>{q.label}</button>)}
      </div>}
      {children}
    </motion.section>
  );
}

/* Carte d'invitation, au-dessus de la barre du live */
function InviteCard({ s, mates, inviteMate, onClose }) {
  const [pseudo, setPseudo] = useState('');
  const [copied, setCopied] = useState('');
  const submit = async e => { e.preventDefault(); await s.invite(pseudo); setPseudo(''); };
  const copy = async (text, key) => { await window.api.copy(text); setCopied(key); setTimeout(() => setCopied(''), 1400); };
  const pending = s.invites.filter(i => !s.viewers.includes(i.name));
  const known = s.friends.filter(f => !s.viewers.some(v => displayName(v) === f) && !pending.some(i => displayName(i.name) === f));

  return (
    <motion.section className="card" aria-label="Inviter un ami" initial={{ opacity: 0, y: 14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: 0.96 }} transition={spring}>
      <header><h2>{s.groupLink || s.preparing ? 'Inviter le groupe' : 'Inviter un ami'}</h2><button className="round small" onClick={onClose} aria-label="Masquer l’invitation"><Icon name="close" size={16} /></button></header>
      {mates.length > 0 && (
        <div className="known">
          {mates.map(f => <span key={f.id}><button className="mate" onClick={() => inviteMate(f)} title={`Envoyer une invitation à ${f.name}`}><Avatar id={f.name} size={24} />{f.name}</button></span>)}
        </div>
      )}
      {s.groupLink && (
        <>
          <div className="field"><input readOnly value={s.groupLink} aria-label="Lien du groupe" onFocus={e => e.target.select()} />
            <button className="go" onClick={() => copy(s.groupLink, 'g')}>{copied === 'g' ? 'Copié' : 'Copier'}</button></div>
          <p className="hint">{s.sent ? 'Envoyé dans votre salon Discord. Tes amis n’ont plus qu’à cliquer.' : 'Lien déjà copié : colle-le dans votre salon Discord. Le même sert à tout le monde.'}</p>
        </>
      )}
      {s.preparing && !s.groupLink && <p className="hint wait"><span className="spinner" />Je prépare le lien, une dizaine de secondes…</p>}
      {!s.groupLink && !s.preparing && <><form className="field" onSubmit={submit}>
        <input id="pseudo" autoFocus value={pseudo} onChange={e => setPseudo(e.target.value)} placeholder="Son pseudo" aria-label="Son pseudo" maxLength={24} autoComplete="off" />
        <button className="go" type="submit">Copier le lien</button>
      </form>
      <p className="hint">Le lien s’ouvre dans son navigateur. Il en faut un par ami.</p></>}
      {!s.groupLink && !s.preparing && known.length > 0 && (
        <div className="known">
          {known.map(f => (
            <span key={f}><button onClick={() => s.invite(f)} title={`Copier un lien pour ${f}`}><Avatar id={f} size={24} />{f}</button>
              <button className="x" onClick={() => s.forget(f)} aria-label={`Retirer ${f} de la liste`} title="Retirer"><Icon name="close" size={12} /></button></span>
          ))}
        </div>
      )}
      {!s.live?.party && <Switch label="Mes amis peuvent diffuser aussi" hint="Leur écran s’affiche à côté du tien" on={s.salon} set={s.setSalon} />}
      {pending.length > 0 && (
        <ul className="pending">
          {pending.map(i => (
            <li key={i.name}>
              <Avatar id={i.name} size={32} /><span>{displayName(i.name)}<small>Pas encore arrivé</small></span>
              <button className="round small" title="Recopier le lien" aria-label="Recopier le lien" onClick={() => copy(i.link, i.name + 'l')}><Icon name={copied === i.name + 'l' ? 'check' : 'link'} size={15} /></button>
              <button className="round small" title="Copier le code pour l’appli" aria-label="Copier le code pour l’appli" onClick={() => copy(i.code, i.name + 'c')}><Icon name={copied === i.name + 'c' ? 'check' : 'copy'} size={15} /></button>
            </li>
          ))}
        </ul>
      )}
    </motion.section>
  );
}

/* ================= Regarder ================= */
// autoCode : fenêtre d'aperçu. getCode : page web des amis, où le pseudo suffit pour obtenir un accès.
// mini, onMini, onLeave : fenêtre d'un ami, qui peut se réduire dans un coin.
/** Branche le son de l'écran écouté. */
function useSound(ref, screens, heard, volume, muted) {
  const track = screens.find(x => x.who === heard)?.audio;
  useEffect(() => { const el = ref.current; if (!el || !track) return; track.attach(el); return () => track.detach(el); }, [track]);
  useEffect(() => { if (ref.current) { ref.current.volume = volume; ref.current.muted = !!muted; } }, [volume, muted, track]); // LiveKit remet le son quand la piste arrive
}

/** Un ami qui diffuse à son tour. */
function useShare(session) {
  const toast = useToast();
  const [live, setLive] = useState(null);
  const ref = useRef(null);
  const [quality, setQuality] = useState(() => (QUALITIES[load('quality')] ? load('quality') : '1080p60'));
  const [view, setView] = useState(null);
  const [changing, setChanging] = useState(false);
  const [lost, setLost] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const clear = () => { ref.current = null; setLive(null); setView(null); setLost(false); setPaused(false); setMuted(false); };
  const stop = () => { ref.current?.stop(); clear(); };
  useEffect(() => () => ref.current?.stop(), []);
  const change = async (sourceId, q) => {
    if (changing) return false;
    if (!live && !sourceId) { setQuality(q); return true; } // qualité choisie avant de commencer
    setChanging(true);
    const room = session.current;
    try {
      if (live) {
        await live.change(sourceId, q); setQuality(live.quality);
        if (lost) { await live.pause(false); setPaused(false); setLost(false); }
      } else {
        const l = await room.join({ sourceId, quality: q, onView: setView, onLost: () => { setPaused(true); setLost(true); toast('Plus rien à montrer. Les autres voient un écran de pause', 'warn'); }, onStopped: () => { clear(); toast('Ton ami a coupé ta diffusion', 'warn'); } });
        if (session.current !== room) { l.stop(); return false; } // parti entre-temps
        ref.current = l; setLive(l); setView(l.media);
        toast('Tu diffuses dans le salon', 'ok');
        if (l.audioError) toast('Le son du PC n’est pas capturé, seule l’image part', 'warn');
      }
      return true;
    } catch (e) { toast(e.message || String(e), 'warn'); return false; } finally { setChanging(false); }
  };
  return {
    on: !!live, view, changing, lost, paused, muted, stop, change, live: live || { sourceId: '', quality },
    togglePause: async () => { try { await live.pause(!paused); setPaused(!paused); } catch (e) { toast(e.message || String(e), 'warn'); } },
    toggleMute: () => { live.setMuted(!muted); setMuted(!muted); },
  };
}

export function WatchMode({ autoCode, getCode, hostName = 'Hôte', mini, onMini, onLeave }) {
  const toast = useToast();
  const [code, setCode] = useState(() => autoCode || (getCode ? load('pseudo', '') : ''));
  const [desk, setDesk] = useState(null); // { aim } si l'hôte accepte idées et repères
  const [marks, addMark] = useMarks();
  const [ideas, setIdeas] = useState([]);
  const [writing, setWriting] = useState(false);
  const [film, setFilm] = useState(null); // vidéo YouTube de l'hôte
  const [recv, setRecv] = useState(null); // ce qui arrive vraiment : résolution et images/s
  const [state, setState] = useState('idle'); // idle | joining | live | ended
  const [error, setError] = useState('');
  const [volume, setVolume] = useState(() => load('volume', 1));
  const [muted, setMuted] = useState(!!mini); // en petit, on est occupé : le son attend
  const [screens, setScreens] = useState([]);
  const known = useRef(null); // ceux qu'on a déjà vus diffuser
  const audioRef = useRef();
  const screenRef = useRef();
  const session = useRef(null);
  const mine = useShare(session);
  const [picking, setPicking] = useState(false);
  const tiles = [...screens, ...(mine.on ? [{ who: ME, stream: mine.view }] : [])].map(x => (x.who === 'hote' ? { ...x, name: hostName } : x));
  const stage = useStage(tiles, 'hote', false);
  const videoRef = stage.mainRef;
  const [heardPick, setHeard] = useState('hote');
  const heard = screens.some(x => x.who === heardPick) ? heardPick : heardPick && screens.some(x => x.who === 'hote') ? 'hote' : null;
  useDiet(screens, { main: stage.main, grid: stage.grid, mini, heard, sleepy: mine.on });
  useSound(audioRef, screens, heard, volume, muted);
  const show = who => { stage.pick(who); if (who !== ME) setHeard(who); }; // le son suit l'image

  useAmbient(videoRef, state);
  useEffect(() => () => session.current?.stop(), []);
  useEffect(() => save('volume', volume), [volume]);

  // Mesure de ce qui est reçu, chaque seconde
  useEffect(() => {
    if (state !== 'live') { setRecv(null); return; }
    let last = null;
    const t = setInterval(() => {
      const v = videoRef.current;
      const frames = v?.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
      const now = performance.now();
      if (last && v?.videoWidth) setRecv({ w: v.videoWidth, h: v.videoHeight, fps: Math.round(((frames - last.frames) * 1000) / (now - last.now)) });
      last = { frames, now };
    }, 1000);
    return () => clearInterval(t);
  }, [state]);

  // Fenêtre d'aperçu : on rejoint tout seul
  useEffect(() => { if (autoCode) join(null, autoCode); }, []);

  const join = async (e, forced) => {
    e?.preventDefault();
    setState('joining'); setError('');
    if (getCode) save('pseudo', code);
    try {
      session.current = await watchStream(forced || (getCode ? await getCode(code) : code), {
        onFilm: setFilm,
        onScreens: list => {
          for (const x of list) if (known.current && x.who !== 'hote' && !known.current.has(x.who)) toast(`${displayName(x.who)} diffuse aussi`, 'ok');
          known.current = new Set([...(known.current || []), ...list.map(x => x.who)].filter(w => list.some(x => x.who === w)));
          setScreens(list);
        },
        onMode: setDesk, onMark: addMark,
        onAnswer: (ref, ok) => { setIdeas(l => l.map(i => (i.ref === ref ? { ...i, state: ok ? 'yes' : 'no' } : i))); toast(ok ? 'Ton idée est retenue' : 'Ton idée n’est pas retenue', ok ? 'ok' : 'info'); },
        onEnded: () => setState(st => (st === 'live' ? 'ended' : st)),
      });
      setState('live');
      if (!forced) toast('Tu regardes le stream', 'ok');
    } catch (err) {
      setError(err.message || String(err)); setState('idle');
    }
  };
  const grow = () => { onMini(false); setMuted(false); };
  // Petite fenêtre : le geste est suivi par electron/popups.cjs, qui la range ensuite dans un coin
  const hand = what => e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.stopPropagation();
    const el = e.currentTarget, move = () => window.api.viewerHand('move');
    el.setPointerCapture(e.pointerId); window.api.viewerHand(what);
    const end = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); window.api.viewerHand('drop'); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };
  // Petite fenêtre : quand le stream s'arrête, elle s'en va toute seule
  useEffect(() => { if (mini && state === 'ended') { const t = setTimeout(onLeave, 4000); return () => clearTimeout(t); } }, [mini, state]);
  useEffect(() => { if (state !== 'live') { setFilm(null); setDesk(null); setIdeas([]); setWriting(false); setPicking(false); mine.stop(); setScreens([]); known.current = null; } }, [state]);
  useEffect(() => { if (mine.lost) { setWriting(false); setPicking(true); } }, [mine.lost]);
  const aiming = !!desk?.aim && !mini && !film && state === 'live' && !stage.grid && stage.main === 'hote';
  const point = e => {
    const f = aiming && frameOf(videoRef.current);
    if (!f) return;
    const b = videoRef.current.getBoundingClientRect(), x = (e.clientX - b.left - f.x) / f.w, y = (e.clientY - b.top - f.y) / f.h;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) session.current.desk.point(x, y);
  };
  const propose = async text => {
    try { const ref = await session.current.desk.idea(text); setIdeas(l => [{ ref, text: clean(text), state: 'sent' }, ...l]); return true; }
    catch { toast('Idée non envoyée, réessaie', 'warn'); return false; }
  };
  const leave = () => { if (onLeave) return onLeave(); session.current?.stop(); session.current = null; setState('idle'); };
  const paste = async () => { try { setCode((await navigator.clipboard.readText()).trim()); } catch { /* collage manuel */ } };

  const full = () => (document.fullscreenElement ? document.exitFullscreen() : screenRef.current?.requestFullscreen?.());

  return (
    <main className={'stage' + (state === 'live' ? ' playing' : '') + (film ? ' cinema' : '') + (aiming ? ' aiming' : '')} ref={screenRef} onDoubleClick={() => state === 'live' && !aiming && (mini ? grow() : full())}>
      <Glow />
      <div className="picture" onClick={point}><Screens tiles={tiles} main={stage.main} grid={stage.grid} mini={mini} els={stage.els} marks={marks} marksOn="hote" heard={muted ? null : heard} onPick={show} onHear={w => { setHeard(w); if (w) setMuted(false); }} /></div>
      {film && <FollowTube film={film} volume={volume} muted={muted} onError={code => toast(code === 'file' ? 'Cette vidéo ne s’ouvre pas chez toi. Préviens ton ami' : 'YouTube refuse de lire cette vidéo ici', 'warn')} />}
      <audio ref={audioRef} autoPlay />

      <AnimatePresence>
        {mini && state !== 'live' && <p key="mini" className="mini-note">{error || (state === 'ended' ? 'Le stream est fini' : 'Connexion…')}</p>}
        {!mini && state !== 'live' && (
          <motion.form key="join" className="card join" onSubmit={join} initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring}>
            <h1>{state === 'ended' ? 'Le stream est fini' : getCode ? 'Ton ami est en direct' : 'Regarder un ami'}</h1>
            <p className="hint">{getCode ? (state === 'ended' ? 'S’il relance, demande-lui le nouveau lien.' : 'Écris ton pseudo pour qu’il sache que tu es là.') : state === 'ended' ? 'Ton ami a arrêté. Colle un nouveau code pour en rejoindre un autre.' : 'Colle le code qu’il t’a envoyé. S’il t’a envoyé un lien, ouvre-le dans ton navigateur.'}</p>
            <div className="field">
              <input id="code" value={code} onChange={e => setCode(e.target.value)} placeholder={getCode ? 'Ton pseudo' : 'Code d’invitation'} aria-label={getCode ? 'Ton pseudo' : 'Code d’invitation'} maxLength={getCode ? 24 : undefined} autoComplete="off" />
              {!getCode && <button type="button" className="soft" onClick={paste}>Coller</button>}
            </div>
            <button className="go" type="submit" disabled={(!getCode && !code.trim()) || state === 'joining'}>
              {state === 'joining' && <span className="spinner" />}{state === 'joining' ? 'Connexion…' : 'Regarder'}
            </button>
            {error && <p className="error">{error}</p>}
          </motion.form>
        )}
      </AnimatePresence>

      {mini && (
        <>
          {/* Un voile unique : on attrape la fenêtre n'importe où, et les commandes n'apparaissent qu'au survol */}
          <div className="pip" onPointerDown={hand('grab')} onDoubleClick={e => { e.stopPropagation(); grow(); }}>
            <button className="pip-btn tl" onClick={onLeave} aria-label="Quitter le stream" title="Quitter le stream"><Icon name="close" size={17} /></button>
            <button className="pip-btn tr" onClick={grow} aria-label="Agrandir" title="Agrandir"><Icon name="grow" size={17} /></button>
            {state === 'live' && <button className="pip-btn mid" onClick={() => setMuted(m => !m)} aria-label={muted ? 'Remettre le son' : 'Couper le son'} title={muted ? 'Remettre le son' : 'Couper le son'}><Icon name={muted ? 'mute' : 'volume'} size={24} /></button>}
            <i className="sizer" onPointerDown={hand('left')} title="Changer la taille" /><i className="sizer r" onPointerDown={hand('right')} title="Changer la taille" />
          </div>
        </>
      )}
      {!mini && state === 'live' && (
        <>
          <div className="top">
            <span className="chip red"><i className="live-dot" />{film ? 'Ensemble' : 'En direct'}</span>
            {film && !film.on && <span className="chip stats">En pause par ton ami</span>}
            {aiming && <span className="chip stats">Clique sur l’image pour montrer</span>}
            {recv && !film && <span className="chip stats recv good"><Icon name="signal" size={14} />Reçu : {recv.w}×{recv.h}, {recv.fps} i/s</span>}
          </div>
          <div className="dock auto">
            <AnimatePresence>{picking && (
              <SwitchCard key={mine.on ? 'on' : 'off'} s={mine} title={mine.on ? undefined : mine.changing ? 'Connexion…' : 'Que veux-tu montrer ?'} onClose={() => setPicking(false)} onQuality={() => {}}>
                {mine.on && <div className="share-row">
                  <button className="soft" onClick={mine.togglePause} disabled={mine.changing || mine.lost}>{mine.paused ? 'Reprendre' : 'Mettre en pause'}</button>
                  <button className="soft" onClick={mine.toggleMute} disabled={!mine.live.hasSound}>{mine.muted ? 'Remettre mon son' : 'Couper mon son'}</button>
                  <button className="stop" onClick={() => { mine.stop(); setPicking(false); }}>Arrêter de diffuser</button>
                </div>}
              </SwitchCard>)}</AnimatePresence>
            <AnimatePresence>{writing && <IdeaForm sent={ideas} onSend={propose} onClose={() => setWriting(false)} />}</AnimatePresence>
            <div className="bar">
              <button className="round" onClick={() => setMuted(m => !m)} aria-label={muted ? 'Remettre le son' : 'Couper le son'} data-tip={muted ? 'Remettre le son' : 'Couper le son'}><Icon name={muted || volume === 0 ? 'mute' : 'volume'} size={20} /></button>
              <input id="volume" type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={e => { setVolume(+e.target.value); setMuted(false); }} aria-label="Volume" />
              {desk && <button className={'round' + (writing ? ' on' : '')} onClick={() => { setPicking(false); setWriting(v => !v); }} aria-expanded={writing} aria-label="Proposer une idée" data-tip="Proposer une idée"><Icon name="bulb" size={20} /></button>}
              {window.api && (desk?.salon || mine.on) && !PREVIEW_CODE && <button className={'round' + (picking || mine.on ? ' on' : '')} onClick={() => { setWriting(false); setPicking(v => !v); }} aria-expanded={picking} aria-label={mine.on ? 'Ma diffusion' : 'Diffuser aussi'} data-tip={mine.on ? 'Ma diffusion' : 'Diffuser aussi'}><Icon name="monitor" size={20} /></button>}
              {tiles.length > 1 && <GridButton view={stage} />}
              <button className="round" onClick={full} aria-label="Plein écran" data-tip="Plein écran"><Icon name="expand" size={20} /></button>
              {onMini && <button className="round" onClick={() => onMini(true)} aria-label="Mettre en petit" data-tip="Mettre en petit"><Icon name="shrink" size={20} /></button>}
              <button className="stop" onClick={leave}>Quitter</button>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
