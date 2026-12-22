// npx electron installeur/images.cjs : refait les images du setup, en double taille. Le setup les réduit selon l'écran.
const path = require('node:path'), fs = require('node:fs');
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('force-device-scale-factor', '2');
const css = `*{margin:0;box-sizing:border-box}html,body{background:transparent;overflow:hidden;color:#f3f2fa;font:400 17px/1.5 "Mona Sans Variable";-webkit-font-smoothing:antialiased}
.fluide,.fluide canvas{position:fixed;inset:0;width:100%;height:100%}.see,.show{position:fixed;width:262px;height:174px}.see{left:400px;top:96px}.show{left:500px;top:186px}
.zone{position:fixed;display:flex;flex-direction:column;justify-content:flex-end}h1{font-size:46px;line-height:1.06;font-weight:500;letter-spacing:-.035em}p{margin-top:16px;color:#dddaf0;font-size:16px}b{font-weight:550;font-size:18px;letter-spacing:-.02em;margin:auto 0}
.bouton{width:100%;height:100%;border-radius:99px;display:grid;place-items:center;font-weight:600;font-size:16px}.blanc{background:#eceaf8;color:#14122a}.blanc.vif{background:#fff}.doux{background:#ffffff24}.doux.vif{background:#ffffff3d}.petit{font-size:14px}.zone:has(.petit){background:#131126}
.rond.vif{background:#ffffff2e}svg{width:14px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}
.coche{display:flex;align-items:center;gap:11px;height:100%;font-size:15px}.coche i{width:22px;height:22px;border-radius:7px;border:1.5px solid #ffffff80;display:grid;place-items:center}.coche.oui i{background:#f3f2fa;border-color:#f3f2fa;color:#14122a}.coche svg{stroke-width:1.9}
.dossier{height:100%;border-radius:22px;background:#131126}`;
app.whenReady().then(async () => {
  const tmp = path.join(app.getPath('temp'), 'streamtiz-images'), out = path.join(__dirname, 'images');
  await require('esbuild').build({ entryPoints: [path.join(__dirname, 'images.jsx')], bundle: true, outfile: path.join(tmp, 'i.js'), jsx: 'automatic', loader: { '.woff2': 'file' } });
  fs.writeFileSync(path.join(tmp, 'i.html'), `<meta charset="utf-8"><link rel="stylesheet" href="i.css"><style>${css}</style><div id="root"></div><script src="i.js"></script>`);
  const w = new BrowserWindow({ width: 800, height: 500, useContentSize: true, frame: false, transparent: true, show: true, focusable: false, skipTaskbar: true, webPreferences: { backgroundThrottling: false } });
  await w.loadFile(path.join(tmp, 'i.html'));
  const js = c => w.webContents.executeJavaScript(c, true), z = ms => new Promise(r => setTimeout(r, ms));
  w.webContents.on('console-message', (_e, _l, m) => console.log('page :', m));
  for (const [nom, x, y, width, height] of [['fond', 0, 0, 800, 500], ...await js('liste')]) {
    await js(`montre(${JSON.stringify(nom)});document.fonts.ready.then(()=>1)`); await z(nom === 'fond' ? 900 : 160);
    const prends = () => w.webContents.capturePage({ x, y, width, height });
    const p = await prends().catch(() => z(300).then(prends)); // la capture échoue parfois une fois
    fs.writeFileSync(path.join(out, nom + (nom === 'fond' ? '.jpg' : '.png')), nom === 'fond' ? p.toJPEG(94) : p.toPNG());
  }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('images prêtes'); app.quit();
}).catch(e => { console.error(e); app.exit(1); });
