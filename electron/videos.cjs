// Repère les vidéos d'une page ouverte dans le petit navigateur, sans que la personne ait à les lancer.
// Tout ce qui vient de la page est vérifié ici : elle ne peut que proposer des adresses.
const { session } = require('electron');

// Lu dans chaque cadre de la page, car les lecteurs sont souvent dans un cadre à part
const LOOK = `(() => {
  const clean = t => String(t || '').replace(/\\s+/g, ' ').trim().slice(0, 90), out = [];
  const near = e => clean(e.title || e.getAttribute('aria-label') || e.closest('figure')?.querySelector('figcaption')?.textContent || e.closest('article, section')?.querySelector('h1, h2, h3')?.textContent);
  const size = e => { const r = e.getBoundingClientRect(); return Math.round(r.width * r.height); };
  for (const v of document.querySelectorAll('video')) out.push({ urls: [v.currentSrc, v.src, ...[...v.querySelectorAll('source')].map(s => s.src)].filter(Boolean).slice(0, 5), title: near(v), size: size(v), live: v.readyState > 0 });
  for (const f of document.querySelectorAll('iframe')) { const u = f.src || f.dataset.src || ''; if (/youtube(-nocookie)?\\.com\\/embed\\//.test(u)) out.push({ urls: [u], title: near(f), size: size(f) }); }
  return out.slice(0, 20);
})()`;

const known = new Map(); // adresse → peut-elle être lue par tout le monde ?
/** Un ami n'a ni les cookies ni la page : on demande le début du fichier comme il le ferait. */
async function shared(url) {
  if (known.has(url)) return known.get(url);
  if (known.size > 300) known.clear();
  const s = session.fromPartition('essai-video'); // en mémoire, sans cookies
  let good = false;
  try {
    const r = await s.fetch(url, { headers: { Range: 'bytes=0-1' }, credentials: 'omit', signal: AbortSignal.timeout(6000) });
    const size = +((r.headers.get('content-range') || '').split('/')[1] || r.headers.get('content-length')) || 0;
    good = r.ok && /^video\/(mp4|webm|ogg)/i.test(r.headers.get('content-type') || '') && size > 3e5;
    r.body?.cancel().catch(() => {});
  } catch { }
  known.set(url, good);
  return good;
}
const youtube = u => u.match(/^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})(?:[?/#]|$)/)?.[1];
const isVideo = u => typeof u === 'string' && u.length <= 2000 && u.startsWith('https://') && !/\.googlevideo\.com$/.test(new URL(u).hostname);

/** { list: [{ id, title }], locked } : les vidéos à regarder ensemble, la plus grande d'abord. locked : il y en a une, mais le site la garde.
    heard : fichiers vus passer pendant la lecture. */
async function scan(wc, heard = []) {
  const frames = wc.mainFrame.framesInSubtree.slice(0, 30), page = wc.getTitle(), found = new Map();
  const read = await Promise.all(frames.map(f => Promise.race([f.executeJavaScript(LOOK).catch(() => []), new Promise(r => setTimeout(r, 1500, []))])));
  const all = read.flat().filter(v => v && Array.isArray(v.urls) && (v.size > 3e4 || !v.size));
  let locked = false;
  for (const v of all.concat(heard.map(u => ({ urls: [u], size: 0 })))) {
    let id = null;
    for (const u of v.urls) {
      try { id = youtube(String(u)); if (id && !/^[\w-]{11}$/.test(id)) id = null; if (!id && isVideo(u) && await shared(u)) id = u; } catch { id = null; }
      if (id) break;
    }
    if (id) { if (!found.has(id)) found.set(id, { id, title: String(v.title || '').slice(0, 90), size: +v.size || 0 }); }
    else if (v.live && v.size > 6e4) locked = true;
  }
  const list = [...found.values()].sort((a, b) => b.size - a.size).slice(0, 8);
  return { list: list.map((v, i) => ({ id: v.id, title: /^(youtube )?video player$/i.test(v.title) || !v.title ? (list.length > 1 ? 'Vidéo ' + (i + 1) : page) : v.title })), locked: locked && !list.length };
}
module.exports = { scan };
