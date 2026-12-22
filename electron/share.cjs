// Un seul lien pour tout le groupe.
// Un mini serveur local sert la page web des amis et leur donne à chacun leur accès (la clé LiveKit reste ici).
// cloudflared (programme officiel de Cloudflare) lui prête une adresse publique, le temps du live seulement.
const http = require('node:http');
const { Resolver } = require('node:dns').promises;
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const DIST = path.join(__dirname, '..', 'dist');
const TUNNEL = path.join(__dirname, '..', 'native', 'cloudflared.exe');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
let server = null, tunnel = null;

/** Démarre le serveur local. makeCode(pseudo) fabrique l'accès d'un ami. */
function serve(makeCode) {
  const key = crypto.randomBytes(9).toString('base64url'); // sans cette clé dans l'adresse, on n'obtient rien
  let recent = []; // limite les demandes d'accès : 30 par minute
  server = http.createServer(async (req, res) => {
    const end = (code, body = '', type = 'text/plain') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }); res.end(body); };
    const parts = new URL(req.url, 'http://x').pathname.split('/').slice(1);
    if (parts[0] !== key) return end(404);
    if (parts.length === 1) { res.writeHead(302, { location: `/${key}/` }); return res.end(); }

    if (req.method === 'POST' && parts[1] === 'join') {
      recent = recent.filter(t => Date.now() - t < 60000);
      if (recent.length >= 30) return end(429);
      recent.push(Date.now());
      let body = '';
      for await (const c of req) { body += c; if (body.length > 500) return end(413); }
      try { return end(200, await makeCode(JSON.parse(body).pseudo)); } catch { return end(400); }
    }
    if (req.method !== 'GET') return end(405);
    // Seulement la page des amis et ses fichiers
    const file = parts.length === 2 && parts[1] === '' ? 'regarder.html' : parts.length === 3 && parts[1] === 'assets' && /^[\w.-]+$/.test(parts[2]) ? 'assets/' + parts[2] : null;
    if (!file) return end(404);
    fs.readFile(path.join(DIST, file), (err, data) => (err ? end(404) : end(200, data, TYPES[path.extname(file)] || 'application/octet-stream')));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, key }));
  });
}

/** Attend que l'adresse existe sur Internet (4 s environ). Un ami qui clique trop tôt ne pourrait plus l'ouvrir
    pendant un moment : son PC retient que l'adresse n'existe pas. */
async function ready(host, alive) {
  const dns = new Resolver({ timeout: 2000, tries: 1 });
  dns.setServers(['1.1.1.1', '1.0.0.1']); // sans passer par la mémoire de Windows
  const end = Date.now() + 15000;
  while (alive() && Date.now() < end) {
    try { if ((await dns.resolve4(host)).length) return; } catch { /* pas encore */ }
    await new Promise(r => setTimeout(r, 700));
  }
}

/** Répond le lien public, ou null si cloudflared n'est pas installé (l'appli propose alors un lien par ami). */
async function start(makeCode) {
  stop();
  if (!fs.existsSync(TUNNEL)) return null;
  const { port, key } = await serve(makeCode);
  let p;
  const link = await new Promise((resolve, reject) => {
    p = tunnel = spawn(TUNNEL, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { windowsHide: true });
    let log = '', host = null;
    const timer = setTimeout(() => { reject(new Error('lien du groupe trop long à créer')); if (tunnel === p) stop(); }, 30000);
    p.stderr.on('data', d => {
      if (log.length < 50000) log += d;
      host ??= log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
      if (host && /Registered tunnel connection/.test(log)) { clearTimeout(timer); resolve(`${host}/${key}/`); }
    });
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('exit', () => { clearTimeout(timer); reject(new Error('lien du groupe arrêté')); });
  });
  await ready(new URL(link).hostname, () => tunnel === p);
  if (tunnel !== p) throw new Error('lien du groupe arrêté');
  return link;
}

function stop() {
  tunnel?.kill(); tunnel = null;
  server?.close(); server?.closeAllConnections(); server = null;
}

module.exports = { start, stop, serve };
