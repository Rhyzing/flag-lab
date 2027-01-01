/* node tests/backfield.js – Pitch in der Bewegung, Lesen am Mesh, Fakes zu Ende spielen. Optional: Pfad zu einer anderen Engine */
const E = require(process.argv[2] || '../src/engine.js'),
  D = require('../src/plays.js'),
  ok = require('./lib.js').ok,
  cp = o => JSON.parse(JSON.stringify(o)),
  sit = { yard: 20, down: 1 },
  none = { off: {}, def: {} },
  play = re => D.plays.find(p => re.test(p.name)),
  rec = { rec: 1 },
  fair = d => ({ ...cp(d), perfect: true, qperf: true, err: 0 }),
  mean = l => l.reduce((a, b) => a + b, 0) / (l.length || 1),
  idx = (o, id) => o.players.findIndex(p => p.id === id);
const each = (o, n, fn) => {
  for (const d of D.defenses) for (let s = 0; s < n; s++) fn(E.simulate(o, fair(d), sit, none, s * 7919, rec), d);
};
const speed = (r, k, i) => {
  const a = r.frames[k - 2],
    b = r.frames[k];
  return a && b ? Math.hypot(b.p[i][0] - a.p[i][0], b.p[i][1] - a.p[i][1]) / (b.t - a.t) : 0;
};
/* ---- Pitch-Mann einer Option läuft mit ---- */
{
  const o = cp(play(/^Speed Option/)),
    z = o.players.find(p => p.id === 'Z'),
    y = o.players.find(p => p.id === 'Y');
  Object.assign(z, {
    x: 16,
    y: -4.2,
    route: [
      { x: 19.5, y: -4.2 },
      { x: 21.5, y: -3 },
      { x: 22.5, y: 3 }
    ]
  });
  y.route = [
    { x: 12.5, y: -3 },
    { x: 15.5, y: -1.8 },
    { x: 17, y: 2 }
  ];
  for (const [name, q] of [
    ['', o],
    [' (gespiegelt)', require('./lib.js').mirror(o)]
  ]) {
    const i = idx(q, 'Z'),
      v = [],
      dist = [];
    let n = 0,
      pitch = 0;
    each(q, 12, r => {
      n++;
      const k = r.frames.findIndex(f => f.ph === 'pitch');
      if (k < 3) return;
      pitch++;
      v.push(speed(r, k, i));
      const h = idx(q, r.frames[k - 1].h);
      dist.push(Math.hypot(r.frames[k].p[i][0] - r.frames[k].p[h][0], r.frames[k].p[i][1] - r.frames[k].p[h][1]));
    });
    ok(
      'Option: der Pitch kommt vor, das Behalten auch' + name,
      pitch / n > 0.15 && pitch / n < 0.75,
      ((pitch / n) * 100).toFixed(0) + ' %'
    );
    ok('Option: der Pitch-Mann ist beim Pitch in Bewegung' + name, mean(v) > 3.5, mean(v).toFixed(1) + ' yd/s');
    ok('Option: er hält Abstand, aber bleibt erreichbar' + name, mean(dist) > 2.5 && mean(dist) < 7, mean(dist).toFixed(1) + ' yd');
  }
}
/* ---- RPO: gibt den Ball eher, wenn außen wenige stehen ---- */
{
  const o = cp(play(/^Jet-RPO/)),
    give = {};
  o.moves = false;
  const pts = { frei: [], gib: [], halt: [] };
  for (const d of D.defenses) {
    let g = 0;
    for (let s = 0; s < 24; s++) {
      const r = E.simulate(o, fair(d), sit, none, s * 7919);
      g += (r.done || []).includes('Handoff');
      pts.frei.push(E.points(r));
    }
    give[d.name] = g / 24;
  }
  const v = Object.values(give),
    lo = Math.min(...v),
    hi = Math.max(...v);
  ok(
    'RPO: die Entscheidung hängt an der Defense',
    lo < 0.35 && hi > 0.65,
    `${(lo * 100).toFixed(0)} bis ${(hi * 100).toFixed(0)} % Handoff`
  );
}
/* ---- Nach dem Handoff weiterspielen ---- */
{
  const o = cp(play(/^Jet Sweep/)),
    i = idx(o, 'Q'),
    v = [];
  o.players[i].route = [];
  each(o, 6, r => {
    const k = r.frames.findIndex(f => f.h && f.h !== 'Q');
    const j = k < 0 ? -1 : r.frames.findIndex(f => f.t >= r.frames[k].t + 0.6);
    if (j > 2) v.push(speed(r, j, i));
  });
  ok('Der QB spielt nach dem Handoff weiter', mean(v) > 2.5, mean(v).toFixed(1) + ' yd/s');
}
/* ---- Freier Ablauf: jede Station entscheidet neu ---- */
{
  const P = (id, x, y, route, read) => ({
    id,
    label: id,
    x,
    y,
    route: route.map(([a, b]) => ({ x: a, y: b })),
    read,
    end: 'go',
    option: 'none',
    delay: 0,
    motion: null,
    via: [],
    mset: false
  });
  const o = {
      id: 'fluss',
      name: 'Fluss',
      fin: 'flow',
      snapTo: null,
      paths: [],
      steps: [
        { k: 'handoff', to: 'Y', opt: false, t: 0 },
        { k: 'pitch', to: 'X', opt: false, t: 0.3 }
      ],
      players: [
        P(
          'Q',
          12.5,
          -4,
          [
            [9, -5.5],
            [5, -5]
          ],
          5
        ),
        P(
          'C',
          12.5,
          -0.5,
          [
            [12.5, 6],
            [17, 12]
          ],
          1
        ),
        P(
          'X',
          17,
          -4.5,
          [
            [13, -6],
            [7, -5.5],
            [3, -2],
            [3, 8]
          ],
          4
        ),
        P(
          'Y',
          7,
          -4,
          [
            [12, -3.6],
            [19, -3],
            [22.5, 0],
            [22.5, 8]
          ],
          3
        ),
        P(
          'Z',
          23,
          -0.5,
          [
            [23, 7],
            [17, 16]
          ],
          2
        )
      ]
    },
    ends = {};
  let n = 0,
    many = 0,
    max = 0,
    back = 0,
    late = 0,
    bad = 0,
    run = 0;
  for (const yard of [20, 47])
    for (const d of D.defenses)
      for (let i = 0; i < 20; i++) {
        const r = E.simulate(cp(o), i % 2 ? fair(d) : cp(d), { yard, down: 1 }, none, i * 7919 + yard, rec),
          seq = [];
        n++;
        let over = false;
        for (let k = 0; k < r.frames.length; k++) {
          const f = r.frames[k];
          if (f.b.concat(...f.p).some(v => !Number.isFinite(v))) bad++;
          if (f.ph === 'air') break;
          if (f.h && f.h !== seq[seq.length - 1]) seq.push(f.h);
          const h = f.h && o.players.findIndex(p => p.id === f.h);
          if (f.h && f.p[h][1] > 0) over = true;
          if (f.ph === 'pitch' && over) late++;
        }
        const w = seq.length - 1;
        max = Math.max(max, w);
        many += w >= 2;
        back += new Set(seq).size < seq.length;
        const air = r.frames.some(f => f.ph === 'air'),
          k = seq[seq.length - 1] + (air ? ' wirft' : r.run ? ' läuft' : ' –');
        ends[k] = (ends[k] || 0) + 1;
        if (yard === 47 && r.run && !air) run++;
      }
  ok('Freier Ablauf: mehrere Ballwechsel kommen vor', many / n > 0.1, ((many / n) * 100).toFixed(0) + ' %');
  ok('Freier Ablauf: der Ball geht auch zurück', back > 0, back + ' von ' + n);
  ok('Freier Ablauf: höchstens vier Ballwechsel', max <= 4, max);
  ok('Freier Ablauf: nach der LOS kein Rückwärtspass mehr', late === 0, late);
  ok('Freier Ablauf: in der No-Run-Zone kein Lauf', run === 0, run);
  ok('Freier Ablauf: alle Positionen sind Zahlen', bad === 0, bad);
  ok(
    'Freier Ablauf: Q, Y und X werfen, und es wird gelaufen',
    ['Q', 'Y', 'X'].every(q => ends[q + ' wirft'] > 3) && Object.keys(ends).some(k => / läuft/.test(k)),
    JSON.stringify(ends)
  );
}
