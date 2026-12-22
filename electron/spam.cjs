// Anti-spam : décide si une invitation a le droit de s'afficher. Celui qui invite n'en sait rien.
const MIN = 60000;

function createGuard() {
  const people = new Map(); // id → { last, quietUntil, refused, ignored }
  let shown = []; // toutes les invitations affichées récemment
  const of = id => people.get(id) || people.set(id, { last: -Infinity, quietUntil: 0, refused: 0, ignored: 0 }).get(id);
  return {
    allow(id, now = Date.now()) {
      const p = of(id);
      shown = shown.filter(t => now - t < 10 * MIN);
      if (now < p.quietUntil) return false; // en silence après un refus
      if (now - p.last < MIN) return false; // une par minute et par ami
      if (shown.length >= 6) return false; // six en dix minutes, tous amis confondus
      p.last = now; shown.push(now);
      return true;
    },
    /** what : 'yes' | 'no' | 'hour' | 'timeout' */
    answered(id, what, now = Date.now()) {
      const p = of(id);
      if (what === 'yes') { p.refused = 0; p.ignored = 0; p.quietUntil = 0; }
      if (what === 'no') p.quietUntil = now + (++p.refused >= 2 ? 60 : 5) * MIN; // 5 min, puis 1 h
      if (what === 'hour') p.quietUntil = now + 60 * MIN;
      if (what === 'timeout' && ++p.ignored >= 3) { p.ignored = 0; p.quietUntil = now + 30 * MIN; }
    },
  };
}
module.exports = { createGuard };
