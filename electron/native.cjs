// Lance le petit programme natif (native/) : son du PC et conversion HDR.
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

const EXE = path.join(__dirname, '..', 'native', 'bin', 'out', 'capture.exe');
const running = {}; // { audio, hdr } : un seul de chaque à la fois

function stop(kind) {
  const p = running[kind];
  delete running[kind];
  if (!p) return;
  const end = () => { p.stdin.on('error', () => {}); p.stdin.end(); }; // il s'arrête quand son entrée se ferme
  // La fenêtre cachée doit survivre à la capture : si elle disparaît pendant que Chromium referme la sienne,
  // son fil de capture se bloque et plus aucune image ne démarre jusqu'à la relance de l'appli.
  if (kind === 'hdr') setTimeout(end, 1500); else end();
}

/** Écrans vus par Windows, avec leur mode HDR (coordonnées en pixels réels). */
const probe = () => new Promise(resolve => {
  execFile(EXE, ['probe'], { timeout: 5000 }, (err, out) => {
    try { resolve(err ? [] : JSON.parse(out)); } catch { resolve([]); }
  });
});

/** Son du PC, sans celui de l'appli ni les voix de Discord. onData reçoit du PCM float stéréo 48 kHz. */
function startAudio(onData) {
  stop('audio');
  return new Promise((resolve, reject) => {
    const p = running.audio = spawn(EXE, ['audio', String(process.pid)]);
    let err = '';
    const timer = setTimeout(() => reject(new Error('le son ne démarre pas')), 8000);
    p.stderr.on('data', d => { err += d; if (err.includes('PRET')) { clearTimeout(timer); resolve(); } });
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('exit', () => { clearTimeout(timer); reject(new Error(err.trim() || 'son arrêté')); });
    let rest = Buffer.alloc(0); // on n'envoie que des échantillons entiers (8 octets)
    p.stdout.on('data', d => {
      const all = rest.length ? Buffer.concat([rest, d]) : d;
      const n = all.length - (all.length % 8);
      rest = Buffer.from(all.subarray(n));
      if (n && running.audio === p) onData(new Uint8Array(all.subarray(0, n)));
    });
  });
}

/** Capture d'un écran ou d'une fenêtre, avec conversion HDR si besoin. Répond { hwnd, w, h, hdr } : la fenêtre cachée à capturer à la place de l'écran. */
function startHdr(kind, target, { w, h, fps }, pids) {
  stop('hdr');
  return new Promise((resolve, reject) => {
    const p = running.hdr = spawn(EXE, ['hdr', kind, target, String(w), String(h), String(fps), pids.join(',')]);
    let out = '', err = '';
    const timer = setTimeout(() => { reject(new Error('la conversion HDR ne démarre pas')); if (running.hdr === p) stop('hdr'); }, 8000);
    p.stderr.on('data', d => { err += d; });
    p.stdout.on('data', d => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); try { resolve(JSON.parse(out)); } catch (e) { reject(e); } }
    });
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('exit', () => { clearTimeout(timer); reject(new Error(err.trim() || 'conversion HDR arrêtée')); });
  });
}

/** Image fixe d'un écran HDR en couleurs normales : { w, h, bgra } ou null. */
const shot = (x, y, w, h) => new Promise(resolve => {
  execFile(EXE, ['shot', `${x},${y}`, String(w), String(h)], { timeout: 5000, encoding: 'buffer', maxBuffer: 64e6 }, (err, out) => {
    if (err || out.length < 8) return resolve(null);
    resolve({ w: out.readInt32LE(0), h: out.readInt32LE(4), bgra: out.subarray(8) });
  });
});

/** Place d'une fenêtre sur l'écran, ou null. */
const rect = hwnd => new Promise(resolve => {
  if (!/^\d+$/.test(hwnd)) return resolve(null);
  execFile(EXE, ['rect', hwnd], { timeout: 3000 }, (err, out) => { try { resolve(err ? null : JSON.parse(out)); } catch { resolve(null); } });
});

module.exports = { probe, rect, shot, startAudio, startHdr, stop };
