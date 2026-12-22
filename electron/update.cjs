// Mises à jour : l'appli installée regarde s'il y a une version plus récente, et l'installe quand la personne clique.
// L'adresse des mises à jour vient du setup (voir electron-builder.cjs) ; chaque fichier est vérifié par son empreinte.
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { app } = require('electron');

const events = new EventEmitter();
let state = { status: 'none' }; // none | ready | loading | done, avec version, percent, error
let updater = null;
const set = s => { state = { ...state, ...s }; events.emit('state', state); };

function init() {
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return;
  updater = require('electron-updater').autoUpdater;
  updater.autoDownload = false; // 166 Mo : jamais sans demander, surtout pendant un jeu
  updater.autoInstallOnAppQuit = true; // déjà téléchargée ? elle s'installe en quittant
  updater.on('update-available', i => { if (state.status !== 'loading' && state.status !== 'done') set({ status: 'ready', version: i.version, error: '' }); });
  updater.on('download-progress', p => set({ percent: Math.floor(p.percent) }));
  updater.on('update-downloaded', i => set({ status: 'done', version: i.version }));
  updater.on('error', e => {
    console.error('mise à jour :', e.message);
    if (state.status === 'loading') set({ status: 'ready', error: 'Le téléchargement a échoué. Vérifie ta connexion, puis réessaie.' });
  });
  const check = () => { if (state.status === 'none' || state.status === 'ready') updater.checkForUpdates().catch(() => {}); };
  setTimeout(check, 4000);
  setInterval(check, 3 * 3600e3);
}

/** Recherche demandée par la personne : 'ready' | 'latest' | 'test' (lancée sans installateur) | 'error' */
async function look() {
  if (!updater) return 'test';
  if (state.status !== 'none') return 'ready';
  try { return (await updater.checkForUpdates())?.isUpdateAvailable ? 'ready' : 'latest'; } catch { return 'error'; }
}

/** Télécharge, ou installe et relance si c'est déjà téléchargé. */
function go(live) {
  if (!updater) return;
  if (state.status === 'ready') { set({ status: 'loading', percent: 0, error: '' }); updater.downloadUpdate().catch(() => {}); }
  else if (state.status === 'done') {
    if (live) throw new Error('Arrête ton live avant de redémarrer l’appli.');
    updater.quitAndInstall(true, true);
  }
}
module.exports = { events, init, look, go, state: () => state };
