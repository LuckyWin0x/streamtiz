// Les invitations en bas à droite de l'écran, et la fenêtre pour regarder un ami (petite dans un coin, ou grande).
const { BrowserWindow, screen } = require('electron');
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
  viewer = create({ hash: 'ami=' + encode({ code, name, mini }), title: 'Stream de ' + name, options: { show: false } });
  const win = viewer;
  size(win, mini);
  win.webContents.once('did-finish-load', () => { if (win.isDestroyed()) return; if (mini) win.showInactive(); else win.show(); });
  win.on('closed', () => { if (viewer === win) viewer = null; });
}
function size(win, mini) {
  const a = area();
  if (win.isMaximized()) win.unmaximize();
  win.setAspectRatio(mini ? 16 / 9 : 0);
  win.setMinimumSize(...(mini ? [272, 153] : [820, 520]));
  win.setMaximizable(!mini);
  win.setAlwaysOnTop(mini, 'screen-saver');
  const w = mini ? 416 : Math.min(1280, a.width), h = mini ? 234 : Math.min(756, a.height);
  win.setBounds(mini
    ? { x: a.x + a.width - w - GAP, y: a.y + a.height - h - GAP, width: w, height: h }
    : { x: a.x + Math.round((a.width - w) / 2), y: a.y + Math.round((a.height - h) / 2), width: w, height: h });
  if (!mini && win.isVisible()) win.focus();
}

function init(createWindow) {
  create = createWindow;
  friends.events.on('invite', show);
  friends.events.on('cancel', ref => close(ref));
}
module.exports = { init, reply, resize: (win, mini) => { if (win && win === viewer) size(win, mini); } };
