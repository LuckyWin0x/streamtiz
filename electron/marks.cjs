// Les repères des amis, posés sur l'écran de l'hôte : de petites fenêtres transparentes qui laissent passer les clics.
// Elles sont absentes du stream (les amis dessinent les repères eux-mêmes), et n'existent que si l'hôte l'autorise.
const { screen } = require('electron');
const native = require('./native.cjs');
const W = 230, H = 80, MAX = 3;
let pool = [], create = null, on = false, idle = null;

const init = f => { create = f; };
const drop = () => { pool.forEach(p => { clearTimeout(p.timer); if (!p.win.isDestroyed()) p.win.destroy(); }); pool = []; };
function enable(v) { on = v; clearTimeout(idle); if (!on) drop(); }
/** Une fenêtre par ami qui montre, créée au premier repère seulement et fermée après 2 min sans repère : au repos, rien en mémoire. */
function windowFor(who) {
  clearTimeout(idle); idle = setTimeout(drop, 120000);
  let p = pool.find(q => q.who === who);
  if (!p && pool.length >= MAX) p = pool.reduce((a, b) => (a.used < b.used ? a : b)); // la plus ancienne
  if (!p) {
    const win = create({ hash: 'repere', title: 'Repère', width: W, height: H, options: { show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, hasShadow: false, skipTaskbar: true, focusable: false, minWidth: W, minHeight: H } });
    win.setAlwaysOnTop(true, 'screen-saver'); win.setIgnoreMouseEvents(true); win.setContentProtection(true);
    p = { win, timer: null, ready: new Promise(r => win.webContents.once('did-finish-load', r)) };
    pool.push(p);
  }
  p.who = who; p.used = Date.now();
  return p;
}

/** Où est la source sur l'écran, en unités d'Electron. null si on ne sait pas (fenêtre réduite…). */
let seen = { id: null, at: 0, box: null };
async function where(sourceId, displayId) {
  if (sourceId.startsWith('screen')) return screen.getAllDisplays().find(d => String(d.id) === String(displayId))?.bounds ?? null;
  if (seen.id === sourceId && Date.now() - seen.at < 800) return seen.box;
  const r = await native.rect(sourceId.split(':')[1]);
  seen = { id: sourceId, at: Date.now(), box: r && screen.screenToDipRect(null, r) };
  return seen.box;
}

/** x, y : de 0 à 1 dans l'image envoyée ; ratio : forme de cette image (la source peut y avoir des bandes noires). */
async function show({ id, who, x, y, ratio }, sourceId, displayId) {
  if (!on || ![x, y, ratio].every(Number.isFinite)) return false;
  const b = await where(sourceId, displayId);
  if (!b || !on) return false;
  const own = b.width / b.height;
  if (own > ratio) y = (y - 0.5) * (own / ratio) + 0.5; else x = (x - 0.5) * (ratio / own) + 0.5;
  if (x < 0 || x > 1 || y < 0 || y > 1) return false; // dans une bande noire
  const p = windowFor(who);
  await p.ready;
  if (p.win.isDestroyed()) return false;
  clearTimeout(p.timer);
  p.win.setBounds({ x: Math.round(b.x + x * b.width) - 40, y: Math.round(b.y + y * b.height) - 40, width: W, height: H });
  p.win.webContents.send('mark', { id, who });
  p.win.showInactive();
  p.timer = setTimeout(() => { if (!p.win.isDestroyed()) { p.win.hide(); p.win.webContents.send('mark', null); } }, 2600);
  return true;
}
module.exports = { init, enable, show };
