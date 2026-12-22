// Le petit navigateur pour choisir une vidéo. Il est à part : ses propres cookies, aucun accès à l'appli ni au PC.
const { WebContentsView, session } = require('electron');
const videos = require('./videos.cjs');
const HOME = 'https://www.youtube.com/';
let view = null, owner = null, list = HOME, ready = false;

const tell = (what, v) => { if (owner && !owner.isDestroyed()) owner.webContents.send('web:event', what, v); };
const ok = url => /^https?:\/\//i.test(url);
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** « lecteur.site.com » et « site.com » sont le même site. */
const siteOf = url => {
  const h = hostOf(url), p = h.split('.');
  if (/^[\d.]+$|:/.test(h)) return h;
  return p.slice(p.length > 2 && p.at(-1).length === 2 && p.at(-2).length <= 3 ? -3 : -2).join('.');
};
// D'un résultat de recherche ou de YouTube, on va où l'on veut. Ailleurs, une page qui en ouvre une autre est presque toujours une pub.
const FREE = /^(duckduckgo|google|bing|qwant|ecosia|startpage|youtube)\./;
const stray = (from, to) => ok(from) && siteOf(from) !== siteOf(to) && !FREE.test(siteOf(from));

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
    if (size > 3e5 && d.resourceType === 'media' && !view.heard.includes(d.url)) { view.heard = [...view.heard, d.url].slice(-6); look(view); }
  });
}

/** Cherche les vidéos de la page, et ne prévient que si quelque chose a changé. YouTube a déjà sa propre détection. */
async function look(v) {
  if (view !== v || v.looking || !v.getVisible()) return;
  const w = v.webContents, at = w.getURL();
  if (!ok(at) || FREE.test(siteOf(at))) return;
  v.looking = true;
  try {
    const r = await videos.scan(w, v.heard), key = JSON.stringify(r);
    if (view === v && w.getURL() === at && key !== v.last) { v.last = key; tell('videos', r); }
  } catch { } finally { v.looking = false; }
}

function open(win, bounds, url) {
  close(); setup(); owner = win;
  view = new WebContentsView({ webPreferences: { partition: 'persist:navigateur', sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true } });
  const w = view.webContents, v = view;
  v.heard = []; v.last = ''; v.timer = setInterval(look, 2000, v); // un lecteur arrive souvent après la page
  view.setBorderRadius(18); view.setBackgroundColor('#0f0f0f');
  // Une pub ne remplace jamais la page de la vidéo : la personne décide (voir « Ouvrir quand même » dans browse.jsx)
  const refuse = u => { if (!ok(u)) return true; if (!stray(w.getURL(), u)) return false; tell('blocked', { url: u, host: hostOf(u) }); return true; };
  w.setWindowOpenHandler(({ url: u }) => { if (!refuse(u)) { v.byPage = true; w.loadURL(u).catch(() => {}).finally(() => { v.byPage = false; }); } return { action: 'deny' }; });
  w.on('will-navigate', e => { if (refuse(e.url)) e.preventDefault(); });
  // Un lien du site qui rebondit vers une pub. Une adresse tapée par la personne, elle, peut rebondir où elle veut.
  w.on('will-redirect', e => { if (e.isMainFrame && (e.initiator || v.byPage) && refuse(e.url)) e.preventDefault(); });
  w.on('will-prevent-unload', e => e.preventDefault()); // une page ne peut pas empêcher qu'on la quitte
  w.on('did-start-navigation', e => {
    if (!e.isMainFrame) return;
    if (!e.isSameDocument) v.heard = [];
    v.last = '';
    tell('url', { url: e.url });
  });
  const at = () => tell('page', { url: w.getURL(), back: w.navigationHistory.canGoBack(), forward: w.navigationHistory.canGoForward() });
  w.on('did-navigate', at); w.on('did-navigate-in-page', (_e, _u, main) => main && at());
  w.on('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3) tell('fail'); });
  w.on('dom-ready', () => look(v)); w.on('media-started-playing', () => look(v));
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
  const v = view; view = null; clearInterval(v.timer);
  if (owner && !owner.isDestroyed()) owner.contentView.removeChildView(v);
  v.webContents.close();
}
module.exports = { open, move, show, go, close };
