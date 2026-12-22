// Processus principal Electron : fenêtre, capture d'écran, création des accès LiveKit.
// La clé secrète LiveKit reste ici (jamais envoyée à l'interface).
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { app, BrowserWindow, ipcMain, desktopCapturer, session, clipboard, shell, nativeImage, screen, powerSaveBlocker, Tray, Menu, safeStorage } = require('electron');
// La version donnée aux amis n'a ni clés ni ces modules : elle sert à regarder.
const ENV = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV)) require('dotenv').config({ path: ENV });
const native = require('./native.cjs');
const share = require('./share.cjs');
const discord = require('./discord.cjs');
const friends = require('./friends.cjs');
const popups = require('./popups.cjs');
const update = require('./update.cjs');
const marks = require('./marks.cjs');
const web = require('./web.cjs');

const DEV = process.argv.includes('--dev');

// Sur certains PC (testé ici avec une RTX 5080), le bac à sable du processus graphique plante :
// Chromium retombe alors sur l'encodage logiciel (~13 i/s). Sans lui, l'encodeur NVIDIA/AMD/Intel
// est utilisé (~30 à 60 i/s, sans charger le processeur).
app.commandLine.appendSwitch('disable-gpu-sandbox');
let { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
let configured = Boolean(LIVEKIT_URL && LIVEKIT_API_KEY && LIVEKIT_API_SECRET);

// Appli installée : pas de fichier .env, les clés sont collées dans l'appli et chiffrées par Windows.
const keyFile = () => path.join(app.getPath('userData'), 'livekit.bin');
function useKeys({ url, key, secret }) { LIVEKIT_URL = url; LIVEKIT_API_KEY = key; LIVEKIT_API_SECRET = secret; configured = true; }
function loadKeys() {
  if (configured) return;
  try { useKeys(JSON.parse(safeStorage.decryptString(fs.readFileSync(keyFile())))); } catch { /* pas de clés : cette appli sert à regarder */ }
}
async function saveKeys(v) {
  const k = { url: String(v?.url || '').trim().replace(/\/$/, ''), key: String(v?.key || '').trim(), secret: String(v?.secret || '').trim() };
  if (!/^wss:\/\/[\w.-]+(:\d+)?$/.test(k.url)) throw new Error('L’adresse du projet doit commencer par wss://');
  if (!k.key || !k.secret) throw new Error('Il manque la clé ou le secret.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows ne peut pas protéger ces clés, je ne les enregistre pas.');
  const { RoomServiceClient } = require('livekit-server-sdk');
  await new RoomServiceClient(k.url.replace('wss', 'https'), k.key, k.secret).listRooms().catch(() => { throw new Error('LiveKit refuse ces clés. Vérifie que les trois viennent du même projet.'); });
  fs.writeFileSync(keyFile(), safeStorage.encryptString(JSON.stringify(k)));
  useKeys(k);
}

let chosenSourceId = null; // écran ou fenêtre choisi dans l'interface
let hdrWindowId = null; // fenêtre cachée de la conversion HDR, à capturer à la place
let owner = null; // la fenêtre qui diffuse : une seule à la fois
let awake = null; // empêche la mise en veille pendant le live

const shortId = () => crypto.randomBytes(3).toString('hex');

// Le pseudo devient l'identité dans le salon (+ suffixe pour qu'elle reste unique).
function guestName(pseudo) {
  const clean = String(pseudo || '').trim().replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 24).replace(/^_+/, '');
  return (clean || 'Ami') + '#' + shortId();
}

async function makeToken(identity, room, canPublish, hidden = false) {
  const { AccessToken } = require('livekit-server-sdk');
  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity, ttl: '8h' });
  at.addGrant({ roomJoin: true, room, canPublish, canSubscribe: true, canPublishData: true, hidden });
  return at.toJwt();
}

let mainWin = null;
let tray = null;
const displayOf = new Map(); // source → écran, pour poser les repères
let liveId = 0; // change à chaque début et fin de live
let previewWin = null; // fenêtre "Voir comme un ami"

function createWindow({ hash, title = 'Streamtiz', width = 1280, height = 717, options } = {}) {
  const win = new BrowserWindow({
    width,
    height,
    useContentSize: true,
    minWidth: 820,
    minHeight: 520,
    backgroundColor: '#17181e',
    titleBarStyle: 'hidden', // pas de barre Windows : l'appli dessine la sienne, avec ses boutons
    title,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    ...options,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Les liens externes s'ouvrent dans le navigateur, pas dans l'appli.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  for (const ev of ['maximize', 'unmaximize']) win.on(ev, () => win.webContents.send('window:max', win.isMaximized()));

  if (hash) win.on('page-title-updated', e => e.preventDefault()); // garde le titre "Aperçu…"
  if (DEV) win.loadURL('http://127.0.0.1:5173' + (hash ? '#' + hash : ''));
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), hash ? { hash } : undefined);
  return win;
}

// Coin haut-gauche d'un écran, en pixels réels
function screenPoint(displayId) {
  const d = screen.getAllDisplays().find(x => String(x.id) === String(displayId));
  return d && screen.dipToScreenPoint({ x: d.bounds.x, y: d.bounds.y });
}

/** Éteint tout ce qui concerne le live. */
function releaseCapture(id = owner) {
  if (id !== owner) return; // cette fenêtre ne diffusait pas : on ne coupe pas l'autre
  owner = null;
  marks.enable(false);
  native.stop('hdr'); native.stop('audio'); hdrWindowId = null;
  if (awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
}
function endLive() {
  liveId++;
  share.stop(); friends.cancelAll();
  return discord.finish();
}

function openMain() {
  if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.show(); mainWin.focus(); return; }
  mainWin = createWindow();
  mainWin.on('close', () => web.close());
  mainWin.webContents.on('did-start-navigation', e => { if (e.isMainFrame && !e.isSameDocument) web.close(); }); // page rechargée
  mainWin.on('closed', () => {
    mainWin = null;
    // Fermer arrête toujours le live (voir capture:prepare) et l'aperçu. Avec des amis, l'appli reste près de l'horloge pour leurs invitations.
    if (previewWin && !previewWin.isDestroyed()) previewWin.close();
    if (!friends.reachable()) return app.quit();
    endLive();
    showTray(true);
  });
}
function showTray(closed) {
  if (!friends.reachable()) { tray?.destroy(); tray = null; return; }
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip('Streamtiz');
    tray.on('click', openMain);
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ouvrir', click: openMain },
    { label: 'Ne pas déranger', type: 'checkbox', checked: friends.state().dnd, click: i => friends.set('dnd', i.checked) },
    { type: 'separator' },
    { label: 'Quitter', click: () => app.quit() },
  ]));
  const flag = path.join(app.getPath('userData'), 'horloge-vue');
  if (closed && !fs.existsSync(flag)) {
    fs.writeFileSync(flag, '');
    tray.displayBalloon({ title: 'Je reste joignable', content: 'Tes amis peuvent encore t’inviter. Clic droit sur cette icône pour quitter.' });
  }
}

// Une seule appli à la fois : la relancer rouvre la fenêtre
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', openMain);

app.whenReady().then(() => {
  loadKeys();
  friends.load();
  popups.init(createWindow);
  const tell = (ch, v) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(ch, v); };
  friends.events.on('state', s => { tell('friends:state', s); showTray(); });
  friends.events.on('notice', n => tell('friends:notice', n));
  update.init();
  update.events.on('state', u => tell('update:state', u));
  const tried = f => (_e, ...a) => Promise.resolve().then(() => f(...a)).then(() => ({}), e => ({ error: e.message }));
  ipcMain.on('config:can-stream', e => { e.returnValue = configured; });
  ipcMain.handle('config:keys', tried(saveKeys));
  ipcMain.handle('update:get', () => ({ ...update.state(), current: app.getVersion() }));
  ipcMain.handle('update:look', () => update.look());

  // Navigateur pour choisir une vidéo : seule la fenêtre principale peut le commander
  const main = f => (e, ...a) => { if (mainWin && e.sender === mainWin.webContents) f(...a); };
  ipcMain.on('web:open', main((b, url) => web.open(mainWin, b, url)));
  ipcMain.on('web:move', main(web.move));
  ipcMain.on('web:show', main(web.show));
  ipcMain.on('web:go', main(web.go));
  ipcMain.on('web:close', main(web.close));

  marks.init(createWindow);
  ipcMain.on('marks:on', (_e, on) => marks.enable(!!on));
  ipcMain.handle('marks:show', (_e, m) => (chosenSourceId ? marks.show(m, chosenSourceId, displayOf.get(chosenSourceId)) : false));
  ipcMain.handle('update:go', tried(() => update.go(awake !== null))); // awake : un live est en cours
  ipcMain.handle('friends:get', () => ({ ...friends.state(), boot: app.isPackaged ? app.getLoginItemSettings({ args: ['--discret'] }).openAtLogin : null }));
  ipcMain.handle('friends:do', tried((what, ...a) => {
    if (!['activate', 'add', 'accept', 'remove', 'mute', 'set'].includes(what)) throw new Error('action inconnue');
    return friends[what](...a);
  }));
  ipcMain.handle('friends:boot', (_e, on) => { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!on, args: ['--discret'] }); });
  ipcMain.handle('friends:invite', tried(async (id, room) => {
    const token = await makeToken(guestName(friends.find(id)?.name), room, false);
    await friends.invite(id, Buffer.from(JSON.stringify({ u: LIVEKIT_URL, t: token })).toString('base64url'));
  }));
  ipcMain.on('popup:reply', (_e, ref, what) => { if (['big', 'mini', 'no', 'hour'].includes(what)) popups.reply(ref, what); });
  ipcMain.on('viewer:hand', (e, what) => popups.gesture(BrowserWindow.fromWebContents(e.sender), what));
  ipcMain.on('viewer:mini', (e, mini) => popups.resize(BrowserWindow.fromWebContents(e.sender), !!mini));

  // YouTube demande à chaque logiciel de s'annoncer (sinon : erreur 153). On donne l'adresse du projet.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/embed/*'] }, (d, cb) => {
    cb({ requestHeaders: { ...d.requestHeaders, Referer: 'https://luckywin0x.github.io/' } });
  });

  // Quand l'interface appelle getDisplayMedia(), on répond avec la source choisie
  // (le son passe par le programme natif : celui de Chromium ne démarre pas sur certains PC).
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    if (hdrWindowId) return callback({ video: { id: hdrWindowId, name: 'Conversion HDR' } });
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
    const source = sources.find(s => s.id === chosenSourceId);
    // Ne jamais diffuser autre chose que ce qui a été choisi
    if (source) callback({ video: source }); else callback({});
  });

  ipcMain.handle('config:status', () => ({ configured, url: LIVEKIT_URL || null }));

  ipcMain.handle('sources:list', async () => {
    const [sources, screens] = await Promise.all([
      desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 960, height: 540 }, // assez grand pour servir aussi d'aperçu
      }),
      native.probe(),
    ]);
    for (const s of sources) displayOf.set(s.id, s.display_id);
    const mine = new Set(BrowserWindow.getAllWindows().map(w => w.getMediaSourceId()));
    const isHdr = s => {
      const p = screenPoint(s.display_id);
      return !!p && screens.some(x => x.hdr && x.x === p.x && x.y === p.y);
    };
    // La vignette de Chromium est délavée sur un écran HDR : on la remplace par une image convertie
    await Promise.all(sources.filter(isHdr).map(async s => {
      const p = screenPoint(s.display_id);
      const r = await native.shot(p.x + 10, p.y + 10, 960, 540);
      if (r) s.thumbnail = nativeImage.createFromBitmap(r.bgra, { width: r.w, height: r.h });
    }));
    return sources
      .filter(s => !s.thumbnail.isEmpty() && !mine.has(s.id))
      .map(s => ({ id: s.id, name: s.name, screen: s.id.startsWith('screen'), hdr: isHdr(s), thumb: 'data:image/jpeg;base64,' + s.thumbnail.toJPEG(86).toString('base64') }));
  });

  // Prépare la capture. Le programme natif convertit le HDR en couleurs normales, donne toujours une taille
  // d'image standard et garde le stream fluide quand l'appli est réduite. En cas d'échec, Chromium prend le relais.
  ipcMain.handle('capture:prepare', async (e, id, q, direct) => {
    if (owner !== null && owner !== e.sender.id) return { busy: true };
    if (owner === null) { const mine = owner = e.sender.id; e.sender.once('destroyed', () => releaseCapture(mine)); } // fenêtre fermée : la capture s'arrête
    chosenSourceId = id; hdrWindowId = null;
    native.stop('hdr');
    const d = screen.getAllDisplays().find(x => String(x.id) === String(displayOf.get(id)));
    if (d) { const k = Math.min(1, Math.max(d.bounds.width / q.w, d.bounds.height / q.h) * d.scaleFactor); q = { ...q, w: 2 * Math.round(q.w * k / 2), h: 2 * Math.round(q.h * k / 2) }; } // jamais plus grand que l'écran
    if (awake === null) awake = powerSaveBlocker.start('prevent-display-sleep');
    await e.sender.executeJavaScript('0', true); // Chromium n'accepte une capture que juste après un clic : vaut aussi pour les nouveaux essais
    if (direct) return { hdr: false };
    try {
      let kind = 'window', target = id.split(':')[1];
      if (id.startsWith('screen')) {
        const src = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })).find(s => s.id === id);
        const p = src && screenPoint(src.display_id);
        if (!p) return { hdr: false };
        kind = 'screen'; target = `${p.x + 10},${p.y + 10}`;
      }
      const r = await native.startHdr(kind, target, q, app.getAppMetrics().map(m => m.pid));
      hdrWindowId = `window:${r.hwnd}:0`;
      return { hdr: r.hdr };
    } catch (err) {
      console.error('HDR :', err.message);
      return { hdr: false, error: err.message };
    }
  });
  ipcMain.handle('capture:release', e => releaseCapture(e.sender.id));
  ipcMain.handle('audio:start', e => native.startAudio(pcm => { if (!e.sender.isDestroyed()) e.sender.send('audio:pcm', pcm); }));
  ipcMain.handle('audio:stop', () => native.stop('audio'));

  ipcMain.handle('room:create', async () => {
    if (!configured) throw new Error('LiveKit non configuré (.env)');
    const room = 'salon-' + shortId();
    return { url: LIVEKIT_URL, room, token: await makeToken('hote', room, true) };
  });

  // Un ami demande à diffuser aussi : l'hôte lui en donne le droit, ou le retire (ce qui coupe sa diffusion)
  ipcMain.handle('room:allow', tried(async (room, who, on) => {
    const { RoomServiceClient } = require('livekit-server-sdk');
    await new RoomServiceClient(LIVEKIT_URL.replace('wss', 'https'), LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
      .updateParticipant(room, who, { permission: { canPublish: !!on, canSubscribe: true, canPublishData: true } });
  }));

  // Une invitation = un accès pour UN ami (deux personnes avec le même accès s'éjecteraient).
  ipcMain.handle('invite:create', async (_e, room, pseudo) => {
    const name = guestName(pseudo);
    const token = await makeToken(name, room, false);
    const code = Buffer.from(JSON.stringify({ u: LIVEKIT_URL, t: token })).toString('base64url');
    const link = `https://meet.livekit.io/custom?liveKitUrl=${encodeURIComponent(LIVEKIT_URL)}&token=${token}`;
    return { name, code, link };
  });

  // "Voir comme un ami" : une 2e fenêtre qui rejoint le salon par LiveKit, exactement comme un ami
  // (même chemin réseau, même qualité). Son identité commence par "__apercu" pour être masquée de la liste.
  ipcMain.handle('preview:open', async (_e, room) => {
    if (previewWin && !previewWin.isDestroyed()) { previewWin.focus(); return; }
    const token = await makeToken('__apercu-' + shortId(), room, false, true);
    const code = Buffer.from(JSON.stringify({ u: LIVEKIT_URL, t: token })).toString('base64url');
    previewWin = createWindow({ hash: 'apercu=' + code, title: 'Aperçu : ce que voient tes amis', width: 960, height: 600 });
    previewWin.on('closed', () => { previewWin = null; });
  });

  ipcMain.on('window:do', (e, what) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (what === 'min') win?.minimize();
    if (what === 'max' && !popups.max(win)) win?.isMaximized() ? win.unmaximize() : win?.maximize();
    if (what === 'close') win?.close();
  });

  // Un seul lien pour tout le groupe (voir share.cjs)
  // Répond { link, sent } ; sent : envoyé dans Discord (true), échec (false), Discord pas relié (null)
  ipcMain.handle('share:start', async (_e, room) => {
    const id = ++liveId;
    const link = await share.start(async pseudo => {
      const token = await makeToken(guestName(pseudo), room, false);
      return Buffer.from(JSON.stringify({ u: LIVEKIT_URL, t: token })).toString('base64url');
    });
    if (!link) return null;
    const sent = await discord.announce(link);
    if (id !== liveId) await discord.finish(); // le live a été arrêté pendant l'envoi
    return { link, sent };
  });
  ipcMain.handle('share:stop', endLive);

  ipcMain.handle('discord:status', () => discord.status());
  ipcMain.handle('discord:connect', (_e, url) => discord.connect(url).then(ok => ({ ok }), e => ({ error: e.message })));
  ipcMain.handle('discord:forget', () => discord.forget());

  ipcMain.handle('clipboard:write', (_e, text) => clipboard.writeText(String(text)));

  // Lancée avec Windows, l'appli attend près de l'horloge sans ouvrir de fenêtre
  if (process.argv.includes('--discret') && friends.reachable()) showTray(); else openMain();
  showTray();
});

// Appli fermée en plein live : on prévient d'abord le salon Discord
app.on('before-quit', e => {
  if (!discord.busy()) return;
  e.preventDefault();
  discord.finish().finally(() => app.quit());
});
app.on('will-quit', () => share.stop());
app.on('window-all-closed', () => { if (!friends.reachable()) app.quit(); });
