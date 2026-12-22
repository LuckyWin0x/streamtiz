// Le salon : plusieurs personnes diffusent en même temps, leurs écrans se rangent tout seuls.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RoomEvent, Track, VideoQuality } from 'livekit-client';
import { Icon, displayName } from './ui.jsx';
import { Marks } from './coder.jsx';

export const MAX_SCREENS = 6; // hôte compris
export const ME = 'moi';

// Une petite réserve d'image et de son chez celui qui regarde. Sans elle, chaque hoquet du réseau se voit :
// avec 2 % de pertes, 20 i/s au lieu de 57 ; avec un Wi-Fi qui hoquette, des blocages de 150 ms.
const RESERVE = 250; // ms de retard en plus, la même pour l'image et le son : ils restent ensemble
const cushion = track => { if (track.receiver && 'jitterBufferTarget' in track.receiver) track.receiver.jitterBufferTarget = RESERVE; };

/** Suit les écrans des autres : [{ who, video, sound }], l'hôte en premier. */
export function watchScreens(room, onChange) {
  const tell = () => {
    const all = [...room.remoteParticipants.values()].map(p => {
      const video = p.getTrackPublication(Track.Source.ScreenShare), sound = p.getTrackPublication(Track.Source.ScreenShareAudio);
      return video?.track && { who: p.identity, video, track: video.track, sound: sound?.track ? sound : null, audio: sound?.track };
    }).filter(Boolean);
    onChange(all.sort((a, b) => (b.who === 'hote') - (a.who === 'hote')));
  };
  room.on(RoomEvent.TrackSubscribed, cushion);
  // après l'événement : LiveKit n'a pas encore retiré la piste au moment où il prévient
  for (const e of [RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackUnpublished, RoomEvent.ParticipantDisconnected]) room.on(e, () => setTimeout(tell, 0));
}

/** Ne reçoit que ce qui est affiché : le grand en pleine qualité, les petits en version légère, rien du tout si la fenêtre est cachée. */
export function useDiet(screens, { main, grid, mini, heard, sleepy }) {
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => { const h = () => setHidden(document.hidden); document.addEventListener('visibilitychange', h); return () => document.removeEventListener('visibilitychange', h); }, []);
  const last = useRef([]); last.current = screens;
  useEffect(() => {
    for (const s of screens) {
      const shown = !(hidden && sleepy) && (!mini || s.who === main);
      s.video.setEnabled(shown);
      if (shown) s.video.setVideoQuality(!mini && !grid && s.who === main ? VideoQuality.HIGH : VideoQuality.LOW);
      s.sound?.setEnabled(s.who === heard);
    }
  }, [screens, main, grid, mini, heard, hidden, sleepy]);
  useEffect(() => () => last.current.forEach(s => { s.video.setEnabled(false); s.sound?.setEnabled(false); }), []);
}

const GAP = 12, R = 16 / 9;
/** Place de chaque écran, dans une zone L × H. Grille : les plus grandes cases possibles. Sinon : un grand, les autres à côté (ou dessous si la fenêtre est haute). */
export function layout(n, L, H, big) {
  if (n < 2) return [{ x: 0, y: 0, w: L, h: H }];
  if (big < 0) {
    let best = { w: 0 };
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), w = Math.min((L - GAP * (c - 1)) / c, ((H - GAP * (r - 1)) / r) * R); if (w > best.w) best = { w, c, r }; }
    const { w, c, r } = best, h = w / R, top = (H - r * h - (r - 1) * GAP) / 2;
    return Array.from({ length: n }, (_, i) => {
      const row = Math.floor(i / c), inRow = row === r - 1 ? n - c * (r - 1) : c; // la dernière ligne est centrée
      return { x: (L - inRow * w - (inRow - 1) * GAP) / 2 + (i % c) * (w + GAP), y: top + row * (h + GAP), w, h };
    });
  }
  const k = n - 1, side = L / H > 1.45;
  const sw = side ? Math.min(Math.max(L * 0.2, 130), 280, ((H - GAP * (k - 1)) / k) * R) : Math.min((L - GAP * (k - 1)) / k, Math.max(H * 0.2, 70) * R), sh = sw / R;
  const w = side ? Math.min(L - sw - GAP, H * R) : Math.min(L, (H - sh - GAP) * R), h = w / R;
  const x0 = side ? (L - w - GAP - sw) / 2 : (L - w) / 2, y0 = side ? (H - h) / 2 : (H - h - GAP - sh) / 2;
  let j = 0;
  return Array.from({ length: n }, (_, i) => {
    if (i === big) return { x: x0, y: y0, w, h };
    const at = j++, span = side ? k * sh + (k - 1) * GAP : k * sw + (k - 1) * GAP;
    return side ? { x: x0 + w + GAP, y: (H - span) / 2 + at * (sh + GAP), w: sw, h: sh } : { x: (L - span) / 2 + at * (sw + GAP), y: y0 + h + GAP, w: sw, h: sh };
  });
}

function Tile({ s, box, alone, small, els, marks, heard, onPick, onHear, onStop }) {
  const el = useRef();
  useEffect(() => {
    const v = el.current;
    els.current[s.who] = v;
    if (s.stream) v.srcObject = s.stream; else s.track.attach(v);
    return () => { if (s.stream) v.srcObject = null; else s.track.detach(v); if (els.current[s.who] === v) delete els.current[s.who]; };
  }, [s.who, s.stream, s.track]);
  const name = s.who === ME ? 'Toi' : s.name || displayName(s.who);
  const on = heard === s.who;
  return (
    <div className={'tile' + (alone ? ' alone' : '') + (small ? ' small' : '')} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
      <video ref={el} autoPlay playsInline muted />
      {marks && <Marks marks={marks} video={el} />}
      {!alone && (
        <>
          {onPick && <button className="cover" onClick={() => onPick(s.who)} aria-label={`Voir ${name} en grand`} title={`Voir ${name} en grand`} />}
          <span className="tag">{name}</span>
          <span className="tile-tools">
            {s.sound && <button className={'round small' + (on ? ' on' : '')} onClick={() => onHear(on ? null : s.who)} aria-pressed={on} aria-label={on ? `Couper le son de ${name}` : `Écouter ${name}`} title={on ? `Couper le son de ${name}` : `Écouter ${name}`}><Icon name={on ? 'volume' : 'mute'} size={15} /></button>}
            {onStop && s.who !== ME && <button className="round small" onClick={() => onStop(s.who)} aria-label={`Arrêter la diffusion de ${name}`} title={`Arrêter la diffusion de ${name}`}><Icon name="close" size={15} /></button>}
          </span>
        </>
      )}
    </div>
  );
}

/** Tous les écrans du salon. Un seul : plein cadre. marksOn : sur quel écran se posent les repères des amis. */
export function Screens({ tiles, main, grid, mini, els, marks, marksOn, heard, onPick, onHear, onStop }) {
  const zone = useRef();
  const [size, setSize] = useState(null);
  const shown = mini ? tiles.filter(t => t.who === main) : tiles;
  const many = shown.length > 1;
  useLayoutEffect(() => {
    const read = () => setSize({ w: zone.current.clientWidth, h: zone.current.clientHeight });
    read();
    const o = new ResizeObserver(read); o.observe(zone.current);
    return () => o.disconnect();
  }, []);
  const big = grid ? -1 : Math.max(0, shown.findIndex(t => t.who === main));
  const boxes = size ? layout(shown.length, size.w, size.h, big) : [];
  return (
    <div className={'screens' + (many ? ' many' : '')} ref={zone}>
      {size && shown.map((t, i) => (
        <Tile key={t.who} s={t} box={boxes[i]} alone={!many} small={!grid && i !== big} els={els} heard={heard} marks={!mini && t.who === marksOn && marks}
          onPick={grid || i !== big ? onPick : null} onHear={onHear} onStop={onStop} />
      ))}
    </div>
  );
}

/** Retient quel écran est en grand. first : celui qu'on montre au départ. */
export function useStage(tiles, first, startGrid) {
  const [main, setMain] = useState(first);
  const [grid, setGrid] = useState(startGrid);
  const now = tiles.some(t => t.who === main) ? main : tiles.some(t => t.who === first) ? first : tiles[0]?.who; // celui qu'on regardait est parti
  const els = useRef({});
  const id = useRef(); id.current = now;
  const [mainRef] = useState(() => ({ get current() { return els.current[id.current]; } }));
  return { main: now, grid: grid && tiles.length > 1, setMain, setGrid, pick: who => { setMain(who); setGrid(false); }, els, mainRef };
}
export const GridButton = ({ view }) => (
  <button className="round" onClick={() => view.setGrid(!view.grid)} aria-label={view.grid ? 'Un écran en grand' : 'Tous les écrans en grille'} data-tip={view.grid ? 'Un écran en grand' : 'Tous les écrans en grille'}><Icon name={view.grid ? 'focus' : 'grid'} size={20} /></button>
);
