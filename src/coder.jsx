// Le mode Coder : les amis montrent un endroit de l'écran du doigt, et proposent des idées pour Claude.
// Rien ne s'exécute jamais tout seul : une idée est un simple texte, que l'hôte lit puis copie, ou refuse.
import { useEffect, useRef, useState } from 'react';
import { RoomEvent } from 'livekit-client';
import { AnimatePresence, motion } from 'framer-motion';
import { Avatar, Icon, avatarColor, displayName } from './ui.jsx';

const TOPIC = 'atelier';
export const MAX = 600;
/** Une seule ligne, sans caractère invisible : ce que l'hôte lit est exactement ce qu'il colle, et rien ne se valide tout seul dans un terminal. */
export const clean = t => String(t ?? '').replace(/[\p{C}\p{Z}\u115f\u1160\u3164\uffa0\u034f\ufe00-\ufe0f]+|[\u{e0000}-\u{e0fff}]+/gu, ' ').trim().slice(0, MAX);
const inside = v => Number.isFinite(v) && v >= 0 && v <= 1;
const rnd = () => Math.random().toString(36).slice(2, 10);

function wire(room, on) {
  room.on(RoomEvent.DataReceived, (data, from, _kind, topic) => {
    if (topic !== TOPIC || !from || data.length > 6000) return;
    let m; try { m = JSON.parse(new TextDecoder().decode(data)); } catch { return; }
    if (m && typeof m === 'object') on(m, from.identity);
  });
  return (m, to) => room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(m)), { reliable: true, topic: TOPIC, ...(to && { destinationIdentities: [to] }) });
}
/** Un message par ami et par durée, pour qu'un ami ne puisse pas inonder les autres. */
function pace(ms) {
  const last = new Map();
  return who => { const t = performance.now(); if (t - (last.get(who) ?? -1e9) < ms) return false; last.set(who, t); return true; };
}

/** Côté hôte. */
export function hostDesk(room, { onMark, onIdea }) {
  let aim = false;
  const marks = pace(150), ideas = pace(2000);
  const send = wire(room, (m, who) => {
    if (m.k === 'salut') send({ k: 'mode', aim }, who).catch(() => {});
    if (m.k === 'point' && aim && inside(m.x) && inside(m.y) && marks(who)) onMark?.({ id: rnd(), who, x: m.x, y: m.y });
    if (m.k === 'idee' && ideas(who)) { const text = clean(m.text); if (text) onIdea?.({ id: rnd(), ref: String(m.ref).slice(0, 12), who, text }); }
  });
  return {
    setAim: v => { aim = v; send({ k: 'mode', aim }).catch(() => {}); },
    answer: (idea, ok) => send({ k: 'reponse', ref: idea.ref, ok }, idea.who).catch(() => {}),
  };
}

/** Côté ami. Les anciens hôtes ne répondent pas : les boutons restent alors cachés. */
export function guestDesk(room, { onMode, onMark, onAnswer }) {
  let aim = false;
  const marks = pace(150);
  const send = wire(room, (m, who) => {
    if (who === 'hote' && m.k === 'mode') { aim = !!m.aim; onMode({ aim }); }
    if (who === 'hote' && m.k === 'reponse') onAnswer(m.ref, !!m.ok);
    if (m.k === 'point' && aim && inside(m.x) && inside(m.y) && marks(who)) onMark({ id: rnd(), who, x: m.x, y: m.y });
  });
  return {
    hello: () => send({ k: 'salut' }).catch(() => {}),
    point: (x, y) => { const who = room.localParticipant.identity; if (!marks(who)) return; onMark({ id: rnd(), who, x, y }); send({ k: 'point', x, y }).catch(() => {}); },
    idea: async text => { const ref = rnd(); await send({ k: 'idee', ref, text: clean(text) }, 'hote'); return ref; },
  };
}

/** Garde les repères le temps de les voir. */
export function useMarks() {
  const [marks, setMarks] = useState([]);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const add = m => {
    setMarks(l => [...l.filter(x => x.who !== m.who), m]); // un seul repère par ami
    timers.current.push(setTimeout(() => setMarks(l => l.filter(x => x.id !== m.id)), 2600));
    if (timers.current.length > 50) timers.current.splice(0, 25);
  };
  return [marks, add];
}

/** La place réelle de l'image dans la vidéo (sans les bandes noires). */
export function frameOf(v) {
  if (!v?.videoWidth) return null;
  const W = v.clientWidth, H = v.clientHeight, k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

export function Mark({ who, style }) {
  return <motion.span className="mark" style={{ '--c': avatarColor(who), ...style }} initial={{ opacity: 0, scale: 1.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.22 }}><i /><b>{displayName(who)}</b></motion.span>;
}
export function Marks({ marks, video }) {
  const f = marks.length ? frameOf(video.current) : null;
  return <div className="marks" aria-hidden="true"><AnimatePresence>{f && marks.map(m => <Mark key={m.id} who={m.who} style={{ left: f.x + m.x * f.w, top: f.y + m.y * f.h }} />)}</AnimatePresence></div>;
}

/** Petite fenêtre transparente posée sur l'écran de l'hôte (voir electron/marks.cjs). */
export function MarkWindow() {
  const [m, setM] = useState(null);
  useEffect(() => { document.documentElement.classList.add('clear'); window.api.onMark(setM); }, []);
  return m && <Mark key={m.id} who={m.who} style={{ left: 40, top: 40 }} />;
}

const pop = { initial: { opacity: 0, y: 14, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 14, scale: 0.96 }, transition: { type: 'spring', stiffness: 380, damping: 32 } };

/** Les idées reçues, chez l'hôte. */
export function IdeasCard({ ideas, aim, onAim, onTake, onRefuse, onClose }) {
  return (
    <motion.section className="card ideas" aria-label="Idées de tes amis" {...pop}>
      <header><h2>Idées de tes amis</h2><button className="round small" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button></header>
      {ideas.length ? (
        <ul>
          {ideas.map(i => (
            <li key={i.id}>
              <Avatar id={i.who} size={32} />
              <div><strong>{displayName(i.who)}</strong><p>{i.text}</p>
                <span><button className="go tiny" onClick={() => onTake(i)}>Copier pour Claude</button><button className="soft" onClick={() => onRefuse(i)}>Refuser</button></span></div>
            </li>
          ))}
        </ul>
      ) : <p className="hint">Tes amis peuvent écrire une demande pour Claude. Tu la lis ici, puis tu la copies ou tu la refuses. Rien n’est envoyé à ta place.</p>}
      <button type="button" className={'switch' + (aim ? ' on' : '')} role="switch" aria-checked={aim} onClick={() => onAim(!aim)}><span>Laisser mes amis montrer du doigt<small>Leur clic pose un repère sur ton écran.</small></span><i /></button>
    </motion.section>
  );
}

/** Proposer une idée, chez l'ami. */
export function IdeaForm({ sent, onSend, onClose }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => { e?.preventDefault(); if (!clean(text) || busy) return; setBusy(true); if (await onSend(text)) setText(''); setTimeout(() => setBusy(false), 2100); };
  return (
    <motion.form className="card ideas" aria-label="Proposer une idée" onSubmit={submit} {...pop}>
      <header><h2>Une idée pour Claude ?</h2><button type="button" className="round small" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button></header>
      <textarea autoFocus rows={3} maxLength={MAX} value={text} onChange={e => setText(e.target.value)} placeholder="Ajoute un mode sombre à la page d’accueil" aria-label="Ton idée"
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
      <button className="go" disabled={!clean(text) || busy}>Proposer</button>
      {sent.length > 0 && <ul className="mine">{sent.slice(0, 3).map(i => <li key={i.ref}><span>{i.text}</span><b className={i.state}>{{ sent: 'Envoyée', yes: 'Retenue', no: 'Refusée' }[i.state]}</b></li>)}</ul>}
    </motion.form>
  );
}
