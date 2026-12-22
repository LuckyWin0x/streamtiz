// Amis et invitations. Les messages passent par ntfy.sh (relais gratuit, sans compte) : ils sont chiffrés pour
// le destinataire et signés par l'expéditeur, donc le relais ne peut ni les lire ni les imiter.
// Un "code ami" = pseudo + boîte de réception + clé de la boîte + clé publique de signature.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { app, safeStorage } = require('electron');
const { createGuard } = require('./spam.cjs');

const RELAY = 'https://ntfy.sh/';
const events = new EventEmitter(); // 'state', 'notice' {text, kind}, 'invite' {id, ref, name, code}, 'cancel' ref
const guard = createGuard();
const seen = new Set(); // messages déjà traités
const pending = new Map(); // invitations envoyées : ref → { id, got, timer }
const lastSent = new Map();
let data = null, stream = null;

const b64 = b => Buffer.from(b).toString('base64url');
const cleanName = n => String(n || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 24) || 'Ami';
const file = () => path.join(app.getPath('userData'), 'amis.bin');
const find = id => data.friends.find(f => f.id === id);
const pubKey = p => crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(p, 'base64url')]), format: 'der', type: 'spki' });

function load() {
  try { data = JSON.parse(safeStorage.decryptString(fs.readFileSync(file()))); } catch { data = { me: null, friends: [], refused: [], dnd: false, stay: true, since: 0 }; }
  if (data.me) listen();
}
function save() {
  fs.writeFileSync(file(), safeStorage.encryptString(JSON.stringify(data)));
  events.emit('state', state());
}

/** Ce que l'interface voit : jamais les clés, sauf mon code à donner. */
const state = () => ({
  me: data.me && { name: data.me.name, code: b64(JSON.stringify(card())) },
  friends: data.friends.map(({ id, name, status, muted }) => ({ id, name, status, muted: !!muted })),
  dnd: data.dnd, stay: data.stay,
});
const card = () => ({ n: data.me.name, t: data.me.topic, k: data.me.key, p: data.me.pub });

function readCard(c) {
  const ok = c && /^[\w-]{20,40}$/.test(c.t) && /^[\w-]{43}$/.test(c.k) && /^[\w-]{43}$/.test(c.p);
  return ok ? { id: c.p, name: cleanName(c.n), topic: c.t, key: c.k } : null;
}

function activate(name) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows ne peut pas protéger tes clés, je ne les crée pas.');
  if (data.me) data.me.name = cleanName(name);
  else {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    data.me = {
      name: cleanName(name),
      topic: 'sea-' + b64(crypto.randomBytes(18)),
      key: b64(crypto.randomBytes(32)),
      pub: b64(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)),
      priv: b64(privateKey.export({ format: 'der', type: 'pkcs8' })),
    };
    data.since = Math.floor(Date.now() / 1000);
    listen();
  }
  save();
}

/* ---------- Envoi ---------- */
async function send(friend, type, extra = {}) {
  const ref = extra.ref || b64(crypto.randomBytes(9));
  const m = JSON.stringify({ type, mid: b64(crypto.randomBytes(9)), at: Date.now(), to: friend.id, from: card(), ...extra, ref });
  const key = crypto.createPrivateKey({ key: Buffer.from(data.me.priv, 'base64url'), format: 'der', type: 'pkcs8' });
  const s = b64(crypto.sign(null, Buffer.from(m), key));
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(friend.key, 'base64url'), iv);
  const body = Buffer.concat([iv, c.update(JSON.stringify({ m, s })), c.final(), c.getAuthTag()]).toString('base64url');
  // Seules les demandes d'ami attendent sur le relais que l'autre allume son PC
  const keep = type === 'hello' || type === 'welcome';
  const r = await fetch(RELAY + friend.topic, { method: 'POST', body, headers: keep ? {} : { Cache: 'no' }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r) throw new Error('Pas de connexion Internet, ou le relais ne répond pas.');
  if (r.status === 429) throw new Error('Trop de messages envoyés aujourd’hui. Envoie plutôt le lien.');
  if (!r.ok) throw new Error('Le relais a refusé le message. Réessaie dans un moment.');
  return ref;
}
const quiet = p => p.catch(e => console.error('amis :', e.message));

function decode(text) {
  const raw = Buffer.from(text, 'base64url');
  const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(data.me.key, 'base64url'), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(-16));
  const { m, s } = JSON.parse(Buffer.concat([d.update(raw.subarray(12, -16)), d.final()]));
  const msg = JSON.parse(m), who = readCard(msg.from);
  if (!who || msg.to !== data.me.pub || !crypto.verify(null, Buffer.from(m), pubKey(who.id), Buffer.from(s, 'base64url'))) throw new Error('signature');
  return { msg, who };
}

/* ---------- Réception ---------- */
async function listen() {
  const me = stream = {}; // un nouvel appel remplace l'ancien
  for (let wait = 1000; stream === me; wait = Math.min(wait * 2, 60000)) {
    const stop = me.abort = new AbortController();
    let dog;
    const alive = () => { clearTimeout(dog); dog = setTimeout(() => stop.abort(), 100000); }; // le relais fait signe toutes les 45 s
    try {
      alive();
      const r = await fetch(`${RELAY}${data.me.topic}/json?since=${data.since}`, { signal: stop.signal });
      if (!r.ok) throw new Error('relais ' + r.status);
      let buf = '';
      const text = new TextDecoder();
      for await (const chunk of r.body) {
        alive(); wait = 1000;
        buf += text.decode(chunk, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop();
        if (buf.length > 20000) throw new Error('message trop long');
        for (const l of lines) {
          let ev; try { ev = JSON.parse(l); } catch { continue; }
          if (ev.event !== 'message' || ev.topic !== data.me.topic) continue;
          if (ev.time >= data.since) { data.since = ev.time + 1; save(); }
          try { receive(decode(ev.message)); } catch { /* message illisible ou faux : ignoré */ }
        }
      }
    } catch { /* coupure : on retente */ }
    clearTimeout(dog);
    await new Promise(r => setTimeout(r, wait));
  }
}

function receive({ msg, who }) {
  const slow = msg.type === 'hello' || msg.type === 'welcome';
  if (seen.has(msg.mid) || Math.abs(Date.now() - msg.at) > (slow ? 13 * 3600e3 : 5 * 60e3)) return;
  seen.add(msg.mid);
  if (seen.size > 2000) seen.delete(seen.values().next().value);
  const f = find(who.id);

  if (msg.type === 'hello') {
    if (f?.status === 'ask') return;
    if (f) { // déjà ami, ou on s'est ajoutés tous les deux
      const fresh = f.status !== 'ok';
      Object.assign(f, who, { status: 'ok' }); save(); quiet(send(f, 'welcome'));
      if (fresh) events.emit('notice', { text: `${f.name} est maintenant ton ami`, kind: 'ok' });
      return;
    }
    if (data.refused.includes(who.id) || data.friends.filter(x => x.status === 'ask').length >= 5) return;
    data.friends.push({ ...who, status: 'ask' }); save();
    events.emit('notice', { text: `${who.name} veut t’ajouter en ami` });
    return;
  }
  if (msg.type === 'welcome') {
    if (f?.status !== 'sent') return;
    Object.assign(f, who, { status: 'ok' }); save();
    events.emit('notice', { text: `${f.name} a accepté ta demande`, kind: 'ok' });
    return;
  }
  if (f?.status !== 'ok') return; // seuls les amis acceptés peuvent aller plus loin

  if (msg.type === 'invite') {
    let ok = false;
    try { ok = JSON.parse(Buffer.from(msg.code, 'base64url')).u.startsWith('wss://'); } catch { /* code invalide */ }
    if (!ok) return;
    quiet(send(f, 'got', { ref: msg.ref })); // "bien reçue", même en silence : l'autre ne sait pas qu'il est coupé
    if (!data.dnd && !f.muted && guard.allow(f.id)) events.emit('invite', { id: f.id, ref: msg.ref, name: f.name, code: msg.code });
  }
  if (msg.type === 'cancel') events.emit('cancel', msg.ref);
  const p = pending.get(msg.ref);
  if (!p || p.id !== f.id) return;
  if (msg.type === 'got') p.got = true;
  if (msg.type === 'answer') {
    clearTimeout(p.timer); pending.delete(msg.ref);
    events.emit('notice', msg.yes ? { text: `${f.name} arrive`, kind: 'ok' } : { text: `${f.name} ne peut pas maintenant` });
  }
}

/* ---------- Actions de l'interface ---------- */
async function add(text) {
  let c = null;
  try { c = readCard(JSON.parse(Buffer.from(String(text).trim(), 'base64url'))); } catch { /* pas un code */ }
  if (!c) throw new Error('Ce n’est pas un code ami. Demande-lui de cliquer sur « Copier mon code ».');
  if (c.id === data.me.pub) throw new Error('C’est ton propre code. Colle celui de ton ami.');
  const f = find(c.id);
  if (f?.status === 'ok') throw new Error(`${f.name} est déjà ton ami.`);
  if (f?.status === 'ask') return accept(c.id);
  await send(c, 'hello');
  data.refused = data.refused.filter(x => x !== c.id);
  if (!f) data.friends.push({ ...c, status: 'sent' });
  save();
}
async function accept(id) {
  const f = find(id);
  if (f?.status !== 'ask') return;
  await send(f, 'welcome');
  f.status = 'ok'; save();
}
function remove(id) { // refuse une demande, ou retire un ami
  data.friends = data.friends.filter(f => f.id !== id);
  data.refused = [id, ...data.refused.filter(x => x !== id)].slice(0, 200);
  save();
}
function mute(id, on) { const f = find(id); if (f) { f.muted = !!on; save(); } }
function set(key, value) { if (key === 'dnd' || key === 'stay') { data[key] = !!value; save(); } }

async function invite(id, code) {
  const f = find(id);
  if (f?.status !== 'ok') throw new Error('Cet ami n’a pas encore accepté ta demande.');
  const left = 60 - Math.floor((Date.now() - (lastSent.get(id) || 0)) / 1000);
  if (left > 0) throw new Error(`${f.name} a déjà ton invitation. Réessaie dans ${left} s.`);
  lastSent.set(id, Date.now());
  const ref = b64(crypto.randomBytes(9)), p = { id, got: false };
  pending.set(ref, p);
  try { await send(f, 'invite', { ref, code }); } catch (e) { pending.delete(ref); lastSent.delete(id); throw e; }
  setTimeout(() => { if (pending.get(ref) === p && !p.got) events.emit('notice', { text: `${f.name} n’a pas l’appli ouverte. Envoie-lui plutôt le lien`, kind: 'warn' }); }, 9000);
  p.timer = setTimeout(() => pending.delete(ref), 60000);
}
/** Fin du live : les invitations encore à l'écran chez les amis disparaissent. */
function cancelAll() {
  for (const [ref, p] of pending) { clearTimeout(p.timer); const f = find(p.id); if (f) quiet(send(f, 'cancel', { ref })); }
  pending.clear(); lastSent.clear();
}
function answer(id, ref, what) {
  guard.answered(id, what);
  const f = find(id);
  if (f && what !== 'timeout') quiet(send(f, 'answer', { ref, yes: what === 'yes' }));
}
const reachable = () => !!data?.me && data.stay; // reste près de l'horloge une fois la fenêtre fermée

module.exports = { events, load, state, activate, add, accept, remove, mute, set, invite, cancelAll, answer, reachable, find: id => find(id) };
