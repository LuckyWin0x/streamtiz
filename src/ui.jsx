// Petits composants réutilisables : icônes, avatars, notifications, minuteur.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

/* ---------- Icônes (SVG en ligne, trait 2px) ---------- */
const PATHS = {
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  link: 'M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1',
  stop: 'M6 6h12v12H6z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  check: 'M4 12l5 5L20 6',
  volume: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14',
  mute: 'M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  logout: 'M15 4h4v16h-4M10 17l5-5-5-5M15 12H3',
  window: 'M3 4h18v16H3zM3 9h18',
  signal: 'M4 20v-4M10 20v-8M16 20V8M22 20V4',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  addUser: 'M9 12a4 4 0 100-8 4 4 0 000 8zM2.500 20c0-3.300 2.900-5.500 6.500-5.500s6.500 2.200 6.500 5.500M19 8v6M16 11h6',
  users: 'M9 11.500a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 19.500c0-3 2.900-5 6.500-5s6.500 2 6.500 5M16 4.900a3.500 3.500 0 010 6.300M18 14.900c2.100.700 3.500 2.300 3.500 4.600',
  shrink: 'M4 5h16v14H4zM12 12.500h5v3.500h-5z',
  chat: 'M4 5h16v11H10l-5 4v-4H4zM8.500 10.500h.01M12 10.500h.01M15.500 10.500h.01',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4',
  bellOff: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4M3 3l18 18',
  home: 'M4 11l8-7 8 7v9h-5.500v-6h-5v6H4z',
  key: 'M8 19a4 4 0 100-8 4 4 0 000 8zM11 12l8-8M16 7l3 3',
  close: 'M6 6l12 12M18 6L6 18',
  play: 'M8 5l11 7-11 7z',
  tv: 'M3 8h18v12H3zM8 3l4 5 4-5M10.500 11.500l4 2.500-4 2.500z',
  bulb: 'M9 18h6M10 21h4M8.500 15c-1.500-1.200-2.500-3-2.500-5a6 6 0 0112 0c0 2-1 3.800-2.500 5z',
  grow: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  grid: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  focus: 'M3 5h12v14H3zM18 5h3v4h-3zM18 11h3v3h-3zM18 16h3v3h-3z',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  pause: 'M8.500 5v14M15.500 5v14',
  swap: 'M21 10V4H3v12h7M14 14h7M18 11l3 3-3 3M21 19h-7M17 16l-3 3 3 3',
  alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
};
export function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/* ---------- Logo : deux écrans qui se croisent, la partie commune est allumée ---------- */
export const LOGO = { a: { x: 4, y: 10 }, b: { x: 22, y: 24 }, lit: 'M31 24H42V31A9 9 0 0133 40H22V33A9 9 0 0131 24Z' };
export const Logo = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <rect {...LOGO.a} width="38" height="30" rx="9" fill="#8390ff" /><rect {...LOGO.b} width="38" height="30" rx="9" fill="#ff9e7a" /><path d={LOGO.lit} fill="#fff" />
  </svg>
);

/* ---------- Barre du haut, avec nos propres boutons de fenêtre ---------- */
export function TitleBar({ children }) {
  const [max, setMax] = useState(false);
  useEffect(() => { window.api?.onMaximized(setMax); }, []);
  const buttons = [['min', 'Réduire', 'M2 6h8'], ['max', max ? 'Restaurer' : 'Agrandir', max ? 'M4 4V2h6v6H8M2 4h6v6H2z' : 'M2 2h8v8H2z'], ['close', 'Fermer', 'M2 2l8 8M10 2l-8 8']];
  return (
    <header className="titlebar">
      {children}
      <div className="win">
        {buttons.map(([k, label, d]) => (
          <button key={k} className={k} aria-label={label} title={label} onClick={() => window.api.windowDo(k)}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
          </button>
        ))}
      </div>
    </header>
  );
}

/* ---------- Petits sons d'arrivée et de départ (entendus par le streamer seulement) ---------- */
let audio, rest;
/** Dessine le son dans un contexte audio. Arrivée : trois notes rapides qui montent. Départ : deux notes graves et lentes qui descendent. */
export function ring(ctx, kind, t0) {
  const notes = kind === 'join' ? [[261.63, 0], [329.63, 0.1], [392, 0.2]] : [[293.66, 0], [196, 0.24]];
  const [level, attack, tail] = kind === 'join' ? [0.085, 0.028, 0.6] : [0.1, 0.05, 0.85];
  const soft = ctx.createBiquadFilter(); // retire ce qui pique l'oreille
  soft.type = 'lowpass'; soft.frequency.value = kind === 'join' ? 1100 : 700; soft.connect(ctx.destination);
  for (const [freq, late] of notes) for (const [mult, part] of [[1, 1], [2, 0.14]]) {
    const t = t0 + late, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = freq * mult;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level * part, t + attack);
    gain.gain.setTargetAtTime(0, t + attack, tail / 5);
    osc.connect(gain).connect(soft);
    osc.start(t); osc.stop(t + attack + tail * 1.3);
  }
}
export function chime(kind) {
  audio ??= new AudioContext();
  audio.resume();
  ring(audio, kind, audio.currentTime + 0.03);
  clearTimeout(rest); rest = setTimeout(() => audio.suspend(), 2500); // rien ne tourne entre deux sons
}

/* ---------- Son de clic : un souffle grave, à peine posé. Les actions principales laissent une note chaude très douce ---------- */
let hush;
export function thud(ctx, big, t0) {
  const out = ctx.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 620; out.connect(ctx.destination);
  const tone = (from, to, t, level, rise, tail) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + .1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + rise); g.gain.setTargetAtTime(0, t + rise, tail / 5); // montée douce : aucun claquement
    o.connect(g).connect(out); o.start(t); o.stop(t + rise + tail * 1.6);
  };
  tone(230, 140, t0, .034, .016, .15);
  if (!big) return;
  tone(200, 125, t0 + .11, .036, .02, .2);
  for (const [f, part] of [[146.8, .02], [220, .012], [293.7, .007]]) tone(f, f, t0 + .12, part, .06, .7);
}
/** Un seul écouteur pour tous les boutons de l'appli. `on()` dit si les sons sont activés. */
export function useThud(on) {
  useEffect(() => {
    let last = 0;
    const click = e => {
      const b = e.target.closest?.('button');
      if (!b || b.closest('.win') || performance.now() - last < 60 || !on()) return;
      last = performance.now();
      hush ??= new AudioContext({ latencyHint: 'interactive' }); hush.resume();
      thud(hush, b.matches('.go, .screen'), hush.currentTime + .005);
      clearTimeout(hush.rest); hush.rest = setTimeout(() => hush.suspend(), 2500);
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, []);
}

/* ---------- Avatar : couleur stable dérivée du pseudo ---------- */
const COLORS = ['#ffb38a', '#8fe0b8', '#9ad4f7', '#f3a6c8', '#c9b5ff', '#f4d488', '#8fdcd6'];
export const displayName = id => String(id).split('#')[0];
// Même pseudo, même couleur (le suffixe de l'invitation ne compte pas)
export const avatarColor = id => COLORS[[...displayName(id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
export function Avatar({ id, size = 32, online }) {
  const name = displayName(id);
  const color = avatarColor(id);
  return (
    <span className="avatar" style={{ width: size, height: size, background: color, fontSize: size * 0.42 }}>
      {name.slice(0, 1).toUpperCase()}
      {online !== undefined && <i className={'presence' + (online ? ' on' : '')} />}
    </span>
  );
}

/* ---------- Notifications (toasts) ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setToasts(t => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div key={t.id} className={'toast ' + t.kind} layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }} transition={{ type: 'spring', stiffness: 420, damping: 30 }}>
              <Icon name={t.kind === 'ok' ? 'check' : t.kind === 'warn' ? 'alert' : 'users'} size={16} />
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Lumière d'ambiance ----------
   Lit l'image affichée (vidéo ou vignette) en 4×3 pixels, une fois par seconde, et pousse ses couleurs
   (gauche, centre, droite) dans des variables CSS. Le fond de l'appli s'éclaire alors comme une pièce
   éclairée par l'écran. Les transitions sont faites en CSS (@property), donc fluides et peu coûteuses. */
const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
if (canvas) { canvas.width = 4; canvas.height = 3; }
const ctx = canvas?.getContext('2d', { willReadFrequently: true });

function tone([r, g, b]) {
  // RVB → TSL, on ravive la saturation et on borne la luminosité pour un halo lisible.
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  return `hsl(${Math.round(h * 60 + 360) % 360} ${Math.round(Math.min(1, s * 1.35 + 0.12) * 100)}% ${Math.round(Math.min(0.56, Math.max(0.28, l)) * 100)}%)`;
}
const avg = (data, cols) => {
  const out = [0, 0, 0]; let n = 0;
  for (let y = 0; y < 3; y++) for (const x of cols) {
    const i = (y * 4 + x) * 4; out[0] += data[i]; out[1] += data[i + 1]; out[2] += data[i + 2]; n++;
  }
  return out.map(v => v / n);
};

export function useAmbient(ref, key) {
  useEffect(() => {
    const root = document.documentElement.style;
    const read = () => {
      const el = ref.current;
      if (!el || !ctx || document.hidden) return; // rien à éclairer quand l'appli est réduite ou cachée par un jeu
      const ready = el.tagName === 'VIDEO' ? el.readyState >= 2 && el.videoWidth : el.complete && el.naturalWidth;
      if (!ready) return;
      try {
        ctx.drawImage(el, 0, 0, 4, 3);
        const { data } = ctx.getImageData(0, 0, 4, 3);
        root.setProperty('--amb-l', tone(avg(data, [0])));
        root.setProperty('--amb-c', tone(avg(data, [1, 2])));
        root.setProperty('--amb-r', tone(avg(data, [3])));
      } catch { /* image pas encore prête */ }
    };
    read();
    const t = setInterval(read, 1000);
    return () => {
      clearInterval(t);
      for (const v of ['--amb-l', '--amb-c', '--amb-r']) root.removeProperty(v); // retour à la nuit
    };
  }, [ref, key]);
}

/* ---------- Minuteur "en direct depuis" ---------- */
export function useElapsed(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  if (!since) return '';
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = n => String(n).padStart(2, '0');
  return (h ? h + ':' : '') + pad(m) + ':' + pad(sec);
}
