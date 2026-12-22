// Accueil : animation d'ouverture, puis guide qui avance tout seul.
import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/** Deux écrans se rejoignent, la partie commune s'allume, puis cette lumière grandit et devient l'appli.
    Tout est en CSS sur transform et opacity : la carte graphique l'anime seule, même pendant que l'appli se charge derrière. */
export function Intro({ onDone }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = [setTimeout(() => setOpen(true), reduced ? 100 : 1500), setTimeout(onDone, reduced ? 200 : 1960)];
    return () => t.forEach(clearTimeout);
  }, []);
  return (
    <motion.div className={'intro' + (open ? ' opening' : '')} exit={{ opacity: 0 }} transition={{ duration: 0.34, ease: 'easeOut' }} onClick={onDone}>
      <span className="intro-glow" />
      <div className="intro-mark" aria-hidden="true"><i className="sq a" /><i className="sq b" /><i className="door"><b /></i></div>
      <h1 className="intro-title"><span>Streamtiz</span></h1>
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
