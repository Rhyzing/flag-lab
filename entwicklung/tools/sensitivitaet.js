/* node tools/sensitivitaet.js <ausgabe.json> [läufe=40] [playbook.json|-] [konstanten,durch,komma|alle] [faktor=0.2]
   Jede Konstante ±20 %, gleiche Seeds. Gezählt wird nur ein Rangtausch zweier Plays, der vorher UND nachher deutlicher als der Zufall ist (je 1,64 Standardfehler). Grundrauschen: dieselbe Zählung mit anderen Seeds ohne Änderung. */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  KO = require('../src/konstanten.js'),
  L = require('../tests/lib.js'),
  fs = require('fs');
const [out, n_, book, which, f_] = process.argv.slice(2),
  S = { yard: 5, down: 1 };
exports.job = ([k, f, i, N, off, book]) => {
  KO.reset();
  if (k) KO.K[k] *= f;
  const pl = book ? JSON.parse(fs.readFileSync(book)).plays : D.plays;
  let n = 0,
    s1 = 0,
    p1 = 0,
    p2 = 0,
    y = 0;
  for (const d of D.defenses.filter(d => d.id.startsWith('v_')))
    for (let s = 0; s < N; s++) {
      const r = E.simulate({ ...pl[i], moves: true }, d, S, null, E.seedOf(s + off)),
        p = r.success ? 1 : 0;
      n++;
      s1 += p;
      y += r.yards;
    }
  KO.reset();
  return { n, m: s1 / n, v: ((s1 / n) * (1 - s1 / n)) / n, y: y / n };
};
const flips = (A, B) => {
  const o = [];
  for (let i = 0; i < A.length; i++)
    for (let j = i + 1; j < A.length; j++) {
      const a = (A[i].m - A[j].m) / Math.sqrt(A[i].v + A[j].v || 1),
        b = (B[i].m - B[j].m) / Math.sqrt(B[i].v + B[j].v || 1);
      if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 1.64) o.push([i, j]);
    }
  return o;
};
const rank = A => {
    const s = A.map((a, i) => [a.m, i]).sort((x, y) => y[0] - x[0]),
      r = [];
    s.forEach((q, k) => (r[q[1]] = k + 1));
    return r;
  },
  rho = (A, B) => {
    const a = rank(A),
      b = rank(B),
      n = a.length;
    return 1 - (6 * a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0)) / (n * (n * n - 1));
  },
  avg = A => A.reduce((s, a) => s + a.m, 0) / A.length;
if (L.isMain)
  (async () => {
    const N = +n_ || 40,
      bk = book && book !== '-' ? book : null,
      pl = bk ? JSON.parse(fs.readFileSync(bk)).plays : D.plays,
      f = +f_ || 0.2,
      keys = !which || which === 'alle' ? Object.keys(KO.DEF) : which.split(','),
      P = pl.map((_, i) => i),
      V = [
        [null, 1, 0],
        [null, 1, 50000]
      ].concat(
        keys.flatMap(k => [
          [k, 1 - f, 0],
          [k, 1 + f, 0]
        ])
      ),
      O = await L.map(
        __filename,
        V.flatMap(([k, q, o]) => P.map(i => [k, q, i, N, o, bk]))
      ),
      T = V.map((_, q) => O.slice(q * P.length, (q + 1) * P.length)),
      base = T[0];
    const row = (q, t) => ({
        k: V[q][0],
        f: V[q][1],
        erfolg: avg(t),
        delta: avg(t) - avg(base),
        rho: rho(base, t),
        flips: flips(base, t).map(([i, j]) => [pl[i].name, pl[j].name])
      }),
      R = T.map((t, q) => row(q, t));
    fs.writeFileSync(
      out,
      JSON.stringify({ N, n: base[0].n, plays: pl.map(p => p.name), basis: base.map(b => b.m), rauschen: R[1], reihen: R.slice(2) })
    );
    console.log('Rauschen: Rangtausche', R[1].flips.length, 'rho', R[1].rho.toFixed(3));
    for (const r of R.slice(2)
      .sort((a, b) => b.flips.length - a.flips.length || a.rho - b.rho)
      .slice(0, 25))
      console.log(
        r.k.padEnd(11),
        r.f.toFixed(1),
        'Erfolg',
        (r.delta * 100).toFixed(1).padStart(5),
        'rho',
        r.rho.toFixed(3),
        'Tausche',
        r.flips.length
      );
  })();
