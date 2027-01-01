/* node tests/statistik.js – gleicher Zufall, Teilläufe, Unschärfe */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js'),
  ok = (...a) => L.ok(...a),
  sit = { yard: 5, down: 1 };
const run = (p, d, a, b, st = sit) => {
  const o = E.emptyAgg();
  for (let s = a; s < b; s++) E.addAgg(o, E.simulate(p, d, st, null, E.seedOf(s)));
  return o;
};
/* Trifft die angegebene Unschärfe? 60 Blöcke zu 200 Läufen gegen den Wert aus allen */
exports.job = ([i, j]) => {
  const B = [],
    T = E.emptyAgg();
  for (let k = 0; k < 60; k++) {
    const b = run(D.plays[i], D.defenses[j], k * 200, k * 200 + 200);
    B.push(b);
    E.addTo(T, b);
  }
  const p = T.succ / T.n,
    y = T.yards / T.n;
  return [B.filter(b => Math.abs(b.succ / b.n - p) <= E.ciP(b)).length, B.filter(b => Math.abs(b.yards / b.n - y) <= E.ciY(b)).length, 60];
};
if (L.isMain)
  (async () => {
    const a = run(D.plays[3], D.defenses[2], 0, 500),
      b = E.addTo(run(D.plays[3], D.defenses[2], 0, 200), run(D.plays[3], D.defenses[2], 200, 500)),
      num = (x, y, k = '') => {
        for (const i in y) {
          if (typeof y[i] === 'number') {
            if (Math.abs(x[i] - y[i]) > 1e-6) return k + i;
          } else if (y[i] && typeof y[i] === 'object') {
            const r = num(x[i], y[i], k + i + '.');
            if (r) return r;
          }
        }
        return '';
      };
    ok('Teilläufe ergeben zusammen den ganzen Lauf', !num(b, a) && !num(a, b), num(b, a));
    const r = run(D.plays[1], D.defenses[0], 0, 1000),
      p = run(D.plays[1], { ...D.defenses[0], level: 3 }, 0, 1000),
      same = run(D.plays[1], { ...D.defenses[0] }, 0, 1000);
    ok('gleiche Fassung, gleicher Zufall: Unterschied genau 0', same.succ === r.succ && E.ciD(r, same) <= 0.001);
    ok(
      'gleicher Zufall macht den Vergleich nicht ungenauer',
      E.ciD(r, p) <= Math.hypot(E.ciP(r), E.ciP(p)) * 1.03,
      `±${(E.ciD(r, p) * 100).toFixed(1)} statt ±${(Math.hypot(E.ciP(r), E.ciP(p)) * 100).toFixed(1)} Punkte`
    );
    const J = [];
    for (let i = 0; i < 19; i += 3) for (const j of [0, 2, 5]) J.push([i, j]);
    const C = await L.map(__filename, J),
      s = k => (C.reduce((q, c) => q + c[k], 0) / C.reduce((q, c) => q + c[2], 0)) * 100;
    ok('Unschärfe Erfolg trifft in rund 95 %', s(0) > 92 && s(0) < 98, s(0).toFixed(1) + ' %');
    ok('Unschärfe Yards trifft in rund 95 %', s(1) > 92 && s(1) < 98, s(1).toFixed(1) + ' %');
  })();
