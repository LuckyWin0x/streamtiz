// Toute la partie "réseau" : diffuser son écran, ou regarder celui d'un ami.
import { Room, RoomEvent, Track, AudioPresets } from 'livekit-client';
import { capturePcAudio } from './pcaudio.js';

// Le serveur demande le profil H.264 42e01f ("Constrained Baseline"), que Chromium encode avec le processeur.
// Le profil 42001f ("Baseline"), lui, passe par la carte graphique et produit une vidéo lisible par les mêmes
// lecteurs. On échange donc les deux noms dans ce qu'on échange avec le serveur : pas de perte en jeu.
let publishing = false; // seulement pour celui qui streame, jamais pour ceux qui regardent
const swap = sdp => sdp?.replace(/profile-level-id=(42001f|42e01f)/gi, (_, p) => 'profile-level-id=' + (p.toLowerCase() === '42001f' ? '42e01f' : '42001f'));
const swapped = d => (publishing && d?.sdp ? { type: d.type, sdp: swap(d.sdp) } : d);
const pc = RTCPeerConnection.prototype;
const { createOffer, setLocalDescription, setRemoteDescription } = pc;
pc.createOffer = async function (...a) { return swapped(await createOffer.apply(this, a)); };
pc.setLocalDescription = function (d, ...a) { return setLocalDescription.call(this, swapped(d), ...a); };
pc.setRemoteDescription = function (d, ...a) { return setRemoteDescription.call(this, swapped(d), ...a); };

export const QUALITIES = {
  '720p30': { label: '720p, 30 i/s', w: 1280, h: 720, fps: 30, bitrate: 2_500_000 },
  '1080p30': { label: '1080p, 30 i/s', w: 1920, h: 1080, fps: 30, bitrate: 4_500_000 },
  '1080p60': { label: '1080p, 60 i/s', w: 1920, h: 1080, fps: 60, bitrate: 8_000_000 },
};

/** Lance un stream : capture l'écran choisi + le son du PC, et l'envoie au salon. */
export async function startStream({ sourceId, quality, onViewers, onEnded }) {
  const q = QUALITIES[quality];
  publishing = true;
  let media, sound, room, audioError = null, stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    publishing = false;
    room?.disconnect();
    media?.getTracks().forEach(t => t.stop());
    sound?.stop();
    window.api.releaseCapture();
  };
  try {
  const { hdr } = await window.api.prepareCapture(sourceId, { w: q.w, h: q.h, fps: q.fps });

  // Electron intercepte cet appel (voir main.cjs) et fournit la source choisie.
  const constraints = { width: { ideal: q.w }, height: { ideal: q.h }, frameRate: { ideal: q.fps, max: q.fps } };
  media = await navigator.mediaDevices.getDisplayMedia({ video: constraints, audio: false });
  // Si le son du PC ne peut pas être capturé, on streame quand même l'image.
  try { sound = await capturePcAudio(); } catch (e) { audioError = e.message; }

  const { url, token, room: roomName } = await window.api.createRoom();
  room = new Room({ dynacast: true }); // dynacast : n'envoie que les qualités réellement regardées
  await room.connect(url, token);

  const [video] = media.getVideoTracks();
  video.contentHint = q.fps >= 60 ? 'motion' : 'detail'; // jeu = fluidité, bureau = netteté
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

  // onViewers(liste, événement) : l'événement sert aux notifications "X a rejoint / est parti".
  const list = () => [...room.remoteParticipants.values()].map(p => p.identity);
  room.on(RoomEvent.ParticipantConnected, p => onViewers(list(), { type: 'join', who: p.identity }));
  room.on(RoomEvent.ParticipantDisconnected, p => onViewers(list(), { type: 'leave', who: p.identity }));
  room.on(RoomEvent.Disconnected, onEnded);
  video.addEventListener('ended', onEnded); // la fenêtre partagée a été fermée

  // Statistiques d'envoi (résolution, images/s, débit)
  let last = null;
  const stats = async () => {
    const track = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track;
    const layers = (await track?.getSenderStats?.()) || [];
    if (!layers.length) return null;
    const active = layers.filter(l => l.framesPerSecond > 0); // les qualités que personne ne regarde sont en pause
    const best = (active.length ? active : layers).reduce((a, b) => ((b.frameWidth || 0) > (a.frameWidth || 0) ? b : a));
    const bytes = layers.reduce((s, l) => s + (l.bytesSent || 0), 0);
    const now = performance.now();
    const kbps = last ? Math.round(((bytes - last.bytes) * 8) / (now - last.now)) : 0;
    last = { bytes, now };
    return { width: best.frameWidth, height: best.frameHeight, fps: Math.round(best.framesPerSecond || 0), kbps };
  };

  return {
    roomName,
    media,
    audioError,
    hdr,
    stats,
    hasSound: !!sound,
    setMuted: m => { if (sound) sound.track.enabled = !m; },
    stop,
  };
  } catch (e) { stop(); throw e; } // rien ne reste allumé si le démarrage échoue
}

/** Rejoint le stream d'un ami à partir de son code d'invitation. */
export async function watchStream(code, { videoEl, audioEl, onEnded }) {
  let data;
  try {
    const b64 = code.trim().replace(/-/g, '+').replace(/_/g, '/');
    data = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
  } catch {
    throw new Error("Ce code d'invitation n'est pas valide.");
  }
  const room = new Room({ adaptiveStream: true }); // adapte la qualité à la taille de la fenêtre
  room.on(RoomEvent.TrackSubscribed, track => {
    track.attach(track.kind === Track.Kind.Video ? videoEl : audioEl);
  });
  room.on(RoomEvent.TrackUnsubscribed, track => track.detach());
  room.on(RoomEvent.Disconnected, onEnded);
  // Le streamer est parti : on lui laisse 4 s pour revenir (petite coupure), puis c'est fini
  room.on(RoomEvent.ParticipantDisconnected, p => {
    if (p.identity === 'hote') setTimeout(() => { if (!room.remoteParticipants.has('hote')) { room.disconnect(); onEnded(); } }, 4000);
  });
  await room.connect(data.u, data.t);
  return { stop: () => room.disconnect() };
}
