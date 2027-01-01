/* node tests/basis.js – Determinismus und Spiegelung */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js'),
  sit = { yard: 5, down: 1 },
  N = +process.env.N || 250;
exports.job = i => {
  const p = D.plays[i],
    pm = L.mirror(p),
    o = [];
  for (const d of D.defenses) {
    const dm = L.mirror(d),
      c = { a: 0, b: 0, ya: 0, yb: 0, y2: 0 };
    for (let s = 0; s < N; s++) {
      const o0 = (i * 50 + o.length) * 1000003,
        r = E.simulate(p, d, sit, null, o0 + s * 7919 + 1),
        q = E.simulate(pm, dm, sit, null, o0 + 500000000 + s * 7919);
      c.a += r.success;
      c.b += q.success;
      c.ya += r.yards;
      c.yb += q.yards;
      c.y2 += r.yards ** 2;
    }
    o.push(c);
  }
  return o;
};
if (L.isMain)
  (async () => {
    const ok = L.ok;
    /* gleicher Seed -> gleicher Ablauf, unabhängig davon, was vorher lief, und ohne Eingaben zu verändern */
    let x = 0,
      n = 0;
    const before = JSON.stringify([D.plays, D.defenses]);
    for (const p of D.plays)
      for (const d of D.defenses)
        for (let s = 1; s < 4; s++) {
          n++;
          const a = JSON.stringify(E.simulate(p, d, sit, null, s * 977, true));
          E.simulate(D.plays[s], D.defenses[s], sit, null, s);
          if (a !== JSON.stringify(E.simulate(p, d, sit, null, s * 977, true))) x++;
          const r = E.simulate(p, d, sit, null, s * 977);
          if (JSON.parse(a).yards !== r.yards) x++;
        }
    ok('Determinismus', !x, `${n} Abläufe, ${x} abweichend`);
    ok('Eingaben unverändert', before === JSON.stringify([D.plays, D.defenses]));
    /* eigener Zufall je Paarung, sonst hängen die Paarungen zusammen und z wird zu groß. Gespiegeltes Play gegen gespiegelte Defense: gleiche Quoten im Rahmen des Zufalls */
    const C = (
        await L.map(
          __filename,
          D.plays.map((_, i) => i)
        )
      ).flat(),
      S = k => C.reduce((q, c) => q + c[k], 0),
      T = C.length * N,
      z = C.map(c => L.z2(c.a, N, c.b, N)),
      sd = Math.sqrt(S('y2') / T - (S('ya') / T) ** 2),
      zs = L.z2(S('a'), T, S('b'), T),
      zy = (S('ya') - S('yb')) / T / (sd * Math.sqrt(2 / T)),
      zz = Math.sqrt(z.reduce((q, v) => q + v * v, 0) / z.length),
      mx = Math.max(...z.map(Math.abs));
    ok(
      'Spiegelung Erfolg',
      Math.abs(zs) < 3,
      `${((S('a') / T) * 100).toFixed(2)} % / ${((S('b') / T) * 100).toFixed(2)} %, z ${zs.toFixed(2)}`
    );
    ok('Spiegelung Yards', Math.abs(zy) < 3, `z ${zy.toFixed(2)}`);
    ok('Spiegelung je Paarung', zz < 1.25 && mx < 5, `Streuung ${zz.toFixed(2)} (1 = reiner Zufall), größte ${mx.toFixed(1)}`);
    if (process.env.V)
      D.defenses.forEach((d, j) => {
        let a = 0,
          b = 0;
        C.forEach((c, i) => {
          if (i % D.defenses.length === j) {
            a += c.a;
            b += c.b;
          }
        });
        console.log(d.name.padEnd(30), L.z2(a, N * D.plays.length, b, N * D.plays.length).toFixed(2));
      });
  })();
