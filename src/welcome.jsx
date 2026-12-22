// Accueil : animation d'ouverture, puis guide qui avance tout seul.
import { useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { LOGO } from './ui.jsx';

const ease = [0.22, 1, 0.36, 1];

/** Deux écrans se rejoignent, la partie commune s'allume. L'appli s'ouvre ensuite depuis cette lumière (voir .app). */
export function Intro({ onDone }) {
  const reduced = useReducedMotion();
  useEffect(() => {
    const t = setTimeout(onDone, reduced ? 200 : 1900);
    return () => clearTimeout(t);
  }, []);
  const come = (x, r) => ({ initial: { x, rotate: r, opacity: 0 }, animate: { x: 0, rotate: 0, opacity: 1 }, transition: { x: { type: 'spring', stiffness: 95, damping: 15 }, rotate: { type: 'spring', stiffness: 95, damping: 13 }, opacity: { duration: 0.25 } } });
  return (
    <motion.div className="intro" exit={{ opacity: 0 }} transition={{ delay: 0.35, duration: 0.4 }} onClick={onDone}>
      <motion.span className="intro-glow" initial={{ opacity: 0, scale: 0.2 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.72, duration: 0.9, ease }} />
      <svg className="intro-mark" viewBox="0 0 64 64" overflow="visible" aria-hidden="true">
        <motion.g {...come(-90, -14)}><rect {...LOGO.a} width="38" height="30" rx="9" fill="#8390ff" /></motion.g>
        <motion.g {...come(90, 14)}><rect {...LOGO.b} width="38" height="30" rx="9" fill="#ff9e7a" /></motion.g>
        <motion.path d={LOGO.lit} fill="#fff" initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.68, type: 'spring', stiffness: 320, damping: 14 }} />
      </svg>
      <h1 className="intro-title"><motion.span initial={{ y: '115%' }} animate={{ y: 0 }} transition={{ delay: 0.85, duration: 0.6, ease }}>Stream entre amis</motion.span></h1>
    </motion.div>
  );
}

const STEPS = [
  ['Passe en direct', 'Choisis en bas ce que tu montres, puis lance. Personne ne voit rien sans ton lien.'],
  ['Invite un ami', 'Écris son pseudo, puis « Copier le lien ».'],
  ['Envoie-lui le lien', 'Colle-le dans Discord ou par SMS. Il s’ouvre dans son navigateur, rien à installer.'],
];

/** Guide : l'étape affichée suit ce que la personne a vraiment fait. */
export function Guide({ step, onClose, group, preparing, sent }) {
  const done = step >= STEPS.length;
  const [title, text] = done ? ['Ton ami te regarde', 'Réduis l’appli et joue, le stream continue.']
    : preparing && !group && step ? ['Un instant', 'Je prépare le lien pour tes amis.']
    : sent && step ? ['Tes amis sont prévenus', 'Le lien est dans votre salon Discord. Il n’y a plus qu’à attendre.']
    : group ? ['Colle le lien dans Discord', 'Il est déjà copié. Tes amis cliquent et te regardent.'].map((t, i) => (step ? t : STEPS[0][i])) : STEPS[step];
  return (
    <motion.section className="guide" aria-label="Prise en main" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}>
      <span className="steps" aria-hidden="true">{STEPS.map((_, i) => <i key={i} className={i < step ? 'done' : i === step ? 'now' : ''} />)}</span>
      <p aria-live="polite"><strong>{title}</strong>{text}</p>
      <button className="soft" onClick={onClose}>{done ? 'Terminer' : 'Passer'}</button>
    </motion.section>
  );
}
