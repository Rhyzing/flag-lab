/* node tests/wissen.js – niemand weiß mehr, als er sieht: neuer Ballhalter nach Handoff/Pitch, Optionsrouten */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  { ok } = require('./lib.js'),
  S = { yard: 5, down: 1 },
  V = D.defenses.filter(d => d.id.startsWith('v_')),
  c = o => JSON.parse(JSON.stringify(o));
/* Ballwechsel: nur was nah ist oder in Laufrichtung liegt, wird aufgefrischt */
let n = 0,
  seen = 0,
  wrong = 0,
  blind = 0;
E.onSwap = o => {
  n++;
  let u = 0;
  for (const d of o.def) {
    const dx = d.x - o.x,
      dy = d.y - o.y,
      l = Math.hypot(dx, dy);
    let g = Math.abs(Math.atan2(dx, dy) - o.dir);
    if (g > Math.PI) g = 2 * Math.PI - g;
    if (d.seen) {
      seen++;
      if (l > 3.5 && g * 57.3 > 71) wrong++;
    } else u++;
  }
  if (u) blind++;
};
for (const p of D.plays.filter(p => (p.steps || []).length))
  for (const d of V) for (let s = 0; s < 25; s++) E.simulate(p, d, S, null, E.seedOf(s));
E.onSwap = null;
ok(
  'kein Rundumblick beim Ballwechsel',
  n > 200 && !wrong && blind > n * 0.03 && seen > n,
  `${n} Wechsel, bei ${blind} bleibt jemand ungesehen, ${wrong} Treffer außerhalb der Sicht`
);
/* Optionsroute: besser als Raten, aber nicht allwissend */
const R = { man: [0, 0], zone: [0, 0] };
for (const p0 of D.plays.slice(0, 10)) {
  const p = c(p0);
  p.players.forEach(q => {
    if (q.id !== 'Q' && q.route && q.route.length) q.option = 'sitzone';
  });
  for (const d of D.defenses) {
    const m = d.players.filter(q => q.job === 'man').length;
    if (m && m < 3) continue;
    for (let s = 0; s < 25; s++)
      for (const l of E.simulate(p, d, S, null, E.seedOf(s), true).log) {
        const k = / liest (Man|Zone) /.exec(l.m);
        if (k) {
          const q = R[m ? 'man' : 'zone'];
          q[0]++;
          q[1] += k[1] === 'Man' ? 1 : 0;
        }
      }
  }
}
const a = R.man[1] / R.man[0],
  b = R.zone[1] / R.zone[0];
ok(
  'Optionsroute liest Verhalten',
  a - b > 0.15 && a < 0.85 && b > 0.1,
  `Mann erkannt ${(a * 100).toFixed(0)} %, Zone für Mann gehalten ${(b * 100).toFixed(0)} %`
);
/* Gleiche Bilder, andere Zuteilung: Die Wahl darf nicht an einem Namen im Code hängen */
const src = require('fs').readFileSync(__dirname + '/../src/engine.js', 'utf8'),
  f = src.slice(src.indexOf('function looksMan'), src.indexOf('const order ='));
ok('Optionsroute greift nicht auf die Zuteilung zu', f.length > 100 && !/\.man\b|\.job\b|isMan/.test(f));
