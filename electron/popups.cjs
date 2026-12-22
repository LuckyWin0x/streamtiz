// Les invitations en bas à droite de l'écran, et la fenêtre pour regarder un ami (petite dans un coin, ou grande).
const fs = require('node:fs');
const path = require('node:path');
const { app, screen } = require('electron');
const friends = require('./friends.cjs');

const W = 380, H = 178, GAP = 12, LIFE = 40000;
const popups = new Map(); // ref → { win, invite, timer }
let viewer = null, create = null;

const encode = o => encodeURIComponent(JSON.stringify(o));
const area = () => screen.getPrimaryDisplay().workArea;
function stack() {
  const a = area();
  [...popups.values()].forEach((p, i) => p.win.setBounds({ x: a.x + a.width - W - GAP, y: a.y + a.height - (H + GAP) * (i + 1), width: W, height: H }));
}

function show(invite) {
  for (const [ref, p] of popups) if (p.invite.id === invite.id) close(ref); // une seule par ami
  if (popups.size >= 3) return;
  const win = create({
    hash: 'invitation=' + encode({ inv: invite.ref, name: invite.name, life: LIFE }), title: 'Invitation', width: W, height: H,
    options: { show: false, frame: false, resizable: false, maximizable: false, minimizable: false, skipTaskbar: true, focusable: false, minWidth: W, minHeight: H }, // focusable: false = ne vole pas le clavier au jeu
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setContentProtection(true); // invisible dans ton propre stream
  popups.set(invite.ref, { win, invite, timer: setTimeout(() => reply(invite.ref, 'timeout'), LIFE) });
  win.on('closed', () => { if (popups.get(invite.ref)?.win === win) { clearTimeout(popups.get(invite.ref).timer); popups.delete(invite.ref); } });
  stack();
  win.webContents.once('did-finish-load', () => { if (!win.isDestroyed()) win.showInactive(); });
}
function close(ref) {
  const p = popups.get(ref);
  if (!p) return null;
  clearTimeout(p.timer); popups.delete(ref);
  if (!p.win.isDestroyed()) p.win.destroy();
  stack();
  return p.invite;
}
/** what : 'big' | 'mini' | 'no' | 'hour' | 'timeout' */
function reply(ref, what) {
  const inv = close(ref);
  if (!inv) return;
  const yes = what === 'big' || what === 'mini';
  friends.answer(inv.id, ref, yes ? 'yes' : what);
  if (yes) watch(inv, what === 'mini');
}

function watch({ code, name }, mini) {
  if (viewer && !viewer.isDestroyed()) viewer.destroy();
  before = null;
  viewer = create({ hash: 'ami=' + encode({ code, name, mini }), title: 'Stream de ' + name, options: { show: false, frame: false, transparent: true, backgroundColor: '#00000000' } }); // transparente : permet les coins très arrondis
  const win = viewer;
  size(win, mini);
  win.webContents.once('did-finish-load', () => { if (win.isDestroyed()) return; if (mini) win.showInactive(); else win.show(); });
  win.on('closed', () => { if (viewer === win) viewer = null; });
}
/* La petite fenêtre, façon « image dans l'image » d'un téléphone : on l'attrape n'importe où, on la lance, elle se range dans le coin visé. */
const file = () => path.join(app.getPath('userData'), 'petite-fenetre.json');
let place = null; // { w, right, bottom } : dernière taille et dernier coin
const spot = () => { if (!place) { try { place = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { place = {}; } if (!(place.w >= 240 && place.w <= 960)) place = { w: 416, right: true, bottom: true }; } return place; };
const keep = () => fs.writeFile(file(), JSON.stringify(place), () => {});
const corner = (a, w, h, p) => ({ x: Math.round(p.right ? a.x + a.width - w - GAP : a.x + GAP), y: Math.round(p.bottom ? a.y + a.height - h - GAP : a.y + GAP), width: w, height: h });
let anim = null;
function glide(win, to) {
  clearInterval(anim);
  const from = win.getBounds(), t0 = Date.now();
  anim = setInterval(() => {
    const t = Math.min(1, (Date.now() - t0) / 300), k = 1 - (1 - t) ** 4;
    if (win.isDestroyed()) return clearInterval(anim);
    win.setBounds({ x: Math.round(from.x + (to.x - from.x) * k), y: Math.round(from.y + (to.y - from.y) * k), width: to.width, height: to.height });
    if (t === 1) clearInterval(anim);
  }, 12);
}
let hold = null; // geste en cours
/** what : 'grab' | 'left' | 'right' (début : déplacer, ou tirer un bord), 'move', 'drop' (fin) */
function gesture(win, what) {
  if (!win || win !== viewer || !win.isAlwaysOnTop()) return;
  const c = screen.getCursorScreenPoint(), now = Date.now();
  if (['grab', 'left', 'right'].includes(what)) { clearInterval(anim); const w = spot().w; hold = { what, c, w, b: { ...win.getBounds(), width: w, height: Math.round(w * 9 / 16) }, trail: [{ ...c, now }] }; return; } // taille gardée en mémoire : Windows l'arrondit à chaque lecture
  if (!hold) return;
  const { b } = hold, a = (hold.what === 'grab' ? screen.getDisplayNearestPoint(c) : screen.getDisplayMatching(b)).workArea; // changer la taille ne change pas d'écran
  if (what === 'move') {
    hold.trail = [...hold.trail.filter(p => now - p.now < 90), { ...c, now }];
    if (hold.what === 'grab') return win.setBounds({ x: b.x + c.x - hold.c.x, y: b.y + c.y - hold.c.y, width: b.width, height: b.height });
    // La taille change sans quitter le coin où la fenêtre est rangée
    const p = spot(), dx = (c.x - hold.c.x) * (hold.what === 'left' ? -1 : 1), w = 2 * Math.round(Math.min(Math.max(b.width + dx, 240), Math.min(960, a.width / 2)) / 2), h = Math.round(w * 9 / 16);
    hold.w = w;
    return win.setBounds({ x: p.right ? b.x + b.width - w : b.x, y: p.bottom ? b.y + b.height - h : b.y, width: w, height: h });
  }
  const was = hold, n = win.getBounds(); hold = null;
  if (was.what === 'grab') {
    if (Math.hypot(c.x - was.c.x, c.y - was.c.y) < 4) return; // simple clic
    const old = was.trail[0], dt = Math.max(16, now - old.now), vx = (c.x - old.x) / dt, vy = (c.y - old.y) / dt; // élan, en points par ms
    place = { w: was.w, right: n.x + n.width / 2 + vx * 180 > a.x + a.width / 2, bottom: n.y + n.height / 2 + vy * 180 > a.y + a.height / 2 };
  } else place = { ...spot(), w: was.w };
  keep(); glide(win, corner(a, was.w, Math.round(was.w * 9 / 16), place));
}

function size(win, mini) {
  clearInterval(anim); hold = null;
  const a = win.isVisible() ? screen.getDisplayMatching(win.getBounds()).workArea : area();
  if (before) { before = null; win.webContents.send('window:max', false); }
  win.setMinimumSize(...(mini ? [240, 135] : [820, 520]));
  win.setMaximizable(!mini); win.setResizable(!mini);
  win.setAlwaysOnTop(mini, 'screen-saver');
  const p = spot(), w = Math.min(1280, a.width), h = Math.min(756, a.height);
  win.setBounds(mini ? corner(a, p.w, Math.round(p.w * 9 / 16), p) : { x: a.x + Math.round((a.width - w) / 2), y: a.y + Math.round((a.height - h) / 2), width: w, height: h });
  if (!mini && win.isVisible()) win.focus();
}

/** Agrandir ou rétablir : Windows ne sait pas le faire proprement pour une fenêtre transparente. */
let before = null;
function max(win) {
  const a = screen.getDisplayMatching(win.getBounds()).workArea;
  if (before) { win.setBounds(before); before = null; } else { before = win.getBounds(); win.setBounds(a); }
  win.webContents.send('window:max', !!before);
}

function init(createWindow) {
  create = createWindow;
  friends.events.on('invite', show);
  friends.events.on('cancel', ref => close(ref));
}
module.exports = { init, reply, gesture, max: win => { if (!win || win !== viewer) return false; max(win); return true; }, resize: (win, mini) => { if (win && win === viewer) size(win, mini); } };
