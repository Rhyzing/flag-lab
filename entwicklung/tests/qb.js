/* node tests/qb.js – Sichtfeld, Blickwechsel, Entscheidung, Antizipation */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  KO = require('../src/konstanten.js'),
  L = require('./lib.js'),
  N = 40;
exports.job = ([dec, over, i, M, from = 0]) => {
  KO.reset();
  Object.assign(KO.K, over);
  const a = E.emptyAgg(),
    x = { ant: 0, thr: 0, blind: 0, gap: [], n: [] };
  for (const d of D.defenses)
    for (let s = 0; s < (M || N); s++) {
      const r = E.simulate(
        { ...D.plays[i], moves: true },
        d,
        { yard: 5, down: 1 },
        { off: { Q: { decision: dec } }, def: {} },
        E.seedOf(s + from),
        true
      );
      E.addAgg(a, r);
      x.n.push([+r.success, E.points(r, { yard: 5, down: 1 })]);
      const eye = r.log.filter(l => /liest \d+\. /.test(l.m));
      eye.slice(1).forEach((l, k) => {
        if (k < 2) x.gap.push(l.t - eye[k].t);
      });
      if (r.target) {
        x.thr++;
        if (r.ant) x.ant++;
        const w = r.log.find(l => /^Wurf auf /.test(l.m)),
          last = eye.filter(l => l.t <= w.t).pop(),
          id = q => r.meta.findIndex(m => m.side === 'o' && (m.label === q || m.id === q));
        if (!last) continue;
        const f = r.frames.find(f => f.ph !== 'pre' && f.t >= w.t - 0.06),
          h = f.p[f.h ? id(f.h) : id('Q')],
          A = f.p[id(last.m.split('. ')[1])],
          B = f.p[id(r.target)];
        if (!A || !B || !h) continue;
        const u = [A[0] - h[0], A[1] - h[1]],
          v = [B[0] - h[0], B[1] - h[1]],
          l = Math.hypot(...v),
          g = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / l))) * 57.3;
        if (l > 4.5 && g > 60) x.blind++;
      }
    }
  KO.reset();
  return { a, x };
};
if (L.isMain)
  (async () => {
    const V = [
        [30, {}],
        [75, {}],
        [100, {}],
        [75, { qFov: 180, qMiss: 0 }],
        [75, { qTurn: 0.01, qFix: 0.01 }]
      ],
      J = V.flatMap(v => D.plays.map((_, i) => [...v, i])),
      O = await L.map(__filename, J),
      P = D.plays.length;
    const T = V.map((_, k) => {
      const o = O.slice(k * P, k * P + P),
        a = E.emptyAgg();
      o.forEach(b => E.addTo(a, b.a));
      return {
        a,
        n: o.flatMap(b => b.x.n),
        ant: o.reduce((s, b) => s + b.x.ant, 0),
        thr: o.reduce((s, b) => s + b.x.thr, 0),
        blind: o.reduce((s, b) => s + b.x.blind, 0),
        gap: o.flatMap(b => b.x.gap)
      };
    });
    const avg = a => a.reduce((s, v) => s + v, 0) / a.length,
      z = (p, q, k) => {
        const d = p.n.map((v, i) => q.n[i][k] - v[k]),
          m = avg(d);
        return m / Math.sqrt(avg(d.map(v => (v - m) ** 2)) / d.length);
      },
      pc = (v, t) => ((v / t.a.n) * 100).toFixed(1) + ' %',
      [a, b, c, all, quick] = T;
    L.ok(
      'Entscheidung 30 → 75 besser',
      z(a, b, 0) > 2.5 && z(a, b, 1) > 0,
      `Erfolg ${pc(a.a.succ, a)} → ${pc(b.a.succ, b)}, z ${z(a, b, 0).toFixed(1)} / Punkte ${z(a, b, 1).toFixed(1)}`
    );
    /* Punkte streuen stark: eigene Läufe, vierfache Zahl */ const Q2 = [75, 100].map(d => D.plays.map((_, i) => [d, {}, i, 4 * N, 5000])),
      O2 = await L.map(__filename, Q2.flat()),
      [b4, c4] = [0, 1].map(k => ({ n: O2.slice(k * P, k * P + P).flatMap(q => q.x.n) }));
    L.ok(
      'Entscheidung 75 → 100 besser',
      z(b, c, 0) > 2 && z(b4, c4, 1) > 2,
      `Erfolg ${pc(b.a.succ, b)} → ${pc(c.a.succ, c)}, z ${z(b, c, 0).toFixed(1)} / Punkte ${z(b4, c4, 1).toFixed(1)}`
    );
    L.ok('gute Entscheider werfen weniger INT', a.a.int > b.a.int && b.a.int > c.a.int, [a, b, c].map(t => pc(t.a.int, t)).join(' → '));
    L.ok(
      'liest schneller',
      avg(a.gap) > avg(b.gap) && avg(b.gap) > avg(c.gap),
      [a, b, c].map(t => avg(t.gap).toFixed(2) + ' s').join(' → ')
    );
    L.ok('Blickwechsel kostet Zeit', avg(b.gap) > avg(quick.gap) + 0.03, `${avg(b.gap).toFixed(2)} s statt ${avg(quick.gap).toFixed(2)} s`);
    L.ok(
      'wirft nie blind außerhalb des Sichtfelds',
      !T.slice(0, 3).some(t => t.blind),
      T.slice(0, 3)
        .map(t => t.blind)
        .join('/') +
        ' von ' +
        b.thr
    );
    L.ok(
      'eingeschränkte Sicht kostet',
      z(b, all, 1) > 2,
      `Punkte z ${z(b, all, 1).toFixed(1)}, INT ${pc(b.a.int, b)} statt ${pc(all.a.int, all)}`
    );
    L.ok(
      'Antizipationswürfe, mehr bei guter Entscheidung',
      a.ant / a.thr < b.ant / b.thr && b.ant / b.thr < c.ant / c.thr && b.ant / b.thr > 0.03, // seit 2.13 enger Break: Der Receiver ist früher heraus, es zählt nur der Wurf vor dem Bogen
      [a, b, c].map(t => ((t.ant / t.thr) * 100).toFixed(0) + ' %').join(' → ')
    );
  })();
