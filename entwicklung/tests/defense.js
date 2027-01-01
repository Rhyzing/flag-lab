/* node tests/defense.js – Vorlagen: Blitz, 4-Across, Rotation, Off-Man, Fake-Blitz, Down und Distance */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  { ok, mirror } = require('./lib.js'),
  c = o => JSON.parse(JSON.stringify(o)),
  V = D.defenses.filter(d => d.id.startsWith('v_')),
  N = 300,
  by = id => V.find(d => d.id === id),
  S0 = { yard: 5, down: 1 };
const run = (p, d, sit = S0, n = N) => Array.from({ length: n }, (_, s) => E.simulate(p, d, sit, null, E.seedOf(s), true)),
  has = (r, re) => r.log.some(l => re.test(l.m)),
  idx = r => Object.fromEntries(r.meta.map((m, k) => [m.side + m.id, k])),
  snap = r => r.frames.find(f => f.ph !== 'pre'),
  last = (r, T) => {
    const F = r.frames.filter(f => f.ph !== 'pre' && f.t <= T);
    return F[F.length - 1];
  },
  avg = a => a.reduce((s, v) => s + v, 0) / a.length;
const P = c(D.plays[1]);
P.players.forEach(q => (q.motion = null));
const F4 = ['CL', 'SL', 'SR', 'CR'];
ok(
  'acht Vorlagen, immer genau ein Blitzer',
  V.length === 8 && V.every(d => d.players.filter(q => q.job === 'rush').length === 1 && d.players.find(q => q.job === 'rush').y >= 7)
);
ok(
  'nur C0 ist Man',
  V.every(d => (d.id === 'v_c0') === d.players.some(q => q.job === 'man'))
);
for (const d of V.filter(d => d.id !== 'v_c0')) {
  const R = run(P, d);
  const ac = R.filter(r => has(r, /getarnt/)).length,
    H = R.filter(r => has(r, /getarnt/)),
    ys = F4.map(k => avg(H.map(r => snap(r).p[idx(r)['d' + k]][1])));
  const deepN = d.players.filter(q => q.zone && q.zone.y >= 10).length,
    t = run(P, { ...d, match: false }).filter(r => last(r, 9).t > 1.9),
    dp = t.map(r => {
      const i = idx(r),
        f = last(r, 2);
      return F4.filter(k => f.p[i['d' + k]][1] > 9.5).length;
    });
  ok(
    `${d.name}: 4-Across`,
    ac / N > 0.85 && ac / N < 0.95 && Math.max(...ys) - Math.min(...ys) < 0.4,
    ((ac / N) * 100).toFixed(0) + ' %, Tiefe ' + ys.map(v => v.toFixed(1)).join('/')
  );
  ok(`${d.name}: ${deepN} tief nach dem Snap`, avg(dp) > deepN - 0.3 && avg(dp) < deepN + 0.9, avg(dp).toFixed(2));
}
/* Heavy: von der Strong Side flach, tief, flach, tief. Light umgekehrt. */
const trips = c(P);
trips.players.find(q => q.id === 'X').x = 15;
trips.players.find(q => q.id === 'Y').x = 18.5;
trips.players.find(q => q.id === 'Z').x = 22;
const mt = mirror(trips);
for (const [p, side, n] of [
  [trips, 1, 'Strong Side rechts'],
  [mt, -1, 'Strong Side links']
])
  for (const [id, want] of [
    ['v_c2h', 'FTFT'],
    ['v_c2l', 'TFTF']
  ]) {
    const all = run(p, by(id)),
      R = all.filter(r => last(r, 9).t > 1.5);
    let good = 0,
      bx = 0,
      sx = 0;
    for (const r of R) {
      const i = idx(r),
        F = last(r, 1.8).p,
        S = snap(r).p,
        o = F4.slice().sort((a, b) => side * (S[i['d' + b]][0] - S[i['d' + a]][0]));
      const y = o.map(k => F[i['d' + k]][1]),
        m = (Math.max(...y) + Math.min(...y)) / 2;
      if (y.map(v => (v > m ? 'T' : 'F')).join('') === want) good++;
    }
    for (const r of all)
      if (has(r, new RegExp(n))) {
        /* Der Blitzer wechselt die Seite, steht aber immer leicht versetzt */ const v = Math.abs(snap(r).p[idx(r).dB][0] - 12.5);
        sx += v / all.length;
        if (v > 0.3) bx++;
      }
    ok(`${by(id).name}, ${n}: ${want}`, good / R.length > 0.8, `${good} von ${R.length}`);
    ok('  Blitz versetzt aus der Mitte', bx > all.length * 0.9 && sx > 1 && sx < 2, `im Mittel ${sx.toFixed(1)} yd`);
  }
const y0 = (d, s) =>
  run(P, d, s, 120).flatMap(r => {
    const i = idx(r),
      f = snap(r);
    return F4.map(k => f.p[i['d' + k]][1]);
  });
{
  const y = y0(by('v_c0'), S0);
  y.sort((a, b) => a - b);
  const q = f => y[(f * y.length) | 0];
  ok(
    'Off-Man steht 5–7 yd entfernt',
    q(0.1) >= 4.7 && q(0.9) <= 7.3 && q(0.9) - q(0.1) > 1,
    `${q(0.1).toFixed(1)} bis ${q(0.9).toFixed(1)}`
  );
}
const lg = avg(y0(by('v_c4'), { yard: 5, down: 3 })),
  sh = avg(y0(by('v_c4'), { yard: 21, down: 3 }));
ok('langes Down tiefer, kurzes enger', lg > sh + 1, `${lg.toFixed(1)} yd gegen ${sh.toFixed(1)} yd`);
const bl = V.flatMap(d => run(P, d, S0, 120)),
  b = bl.filter(r => has(r, /täuscht einen Blitz an/));
ok(
  'Fake-Blitz kommt vor, der Vortäuscher bleibt vor der LOS',
  b.length / bl.length > 0.08 && b.length / bl.length < 0.3 && !bl.some(r => has(r, /illegaler Rush/)),
  ((b.length / bl.length) * 100).toFixed(0) + ' %'
);
{
  const o = D.defenses.slice(0, 8);
  ok(
    'bisherige Defenses unverändert',
    o.every(d => !d.shell && !d.rot && !d.dd && !d.fakeB && !d.offMan)
  );
}
