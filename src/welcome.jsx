// Accueil : animation d'ouverture, puis guide qui avance tout seul.
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Fluide } from './fluide.jsx';
import { Avatar, Icon } from './ui.jsx';

/** Ouverture : les deux écrans du logo, en verre, glissent l'un sur l'autre et s'allument là où ils se croisent.
    À la première ouverture, ce sont les mêmes (layoutId) qui grandissent et deviennent les deux choix. */
export function Intro({ onDone }) {
  const reduced = useReducedMotion(), box = useRef(null);
  useEffect(() => {
    const t = setTimeout(onDone, reduced ? 500 : 1950);
    return () => clearTimeout(t);
  }, []);
  const come = x => reduced ? {} : { initial: { x, opacity: 0 }, animate: { x: 0, opacity: 1 }, transition: { type: 'spring', stiffness: 62, damping: 13, delay: .12 } };
  return (
    <motion.div className="intro" ref={box} exit={{ opacity: 0 }} transition={{ duration: .28, ease: 'easeOut' }} onClick={onDone}>
      <Fluide root={box} run={!reduced} />
      <div className="intro-mark" aria-hidden="true">
        <motion.i className="screen see" layoutId={reduced ? undefined : 'ecran-ami'} {...come(-190)} /><motion.i className="screen show" layoutId={reduced ? undefined : 'mon-ecran'} {...come(190)} />
      </div>
      <h1>Streamtiz</h1>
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

const PATH = ['Crée ton compte LiveKit', 'Crée ta clé', 'Colle tes clés'];

/** Première ouverture. Le choix reprend le logo en grand : deux écrans qui se croisent.
    Regarder ne demande rien ; diffuser mène aux clés LiveKit, et l'écran s'allume à chaque étape. */
export function Start({ from = 'choice', onWatch, onDone, onClose }) {
  const [at, setAt] = useState(from); // 'choice', puis 0, 1, 2
  const [opened, setOpened] = useState(false); // LiveKit déjà ouvert : l'étape suivante devient l'action évidente
  const [v, setV] = useState({ url: '', key: '', secret: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reduced = useReducedMotion();
  const box = useRef(null);
  useEffect(() => {
    // L'appli derrière est cachée : le clavier ne doit pas y aller non plus
    const behind = [...box.current.parentElement.children].filter(el => el !== box.current && !el.matches('.titlebar'));
    behind.forEach(el => { el.inert = true; });
    if (from === 'choice') box.current.focus();
    const esc = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => { behind.forEach(el => { el.inert = false; }); window.removeEventListener('keydown', esc); };
  }, []);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setError('');
    const r = await window.api.saveKeys(v);
    setBusy(false);
    if (r.error) setError(r.error); else onDone();
  };
  // Un bloc « LIVEKIT_URL=… » collé d'un coup remplit les trois cases
  const paste = e => {
    const text = e.clipboardData.getData('text'), got = {};
    for (const [k, name] of [['url', 'URL'], ['key', 'API_KEY'], ['secret', 'API_SECRET']]) { const m = text.match(new RegExp(`LIVEKIT_${name}\\s*=\\s*["']?([^\\s"']+)`)); if (m) got[k] = m[1]; }
    if (Object.keys(got).length) { e.preventDefault(); setV(o => ({ ...o, ...got })); }
  };
  const field = (k, label, hint, type) => <label className="named">{label}<input type={type} value={v[k]} onPaste={paste} onChange={e => setV({ ...v, [k]: e.target.value })} placeholder={hint} autoComplete="off" spellCheck={false} autoFocus={k === 'url'} /></label>;
  const site = () => { window.open('https://cloud.livekit.io', '_blank'); setOpened(true); };
  const back = <button type="button" className="quiet" onClick={() => setAt(at ? at - 1 : 'choice')}>Retour</button>;
  const steps = [
    <>
      <p>LiveKit transporte ton image jusqu’à tes amis. Inscris-toi, puis crée un projet : son nom n’a pas d’importance.</p>
      <p className="fine">L’offre gratuite comprend 5 000 minutes et 50 Go par mois. Tes amis n’ont pas besoin de compte.</p>
      <div className="turn">
        {opened ? <button className="go" key="ok" autoFocus onClick={() => setAt(1)}>J’ai mon projet</button> : <button className="go" key="site" autoFocus onClick={site}>Ouvrir LiveKit</button>}
        <button className="soft" onClick={opened ? site : () => setAt(1)}>{opened ? 'Rouvrir LiveKit' : 'J’ai déjà un projet'}</button>{back}
      </div>
    </>,
    <>
      <p>Dans ton projet, ouvre les réglages (Settings), puis la partie des clés (API Keys ou Keys). Crée une clé et laisse-la affichée.</p>
      <div className="turn"><button className="go" autoFocus onClick={() => setAt(2)}>J’ai ma clé</button><button className="soft" onClick={site}>Rouvrir LiveKit</button>{back}</div>
    </>,
    <form onSubmit={submit}>
      {field('url', 'Adresse du projet', 'wss://…', 'text')}
      <div className="pair">{field('key', 'API Key', 'API…', 'text')}{field('secret', 'API Secret', 'La plus longue des trois', 'password')}</div>
      {error ? <p className="error" role="alert">{error}</p> : <p className="fine">Ne les donne à personne. Elles restent chiffrées sur ce PC.</p>}
      <div className="turn"><button className="go" disabled={busy || !v.url || !v.key || !v.secret}>{busy && <span className="spinner" />}{busy ? 'Vérification…' : 'Vérifier et terminer'}</button>{back}</div>
    </form>,
  ];
  const slide = { layoutId: reduced ? undefined : 'mon-ecran', transition: { type: 'spring', stiffness: 105, damping: 19 } };
  // Ce qui suit une action arrive net depuis le flou
  const reveal = reduced ? {} : { initial: { opacity: 0, y: 14, filter: 'blur(8px)' }, animate: { opacity: 1, y: 0, filter: 'blur(0px)' }, transition: { duration: .55, ease: [.16, 1, .3, 1], delay: .06 } };
  const glide = reduced ? {} : { layout: 'position', transition: { type: 'spring', stiffness: 260, damping: 32 } };
  const choosing = at === 'choice';
  return (
    <section className={'begin' + (choosing ? '' : ' setup')} ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="begin-title">
      <Fluide root={box} light={choosing ? 1 : [.3, .6, 1][at]} run={!reduced} kick={at} />
      <header>
        <div key={choosing ? 'choix' : 'cles'}><h1 id="begin-title">{choosing ? 'Bienvenue sur Streamtiz' : 'Diffuser mon écran'}</h1>
          <p>{choosing ? 'Montre ton écran à tes amis en direct, ou regarde le leur.' : 'À faire une seule fois. Ensuite, un clic suffit.'}</p></div>
        <button type="button" className="quiet" onClick={onClose}>Plus tard</button>
      </header>
      {choosing ? (
        <div className="two-screens">
          <motion.button className="screen see" onClick={onWatch} {...slide} layoutId={reduced ? undefined : 'ecran-ami'}>
            <span className="on-screen"><Avatar id="Léa" size={30} />Léa joue</span>
            <span className="say"><strong>Regarder mes amis</strong>Aucun compte à créer</span>
          </motion.button>
          <motion.button className="screen show" onClick={() => setAt(0)} {...slide}>
            <span className="on-screen"><Avatar id="Tom" size={30} /><Avatar id="Zoé" size={30} />te regardent</span>
            <span className="say"><strong>Diffuser mon écran</strong>Un compte gratuit à créer, une seule fois</span>
          </motion.button>
        </div>
      ) : (
        <div className="path">
          <ol>{PATH.map((name, i) => (
            <motion.li key={name} {...glide} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
              <span className="num">{i < at ? <Icon name="check" size={16} /> : i + 1}</span>
              <div><h2>{name}</h2>{i === at && <motion.div {...reveal}>{steps[i]}</motion.div>}</div>
            </motion.li>
          ))}</ol>
          <motion.div className="screen show" aria-hidden="true" {...slide} />
        </div>
      )}
    </section>
  );
}
