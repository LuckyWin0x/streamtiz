// Toute la partie "réseau" : diffuser son écran, ou regarder celui d'un ami.
import { Room, RoomEvent, Track, AudioPresets } from 'livekit-client';
import { onFilm } from './party.jsx';
import { guestDesk, hostDesk } from './coder.jsx';
import { watchScreens } from './salon.jsx';
import { capturePcAudio } from './pcaudio.js';

// Le serveur demande le profil H.264 42e01f ("Constrained Baseline"), que Chromium encode avec le processeur.
// Le profil 42001f ("Baseline"), lui, passe par la carte graphique et produit une vidéo lisible par les mêmes
// lecteurs. On échange donc les deux noms dans ce qu'on échange avec le serveur : pas de perte en jeu.
const inApp = !!window.api; // dans l'appli, tout le monde peut diffuser ; dans un navigateur, on regarde seulement
const swap = sdp => sdp?.replace(/profile-level-id=(42001f|42e01f)/gi, (_, p) => 'profile-level-id=' + (p.toLowerCase() === '42001f' ? '42e01f' : '42001f'));
const swapped = d => (inApp && d?.sdp ? { type: d.type, sdp: swap(d.sdp) } : d);
const pc = RTCPeerConnection.prototype;
const { createOffer, setLocalDescription, setRemoteDescription } = pc;
pc.createOffer = async function (...a) { return swapped(await createOffer.apply(this, a)); };
pc.setLocalDescription = function (d, ...a) { return setLocalDescription.call(this, swapped(d), ...a); };
pc.setRemoteDescription = function (d, ...a) { return setRemoteDescription.call(this, swapped(d), ...a); };

/** Demande l'image à Windows. Rien au bout de 7 s, ou une erreur : null. */
function firstImage(video) {
  let late = false;
  const ask = navigator.mediaDevices.getDisplayMedia({ video, audio: false }).then(m => {
    if (late) m.getTracks().forEach(t => t.stop()); // arrivée trop tard : on ne garde pas deux captures
    return m;
  }).catch(e => { console.warn('capture :', e.name, e.message); return null; });
  return Promise.race([ask, new Promise(r => setTimeout(() => { late = true; r(null); }, 7000))]);
}

export const QUALITIES = {
  '720p30': { label: '720p, 30 i/s', w: 1280, h: 720, fps: 30, bitrate: 2_500_000 },
  '1080p30': { label: '1080p, 30 i/s', w: 1920, h: 1080, fps: 30, bitrate: 4_500_000 },
  '1080p60': { label: '1080p, 60 i/s', w: 1920, h: 1080, fps: 60, bitrate: 8_000_000 },
  texte: { label: 'Texte net', w: 2560, h: 1440, fps: 15, bitrate: 6_000_000 }, // code et terminal : des détails, peu de mouvement
};

/** Lance un stream : capture l'écran choisi + le son du PC, et l'envoie au salon. */
/** Qualité de départ selon le PC : légère si la carte graphique ne sait pas encoder la vidéo à notre place. */
export async function bestQuality() {
  const easy = async (w, h, framerate, level) => {
    try {
      const contentType = `video/H264;level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=4200${level}`;
      return (await navigator.mediaCapabilities.encodingInfo({ type: 'webrtc', video: { contentType, width: w, height: h, bitrate: 8e6, framerate } })).powerEfficient;
    } catch { return false; }
  };
  if (!(await easy(1920, 1080, 30, '1f'))) return '720p30';
  return navigator.hardwareConcurrency >= 8 && (await easy(1920, 1080, 60, '1f')) ? '1080p60' : '1080p30';
}

/** Capture une source. Un jeu qui charge peut bloquer la carte graphique : on réessaie, puis on capture directement, sans conversion HDR. */
async function grab(sourceId, q, plans = ['natif', 'natif', 'direct']) {
  const constraints = { width: { ideal: q.w }, height: { ideal: q.h }, frameRate: { ideal: q.fps, max: q.fps } };
  for (const plan of plans) {
    const direct = plan === 'direct';
    const { hdr, busy } = await window.api.prepareCapture(sourceId, { w: q.w, h: q.h, fps: q.fps }, direct);
    if (busy) throw new Error('Tu diffuses déjà depuis une autre fenêtre de Streamtiz. Arrête-la d’abord.');
    const media = await firstImage(constraints);
    if (media) { media.getVideoTracks()[0].contentHint = q.fps >= 60 ? 'motion' : q.fps < 30 ? 'text' : 'detail'; return { media, hdr, direct }; } // jeu = fluidité, bureau = netteté
  }
  throw new Error('Windows n’envoie pas l’image. Mets le jeu en « fenêtré sans bordure », ou attends qu’il ait fini de charger, puis réessaie.');
}

/** L'image envoyée pendant une pause ou un changement de source : rien de ton écran n'y apparaît. */
function makeCover(q) {
  const c = document.createElement('canvas'); c.width = q.w; c.height = q.h;
  const g = c.getContext('2d', { alpha: false }), u = q.h / 1080;
  let text = '';
  const draw = () => {
    const bg = g.createLinearGradient(0, 0, c.width, c.height); bg.addColorStop(0, '#262a55'); bg.addColorStop(0.55, '#17181e'); bg.addColorStop(1, '#3a2a2b');
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.save(); g.translate(c.width / 2 - 96 * u, c.height / 2 - 190 * u); g.scale(3 * u, 3 * u);
    g.fillStyle = '#8390ff'; g.beginPath(); g.roundRect(4, 10, 38, 30, 9); g.fill();
    g.fillStyle = '#ff9e7a'; g.beginPath(); g.roundRect(22, 24, 38, 30, 9); g.fill();
    g.fillStyle = '#fff'; g.fill(new Path2D('M31 24H42V31A9 9 0 0133 40H22V33A9 9 0 0131 24Z')); g.restore();
    g.textAlign = 'center'; g.fillStyle = '#eceef4'; g.font = `500 ${72 * u}px "Mona Sans Variable", sans-serif`; g.fillText(text, c.width / 2, c.height / 2 + 110 * u);
  };
  const stream = c.captureStream(5), timer = setInterval(draw, 400); // redessinée pour les amis qui arrivent pendant la pause
  return { stream, say: t => { text = t; draw(); }, stop: () => { clearInterval(timer); stream.getTracks().forEach(t => t.stop()); } };
}

/** Capture et envoie un écran. connect() donne le salon, leave() le quitte (hôte) ou retire l'écran (ami).
    onView(image affichée) : ce que voient les amis. onLost : la fenêtre partagée s'est fermée. */
async function broadcast({ sourceId, quality, connect, leave, onView, onLost }) {
  let q = QUALITIES[quality];
  let media, sound, room, cover, audioError = null, stopped = false, paused = false, muted = false, switching = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    leave();
    media?.getTracks().forEach(t => t.stop());
    cover?.stop();
    sound?.stop();
    window.api.releaseCapture();
  };
  // La fenêtre partagée se ferme : le live continue avec l'écran de pause, on ne montre jamais autre chose à sa place
  const guard = m => m.getVideoTracks()[0].addEventListener('ended', e => {
    e.stopImmediatePropagation(); // sinon LiveKit retire la vidéo du salon
    if (stopped || switching || m !== media) return;
    pause(true).then(onLost);
  });
  const sender = () => room.localParticipant.getTrackPublication(Track.Source.ScreenShare).track;
  const show = async stream => { await sender().replaceTrack(stream.getVideoTracks()[0], true); onView?.(stream); };
  const hear = () => { if (sound) sound.track.enabled = !muted && !paused; };
  const hide = text => { cover ??= makeCover(q); cover.say(text); return show(cover.stream); };
  const pause = async on => {
    paused = on; hear();
    if (on) await hide('Petite pause');
    else await show(media);
  };
  // Change de source ou de qualité sans couper le live
  const change = async (id, name) => {
    if (switching) return;
    switching = true;
    const old = { id: session.sourceId, q, name: session.quality };
    const take = async (src, k, plans) => {
      const next = await grab(src, QUALITIES[k], plans);
      if (stopped) { next.media.getTracks().forEach(t => t.stop()); window.api.releaseCapture(); throw new Error('Le live est arrêté.'); }
      guard(next.media); media = next.media;
      Object.assign(session, { media, hdr: next.hdr, direct: next.direct, sourceId: src, quality: k });
    };
    try {
      await hide(paused ? 'Petite pause' : 'Un instant…');
      media.getTracks().forEach(t => t.stop());
      let failed = null;
      try { await take(id, name); } catch (e) { if (stopped) throw e; failed = e; await take(old.id, old.name, ['natif', 'direct']); } // échec : on revient à la source d'avant
      const now = QUALITIES[session.quality];
      const rtp = sender().sender, p = rtp.getParameters();
      for (const e of p.encodings) { if (e.maxBitrate) e.maxBitrate = Math.round(e.maxBitrate * now.bitrate / q.bitrate); e.maxFramerate = now.fps; }
      p.degradationPreference = now.fps >= 60 ? 'maintain-framerate' : 'maintain-resolution';
      await rtp.setParameters(p);
      q = now;
      if (!paused) await show(media);
      if (failed) throw failed;
    } catch (e) {
      // Rien à montrer, même pas la source d'avant : pause affichée des deux côtés, et on propose de choisir autre chose
      if (!stopped && media.getVideoTracks()[0].readyState === 'ended') { await pause(true); onLost?.(); }
      throw e;
    } finally { switching = false; }
  };
  const session = { sourceId, quality };
  try {
  const first = await grab(sourceId, q);
  media = first.media; guard(media);
  // Si le son du PC ne peut pas être capturé, on streame quand même l'image.
  try { sound = await capturePcAudio(); } catch (e) { audioError = e.message; }

  room = await connect();

  const [video] = media.getVideoTracks();
  const encoding = { maxBitrate: q.bitrate, maxFramerate: q.fps };
  await room.localParticipant.publishTrack(video, {
    source: Track.Source.ScreenShare,
    name: 'ecran',
    videoCodec: 'h264', // le mieux accéléré par les cartes graphiques
    simulcast: true, // plusieurs qualités : un ami avec une connexion faible reçoit la plus légère
    screenShareEncoding: encoding,
    videoEncoding: encoding,
    degradationPreference: q.fps >= 60 ? 'maintain-framerate' : 'maintain-resolution',
  });

  if (sound) {
    await room.localParticipant.publishTrack(sound.track, {
      source: Track.Source.ScreenShareAudio,
      name: 'son',
      audioPreset: AudioPresets.musicHighQualityStereo,
      forceStereo: true,
      dtx: false, // ne pas couper les silences : c'est de la musique / du jeu, pas une voix
      red: false,
    });
  }

  // Statistiques d'envoi (résolution, images/s, débit)
  let last = null;
  const stats = async () => {
    const track = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track;
    const layers = (await track?.getSenderStats?.()) || [];
    if (!layers.length) return null;
    const active = layers.filter(l => l.framesPerSecond > 0); // les qualités que personne ne regarde sont en pause
    // tight : la connexion n'accorde pas la moitié du débit voulu (Chromium ne le signale pas quand il envoie plusieurs qualités)
    const best = (active.length ? active : layers).reduce((a, b) => ((b.frameWidth || 0) > (a.frameWidth || 0) ? b : a));
    const bytes = layers.reduce((s, l) => s + (l.bytesSent || 0), 0);
    const now = performance.now();
    const kbps = last ? Math.round(((bytes - last.bytes) * 8) / (now - last.now)) : 0;
    last = { bytes, now };
    return { width: best.frameWidth, height: best.frameHeight, fps: Math.round(best.framesPerSecond || 0), kbps, tired: best.qualityLimitationReason === 'cpu', tight: best.framesPerSecond > 0 && best.frameWidth >= q.w * 0.9 && best.targetBitrate < q.bitrate * 0.5 };
  };

  return Object.assign(session, {
    media,
    audioError,
    hdr: first.hdr,
    direct: first.direct, // capture de secours utilisée
    stats,
    hasSound: !!sound,
    setMuted: m => { muted = m; hear(); },
    pause: on => { if (!switching) return pause(on); },
    change,
    stop,
  });
  } catch (e) { stop(); throw e; } // rien ne reste allumé si le démarrage échoue
}

/** L'hôte : ouvre le salon et y envoie son écran. onScreens : les écrans des amis qui diffusent aussi. */
export async function startStream({ onViewers, onEnded, onMark, onIdea, onWish, onScreens, ...what }) {
  let room, desk, roomName;
  const session = await broadcast({
    ...what,
    connect: async () => {
      const r = await window.api.createRoom();
      roomName = r.room;
      room = new Room({ dynacast: true }); // dynacast : n'envoie que les qualités réellement regardées
      desk = hostDesk(room, { onMark, onIdea, onWish }); // repères, idées et demandes des amis
      watchScreens(room, onScreens);
      await room.connect(r.url, r.token);
      return room;
    },
    leave: () => room?.disconnect(),
  });
  // onViewers(liste, événement) : l'événement sert aux notifications "X a rejoint / est parti".
  const list = () => [...room.remoteParticipants.values()].map(p => p.identity);
  room.on(RoomEvent.ParticipantConnected, p => onViewers(list(), { type: 'join', who: p.identity }));
  room.on(RoomEvent.ParticipantDisconnected, p => onViewers(list(), { type: 'leave', who: p.identity }));
  room.on(RoomEvent.Disconnected, onEnded);
  return Object.assign(session, { roomName, desk });
}

/** Un ami diffuse à son tour dans le salon qu'il regarde. onStopped : l'hôte a coupé sa diffusion. */
async function joinIn(room, desk, { onStopped, ...what }) {
  await desk.ask();
  const me = room.localParticipant;
  const look = () => { if (!me.permissions?.canPublish) { session?.stop(); onStopped(); } };
  let session;
  session = await broadcast({
    ...what,
    connect: async () => room,
    leave: () => {
      room.off(RoomEvent.ParticipantPermissionsChanged, look);
      for (const p of [...me.trackPublications.values()]) if (p.track) me.unpublishTrack(p.track, false).catch(() => {});
    },
  });
  room.on(RoomEvent.ParticipantPermissionsChanged, look);
  return session;
}

/** Rejoint le stream d'un ami à partir de son code d'invitation. */
export async function watchStream(code, { onScreens, onEnded, onFilm: film, onMode, onMark, onAnswer }) {
  let data;
  try {
    const b64 = code.trim().replace(/-/g, '+').replace(/_/g, '/');
    data = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
  } catch {
    throw new Error("Ce code d'invitation n'est pas valide.");
  }
  const room = new Room({ dynacast: true }); // la qualité reçue est choisie selon l'affichage (voir useDiet)
  watchScreens(room, onScreens);
  if (film) onFilm(room, film); // vidéo YouTube à plusieurs
  room.on(RoomEvent.Disconnected, onEnded);
  // Le streamer est parti : on lui laisse 4 s pour revenir (petite coupure), puis c'est fini
  room.on(RoomEvent.ParticipantDisconnected, p => {
    if (p.identity === 'hote') setTimeout(() => { if (!room.remoteParticipants.has('hote')) { room.disconnect(); onEnded(); } }, 4000);
  });
  const desk = guestDesk(room, { onMode, onMark, onAnswer });
  await room.connect(data.u, data.t);
  desk.hello();
  return { desk, stop: () => room.disconnect(), join: what => joinIn(room, desk, what) };
}
