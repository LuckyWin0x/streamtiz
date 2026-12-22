// Regarder une vidéo à plusieurs (YouTube, ou un fichier vidéo trouvé sur un site) : chacun la lit chez soi, en pleine qualité.
// Seules la position et l'état (lecture ou pause) de l'hôte voyagent, donc presque rien à envoyer.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Room, RoomEvent } from 'livekit-client';

const YT = 'https://www.youtube-nocookie.com';
const TOPIC = 'film';
const isId = id => /^[\w-]{11}$/.test(id);
const isFile = id => typeof id === 'string' && id.length <= 2000 && /^https:\/\/[^\s/]+\//.test(id); // l'adresse d'un fichier vidéo

/** Lit un lien YouTube : { id, t } ou null. */
export function parseVideo(text) {
  const raw = text.trim();
  if (isId(raw)) return { id: raw, t: 0 };
  let u;
  try { u = new URL(/^https?:/.test(raw) ? raw : 'https://' + raw); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const id = host === 'youtu.be' ? u.pathname.slice(1, 12)
    : /^youtube(-nocookie)?\.com$/.test(host) ? u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/)?.[1] : null;
  if (!id || !isId(id)) return null;
  const [, h, m, s] = (u.searchParams.get('t') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/) || [];
  return { id, t: (+h || 0) * 3600 + (+m || 0) * 60 + (+s || 0) };
}

/** Le lecteur YouTube officiel. ref.do('playVideo') le commande, ref.now() dit où il en est. */
export const Tube = forwardRef(function Tube({ id, t = 0, controls, onChange, onError }, ref) {
  const frame = useRef();
  const info = useRef({});
  const cb = useRef(); cb.current = { onChange, onError };
  const [src] = useState(() => `${YT}/embed/${id}?${new URLSearchParams({ enablejsapi: 1, autoplay: 1, playsinline: 1, rel: 0, start: Math.floor(t), controls: controls ? 1 : 0, disablekb: controls ? 0 : 1, fs: 0 })}`);
  const send = msg => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), YT);
  useImperativeHandle(ref, () => ({
    do: (func, ...args) => send({ event: 'command', func, args }),
    now: () => {
      const i = info.current;
      return { id: i.videoData?.video_id, t: (i.currentTime || 0) + (i.playerState === 1 ? (performance.now() - i.at) / 1000 : 0), state: i.playerState, volume: i.volume, muted: i.muted };
    },
  }), []);
  useEffect(() => {
    const h = e => {
      if (e.origin !== YT || e.source !== frame.current?.contentWindow) return;
      let d; try { d = JSON.parse(e.data); } catch { return; }
      if (d.event === 'onError') return cb.current.onError?.(d.info);
      if (!d.info || typeof d.info !== 'object') return;
      const before = info.current.playerState;
      Object.assign(info.current, d.info);
      if ('currentTime' in d.info || 'playerState' in d.info) info.current.at = performance.now();
      if (info.current.playerState !== before) cb.current.onChange?.(info.current.playerState);
    };
    addEventListener('message', h);
    return () => removeEventListener('message', h);
  }, []);
  // referrerPolicy : YouTube exige de savoir quel site affiche la vidéo. Seul le nom du site part, jamais le lien secret du salon.
  return <iframe className="tube" ref={frame} src={src} title="Vidéo YouTube" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => send({ event: 'listening', id: 1, channel: 'widget' })} />;
});

/** Un fichier vidéo trouvé sur un site : mêmes commandes que le lecteur YouTube. */
const Clip = forwardRef(function Clip({ id, t = 0, controls, onChange, onError }, ref) {
  const v = useRef();
  const st = useRef(-1);
  const say = n => { if (st.current !== n) { st.current = n; onChange?.(n); } };
  useImperativeHandle(ref, () => ({
    do: (f, a) => {
      const e = v.current; if (!e) return;
      if (f === 'playVideo') e.play().catch(() => {});
      if (f === 'pauseVideo') e.pause();
      if (f === 'seekTo') e.currentTime = a;
      if (f === 'setVolume') e.volume = a / 100;
      if (f === 'mute') e.muted = true;
      if (f === 'unMute') e.muted = false;
    },
    now: () => ({ id, t: v.current?.currentTime || 0, state: v.current?.readyState ? st.current : undefined, volume: (v.current?.volume ?? 1) * 100, muted: v.current?.muted }),
  }), [id]);
  return <video className="tube" ref={v} src={id} autoPlay playsInline controls={controls} controlsList="nodownload nofullscreen" disablePictureInPicture
    onLoadedMetadata={e => { if (t) e.target.currentTime = t; }} onPlaying={() => say(1)} onPause={() => say(2)} onEnded={() => say(0)} onWaiting={() => say(3)} onError={() => onError?.('file')} />;
});

/** Le bon lecteur selon la vidéo. Passer de YouTube à un fichier (ou l'inverse) change de lecteur. */
export const Player = forwardRef(function Player({ id, t, ...rest }, ref) {
  const [cur, setCur] = useState({ id, t });
  const inner = useRef(), shown = useRef(cur); shown.current = cur;
  useImperativeHandle(ref, () => ({
    do: (f, a, b) => {
      if (f !== 'loadVideoById') return inner.current?.do(f, a, b);
      if (isId(a) && isId(shown.current.id)) inner.current?.do(f, a, b); else setCur({ id: a, t: b });
    },
    now: () => inner.current?.now(),
  }), []);
  return isId(cur.id) ? <Tube key="yt" ref={inner} id={cur.id} t={cur.t} {...rest} /> : <Clip key={cur.id} ref={inner} id={cur.id} t={cur.t} {...rest} />;
});

/** Ouvre le salon de l'hôte. Même forme qu'un live, pour réutiliser les invitations. */
export async function hostParty({ onViewers, onEnded }) {
  const { url, token, room: roomName } = await window.api.createRoom();
  const room = new Room();
  let read = null; // donne l'état du lecteur
  const list = () => [...room.remoteParticipants.values()].map(p => p.identity);
  const tell = () => {
    const s = read?.();
    if (s && room.remoteParticipants.size) room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(s)), { reliable: true, topic: TOPIC }).catch(() => {});
  };
  room.on(RoomEvent.ParticipantConnected, p => { onViewers(list(), { type: 'join', who: p.identity }); tell(); });
  room.on(RoomEvent.ParticipantDisconnected, p => onViewers(list(), { type: 'leave', who: p.identity }));
  room.on(RoomEvent.Disconnected, onEnded);
  await room.connect(url, token);
  const timer = setInterval(tell, 2000);
  return { party: true, roomName, tell, follow: f => { read = f; }, stats: async () => null, stop: () => { clearInterval(timer); room.disconnect(); } };
}

/** Côté ami : écoute l'hôte, et lui seul. */
export function onFilm(room, cb) {
  room.on(RoomEvent.DataReceived, (data, from, _kind, topic) => {
    if (topic !== TOPIC || from?.identity !== 'hote') return;
    try { const f = JSON.parse(new TextDecoder().decode(data)); if ((isId(f.id) || isFile(f.id)) && Number.isFinite(f.t)) cb({ id: f.id, t: Math.max(0, f.t), on: !!f.on, at: performance.now() }); } catch { /* message illisible */ }
  });
}

/** Le lecteur d'un ami : il rattrape l'hôte tout seul. film = dernier état reçu. */
export function FollowTube({ film, volume, muted, onError }) {
  const tube = useRef();
  const want = useRef(); want.current = { film, volume, muted };
  useEffect(() => {
    let id = film.id, moved = 0;
    const tick = () => {
      const { film: f, volume: v, muted: m } = want.current, p = tube.current, n = p?.now();
      if (!n || n.state === undefined) return;
      const goal = f.t + (f.on ? (performance.now() - f.at) / 1000 : 0), t = performance.now();
      if (Math.abs((n.volume ?? 100) - v * 100) > 1) p.do('setVolume', Math.round(v * 100));
      if (!!n.muted !== m) p.do(m ? 'mute' : 'unMute');
      if (f.id !== id) { id = f.id; moved = t; return p.do('loadVideoById', f.id, goal); }
      if (n.state === 3) return; // il charge : on attend
      if (f.on && n.state !== 1) p.do('playVideo');
      if (!f.on && n.state === 1) p.do('pauseVideo');
      if (Math.abs(n.t - goal) > (f.on ? 1 : 0.4) && t - moved > 3000) { moved = t; p.do('seekTo', goal, true); }
    };
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, []);
  return <Player ref={tube} id={film.id} t={film.t} onError={onError} />;
}
