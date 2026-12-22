// Le petit navigateur pour choisir une vidéo. Il est à part : ses propres cookies, aucun accès à l'appli ni au PC.
const { WebContentsView, session } = require('electron');
const HOME = 'https://www.youtube.com/';
let view = null, owner = null, list = HOME, ready = false;

const tell = (what, v) => { if (owner && !owner.isDestroyed()) owner.webContents.send('web:event', what, v); };
const ok = url => /^https?:\/\//i.test(url);

function setup() {
  if (ready) return; ready = true;
  const s = session.fromPartition('persist:navigateur');
  s.setPermissionRequestHandler((_w, _p, cb) => cb(false)); // ni micro, ni caméra, ni notifications
  s.setPermissionCheckHandler(() => false);
  s.on('will-download', e => e.preventDefault());
  // Une vidéo « simple » (un fichier) peut être lue par tout le monde. On la repère à son type, sans toucher à la page.
  s.webRequest.onHeadersReceived((d, cb) => {
    cb({});
    if (!view || d.webContentsId !== view.webContents.id || d.statusCode >= 300 || !d.url.startsWith('https:') || d.url.length > 2000) return;
    const h = n => { const k = Object.keys(d.responseHeaders || {}).find(x => x.toLowerCase() === n); return k ? String(d.responseHeaders[k][0]) : ''; };
    if (!/^video\/(mp4|webm|ogg)/i.test(h('content-type')) || /\.googlevideo\.com$/.test(new URL(d.url).hostname)) return;
    const size = +(h('content-range').split('/')[1] || h('content-length')) || 0;
    if (size > 3e5 && d.resourceType === 'media') { view.found = true; tell('video', { url: d.url, title: view.webContents.getTitle() }); }
  });
}

function open(win, bounds, url) {
  close(); setup(); owner = win;
  view = new WebContentsView({ webPreferences: { partition: 'persist:navigateur', sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const w = view.webContents, v = view;
  view.setBorderRadius(18); view.setBackgroundColor('#0f0f0f');
  w.setWindowOpenHandler(({ url: u }) => { if (ok(u)) w.loadURL(u).catch(() => {}); return { action: 'deny' }; });
  w.on('will-navigate', e => { if (!ok(e.url)) e.preventDefault(); });
  w.on('did-start-navigation', e => {
    if (!e.isMainFrame) return;
    v.found = false;
    tell('url', { url: e.url });
  });
  const at = () => tell('page', { url: w.getURL(), back: w.navigationHistory.canGoBack(), forward: w.navigationHistory.canGoForward() });
  w.on('did-navigate', at); w.on('did-navigate-in-page', (_e, _u, main) => main && at());
  w.on('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3) tell('fail'); });
  w.on('media-started-playing', () => setTimeout(() => { if (view === v && !v.found && !/(^|\.)youtube\.com$/.test(new URL(w.getURL()).hostname)) tell('locked'); }, 2500));
  win.contentView.addChildView(view); move(bounds);
  w.loadURL(ok(url || '') ? url : list).catch(() => {});
}
function move(b) { if (view && b) view.setBounds({ x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }); }
/** Cache la page quand un panneau de l'appli s'ouvre : elle serait dessinée par-dessus. */
function show(v) { view?.setVisible(!!v); }
function go(what) {
  if (!view) return;
  const h = view.webContents.navigationHistory;
  if (what === 'back') { if (h.canGoBack()) h.goBack(); } else if (what === 'forward') { if (h.canGoForward()) h.goForward(); } else if (ok(what)) view.webContents.loadURL(what).catch(() => {});
}
/** Ferme tout : au repos, le navigateur ne prend ni mémoire ni processeur. from : la page à retrouver la prochaine fois. */
function close(from) {
  if (from && ok(from)) list = from;
  if (!view) return;
  const v = view; view = null;
  if (owner && !owner.isDestroyed()) owner.contentView.removeChildView(v);
  v.webContents.close();
}
module.exports = { open, move, show, go, close };
