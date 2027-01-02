/* node tests/routen.js – Routendisziplin (Tiefe, Winkel, Hitch halten) und tiefe Zone gegen den Dig */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  { ok } = require('./lib.js'),
  sit = { yard: 5, down: 1 },
  md = a => a.sort((x, y) => x - y)[a.length >> 1],
  P = (x, pts, end, read) => ({ x, route: pts.map(([a, b]) => ({ x: a, y: b })), end, read, motion: null, alts: [], delay: 0 }),
  base = D.plays[3],
  mk = o => ({
    ...base,
    id: 't',
    name: 'T',
    steps: [],
    paths: [],
    players: base.players.map(p => ({ ...p, motion: null, alts: [], ...(o[p.id] || {}) }))
  }),
  Z = base.players.findIndex(p => p.id === 'Z'),
  kurz = {
    X: P(3, [[3, 5]], 'sit', 1),
    Y: P(
      8,
      [
        [8, 4],
        [3, 4]
      ],
      'go',
      2
    ),
    C: P(12.5, [[12.5, 4]], 'sit', 3)
  };
/* Bahn von Z über viele Läufe, nur bis zum Wurf */
const runs = (play, defs, n, perfect) => {
  const o = [];
  for (const d of defs)
    for (let s = 0; s < n; s++) {
      const r = E.simulate(play, { ...d, perfect }, sit, null, E.seedOf(s), true);
      o.push({ d, r, F: r.frames.filter(f => f.t >= 0 && f.ph === 'live') });
    }
  return o;
};
/* Tiefe und Winkel je Break: größte Abweichung von der gezeichneten Linie danach */
for (const [name, w, max] of [
  [
    '5er In',
    [
      [21, 5],
      [10, 5]
    ],
    1
  ],
  [
    '12er Dig',
    [
      [21, 12],
      [9, 12]
    ],
    1.2
  ],
  [
    '10er Out',
    [
      [16, 10],
      [24, 10]
    ],
    1.2
  ],
  [
    'Post 10',
    [
      [20, 10],
      [13, 22]
    ],
    1
  ],
  [
    'Corner 10',
    [
      [14, 10],
      [22, 22]
    ],
    1
  ]
]) {
  const e = [];
  for (const q of runs(mk({ ...kurz, Z: P(w[0][0], w, 'go', 4) }), D.defenses.slice(0, 8), 40)) {
    const [a, b] = w,
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      ux = (b[0] - a[0]) / l,
      uy = (b[1] - a[1]) / l;
    let m = null;
    for (const f of q.F) {
      const x = f.p[Z][0] - a[0],
        y = f.p[Z][1] - a[1],
        al = x * ux + y * uy;
      if (f.p[Z][1] > a[1] - 2 && al > 1.5 && al < 6) m = Math.max(m || 0, Math.abs(x * uy - y * ux));
    }
    if (m != null) e.push(m);
  }
  ok(`${name}: bleibt nach dem Break auf der gezeichneten Linie`, e.length > 15 && md(e) < max, `${md(e).toFixed(2)} yd, n ${e.length}`);
}
/* Hitch: 6 hoch, 5 zurück; hält den Punkt mindestens rund 1 s */
{
  let n = 0,
    zu = 0;
  for (const q of runs(
    mk({
      ...kurz,
      Z: P(
        21,
        [
          [21, 6.5],
          [21, 5]
        ],
        'sit',
        4
      )
    }),
    D.defenses,
    25
  )) {
    let top = false,
      an = null,
      weg = null;
    for (const f of q.F) {
      const [x, y] = f.p[Z];
      if (y > 6) top = true;
      const da = Math.hypot(x - 21, y - 5) < 0.8;
      if (top && da && an == null) an = f.t;
      if (an != null && !da && weg == null) weg = f.t;
    }
    if (an == null || q.F.at(-1).t - an < 0.9) continue;
    n++;
    if (weg != null && weg - an < 0.9) zu++;
  }
  ok('Hitch: mindestens 1 s auf dem Punkt', n > 30 && zu / n < 0.08, `${zu} von ${n} früher weg`);
}
/* Tiefe Zone: Dig ohne weitere tiefe Bedrohung wird aufgenommen, mit Abstand */
{
  const C2 = D.defenses.filter(d => /^Zone 2-2|^C2/.test(d.name)),
    dig = P(
      21,
      [
        [21, 12],
        [9, 12]
      ],
      'go',
      4
    ),
    g = [],
    tief = [];
  let ruf = 0;
  for (const q of runs(mk({ ...kurz, Z: dig }), C2, 120, true)) {
    const c = q.F.findIndex(f => f.p[Z][1] > 10.5 && f.p[Z][0] < 20.3);
    if (c < 0) continue;
    const f = q.F[c + 10];
    if (!f) continue;
    g.push(Math.min(...f.p.slice(5).map(p => Math.hypot(p[0] - f.p[Z][0], p[1] - f.p[Z][1]))));
    tief.push(Math.max(...f.p.slice(5).map(p => p[1])));
    if (q.r.log.some(l => /geht auf den Break von Z|übergibt Z/.test(l.m))) ruf++;
  }
  ok('C2 gegen den 12er Dig: eng, aber nicht wie in Manndeckung', md(g) > 2 && md(g) < 4.3, `${md(g).toFixed(1)} yd, n ${g.length}`);
  ok('C2 gegen den 12er Dig: keiner sinkt stur weiter', md(tief) < 17.5, `tiefster ${md(tief).toFixed(1)} yd`);
  ok('C2 gegen den 12er Dig: der Tiefe geht auf den Break', ruf / g.length > 0.5, `${((ruf / g.length) * 100).toFixed(0)} %`);
}
/* Post gegen zwei Tiefe: bis 20 yd bleibt der nächste Tiefe darüber oder auf gleicher Höhe */
{
  const C2 = D.defenses.filter(d => /^Zone 2-2|^C2/.test(d.name)),
    g = [];
  for (const q of runs(
    mk({
      ...kurz,
      Z: P(
        21,
        [
          [21, 8],
          [14, 22]
        ],
        'go',
        4
      )
    }),
    C2,
    60,
    true
  )) {
    const f = q.r.frames.find(f => f.t > 0 && f.ph !== 'run' && f.p[Z][1] > 17);
    if (f) g.push(Math.max(...f.p.slice(5).map(p => p[1])) - f.p[Z][1]);
  }
  ok(
    'C2 gegen die Post: bei 17 yd noch darüber oder gleichauf',
    g.length > 20 && md(g) > -0.5,
    `${md(g).toFixed(1)} yd darüber, n ${g.length}`
  );
}
/* Ist er nicht tief gebunden, darf auch ein Tiefer den Läufer nehmen */
/* Ein Tiefer verlässt seinen Receiver nicht für den Läufer */
{
  const sw = D.plays.find(p => /^Swing/.test(p.name)),
    c3 = D.defenses.find(d => /^Zone 1-3/.test(d.name));
  let b = 0;
  for (let s = 0; s < 80; s++)
    if (
      E.simulate(sw, { ...c3, perfect: true }, sit, null, E.seedOf(s), true).log.some(l =>
        /^CR (nimmt den Ball|spiegelt)|, CR spiegelt/.test(l.m)
      )
    )
      b++;
  const leer = { ...sw, players: sw.players.map(p => (p.id === 'Z' ? { ...p, route: [{ x: 20, y: -5 }], end: 'sit' } : p)) };
  let l = 0;
  const nimmt = (pl, d, s) => {
    const T = d.players.filter(p => p.job === 'zone' && p.zone.y >= 10).map(p => p.id);
    return E.simulate(pl, { ...d, perfect: true }, sit, null, E.seedOf(s), true).log.some(q =>
      T.some(x => q.m.includes(x + ' nimmt den Ball') || q.m.includes(x + ' spiegelt'))
    );
  };
  let v = 0;
  const DZ = D.defenses.filter(d => d.players.some(p => p.job === 'zone' && p.zone.y >= 10)).slice(0, 8);
  for (const d of DZ) for (let s = 0; s < 40; s++) ((v += nimmt(sw, d, s)), (l += nimmt(leer, d, s)));
  ok('ohne Receiver auf seiner Seite nimmt auch ein Tiefer den Läufer', l > v * 1.3 && l > 30, `${l} statt ${v} von ${DZ.length * 40}`);
  ok('Cover 3: der tiefe Außenmann bleibt beim Swing hinten', b < 8, `${b} von 80 an der LOS`);
}
