// Envoie le lien du live dans un salon Discord, par un webhook que l'utilisateur colle lui-même.
// L'adresse du webhook permet d'écrire dans le salon : elle est chiffrée par Windows et ne quitte jamais ce fichier.
const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const file = () => path.join(app.getPath('userData'), 'discord.bin');
const VALID = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
let message = null; // { url, id } : le message du live en cours

function read() {
  try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(file()))); } catch { return null; }
}
const call = (url, method, body) => fetch(url, {
  method,
  headers: { 'content-type': 'application/json' },
  body: body && JSON.stringify({ ...body, allowed_mentions: { parse: [] } }),
  signal: AbortSignal.timeout(6000),
});

/** Ce que l'interface a le droit de savoir : relié ou non, et le nom du webhook. */
const status = () => { const c = read(); return c ? { name: c.name } : null; };

async function connect(text) {
  const url = String(text || '').trim().split('?')[0].replace(/\/$/, '');
  if (!VALID.test(url)) throw new Error('Ce n’est pas une adresse de webhook Discord. Elle commence par https://discord.com/api/webhooks/');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows ne peut pas protéger cette adresse, je ne l’enregistre pas.');
  const r = await call(url, 'GET').catch(() => null);
  if (!r) throw new Error('Discord ne répond pas. Vérifie ta connexion, puis réessaie.');
  if (!r.ok) throw new Error('Discord ne reconnaît pas ce webhook. Recopie son adresse.');
  const { name } = await r.json();
  fs.writeFileSync(file(), safeStorage.encryptString(JSON.stringify({ url, name })));
  return status();
}
const forget = () => fs.rmSync(file(), { force: true });

/** Répond true si le message est parti, false s'il a échoué, null si Discord n'est pas relié. */
async function announce(link) {
  const c = read();
  if (!c) return null;
  try {
    const r = await call(c.url + '?wait=true', 'POST', { content: `🔴 Je suis en direct ! Clique pour regarder : ${link}` });
    if (!r.ok) return false;
    message = { url: c.url, id: (await r.json()).id };
    return true;
  } catch { return false; }
}

/** À la fin du live, le lien mort est remplacé dans le salon. */
async function finish() {
  const m = message; message = null;
  if (m) await call(`${m.url}/messages/${m.id}`, 'PATCH', { content: 'Le live est terminé.' }).catch(() => {});
}

module.exports = { status, connect, forget, announce, finish, busy: () => !!message };
