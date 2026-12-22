// Dessine les images du setup avec le même fond et la même police que l'appli. Lancé par images.cjs.
import { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/mona-sans/wdth.css';
import { Fluide } from '../src/fluide.jsx';

const V = {
  // Textes : tous à la même place
  'texte-installer': [44, 112, 380, 196, <><h1>Installer<br />Streamtiz</h1><p>Ton jeu, chez tes potes.<br />Gratuit, prêt en une minute.</p></>],
  'texte-maj': [44, 112, 380, 196, <><h1>Mettre à jour<br />Streamtiz</h1><p>Tes amis et tes réglages<br />ne bougent pas.</p></>],
  'texte-cours': [44, 112, 380, 196, <><h1>Installation<br />en cours</h1><p>Streamtiz s’ouvre toute seule<br />à la fin.</p></>],
  'texte-retirer': [44, 112, 380, 196, <><h1>Désinstaller<br />Streamtiz ?</h1><p>Tes amis et tes réglages restent<br />sur ce PC, si tu reviens un jour.</p></>],
  'texte-retrait': [44, 112, 380, 196, <><h1>Désinstallation<br />en cours</h1><p>Encore quelques secondes.</p></>],
  'texte-retire': [44, 112, 380, 196, <><h1>Streamtiz est<br />désinstallée</h1><p>À bientôt, peut-être.</p></>],
  marque: [44, 30, 160, 32, <b>Streamtiz</b>],
  'coche-non': [222, 335, 240, 36, <span className="coche"><i />Raccourci sur le bureau</span>],
  'coche-oui': [222, 335, 240, 36, <span className="coche oui"><i><svg viewBox="0 0 12 12"><path d="M2.4 6.3 5 8.8 9.7 3.6" /></svg></i>Raccourci sur le bureau</span>],
  dossier: [44, 424, 712, 44, <span className="dossier" />],
};
const bouton = (nom, box, contenu, cls) => { V[nom] = [...box, <span className={'bouton ' + cls}>{contenu}</span>]; V[nom + '-vif'] = [...box, <span className={'bouton vif ' + cls}>{contenu}</span>]; };
bouton('installer', [44, 328, 154, 50], 'Installer', 'blanc');
bouton('maj', [44, 328, 178, 50], 'Mettre à jour', 'blanc');
bouton('retirer', [44, 328, 170, 50], 'Désinstaller', 'blanc');
bouton('garder', [226, 328, 118, 50], 'Garder', 'doux');
bouton('fini', [44, 328, 130, 50], 'Fermer', 'blanc');
bouton('changer', [645, 429, 101, 34], 'Changer', 'doux petit');
bouton('reduire', [712, 16, 32, 32], <svg viewBox="0 0 12 12"><path d="M2.5 6h7" /></svg>, 'rond');
bouton('fermer', [752, 16, 32, 32], <svg viewBox="0 0 12 12"><path d="m3 3 6 6m0-6-6 6" /></svg>, 'rond');

window.liste = Object.entries(V).map(([nom, [x, y, w, h]]) => [nom, x, y, w, h]);
function Page({ vue }) {
  const root = useRef(null);
  if (vue === 'fond') return <div ref={root}><Fluide root={root} back={.32} run={false} /><i className="see" /><i className="show" /></div>;
  const [x, y, w, h, contenu] = V[vue];
  return <div className="zone" style={{ left: x, top: y, width: w, height: h }}>{contenu}</div>;
}
const r = createRoot(document.getElementById('root'));
window.montre = vue => r.render(<Page key={vue} vue={vue} />);
