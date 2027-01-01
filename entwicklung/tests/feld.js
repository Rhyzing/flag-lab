/* node tests/feld.js – Receiver bleiben im Feld, niemand springt, Lauf nach Ballwechsel: Bewacher eines stehenden Abgebers wird frei */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  { ok } = require('./lib.js'),
  S = { yard: 5, down: 1 },
  V = D.defenses.filter(d => d.id.startsWith('v_'));
let n = 0,
  out = 0,
  jump = 0,
  mx = 0;
D.plays.forEach((p, i) => {
  for (const d of D.defenses)
    for (let s = 0; s < 8; s++) {
      const r = E.simulate({ ...p, moves: true }, d, S, null, E.seedOf(s * 31 + i), true),
        F = r.frames;
      n++;
      for (let a = 1; a < F.length; a++) {
        const dt = F[a].t - F[a - 1].t;
        F[a].p.forEach(([x, y], k) => {
          if (k < 5 && F[a].ph === 'live' && (x < 0 || x > 25)) out++;
          if (dt > 0 && F[a].ph === F[a - 1].ph) {
            const v = Math.hypot(x - F[a - 1].p[k][0], y - F[a - 1].p[k][1]) / dt;
            mx = Math.max(mx, v);
            if (v > 11.5) jump++;
          }
        });
      }
    }
});
ok('kein Receiver läuft vor dem Wurf ins Aus', !out, `${out} in ${n} Spielzügen`);
ok('niemand springt', !jump, `höchstes Tempo ${mx.toFixed(1)} yd/s`);
const so = D.plays.find(p => p.id === 'p_speedopt'),
  a = E.emptyAgg();
let c = 0;
for (const d of V)
  for (let s = 0; s < 150; s++) {
    const r = E.simulate(so, d, S, null, E.seedOf(s), true);
    E.addAgg(a, r);
    if (r.log.some(l => /Contain außen|gegen den Lauf hoch|nimmt den Ball bei/.test(l.m))) c++;
  }
ok('Speed Option: Die Defense stellt jemanden gegen den Lauf', c / a.n > 0.5, `${((c / a.n) * 100).toFixed(0)} %`);
ok(
  'Speed Option ist gut, aber kein Selbstläufer',
  a.runY / a.runN > 4 && a.runY / a.runN < 9.5,
  `${(a.runY / a.runN).toFixed(1)} yd je Lauf`
);
