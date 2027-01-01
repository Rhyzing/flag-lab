/* node tests/ballwechsel.js – Ausbruch und Ballwechsel: Position und Ertrag bleiben immer Zahlen, der neue Ballträger erbt keinen Ausbruch */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js');
const P = (id, x, y, route, read, end, motion) => ({
  id,
  label: id,
  x,
  y,
  route: route.map(([a, b]) => ({ x: a, y: b })),
  read,
  end: end || 'go',
  option: 'none',
  delay: 0,
  motion: motion ? { x: motion[0], y: motion[1] } : null,
  via: [],
  mset: false
});
/* Erst Übergabe oder Fake, dann Rückwärtspass nach außen, freier Ablauf: Der QB bricht aus und wirft manchmal im selben Moment */
const play = (qy, run) => ({
  id: 'bw',
  name: 'Ballwechsel',
  fin: 'flow',
  snapTo: null,
  paths: [],
  steps: [
    { k: 'handoff', to: 'Z', opt: false, t: 0.2 },
    { k: 'pitch', to: 'Y', opt: false, t: 0.5 }
  ],
  players: [
    P('Q', 12.5, qy, [[11, -7]], 0, 'sit'),
    P(
      'C',
      12.5,
      -0.5,
      [
        [15, 6],
        [21, 6]
      ],
      3
    ),
    P('X', 2, -0.5, [[2, 18]], 2),
    P('Y', 23, -0.5, [[19, -6.5]], 0, 'sit'),
    P('Z', 8, -4.5, run, 1)
  ]
});
const RUNS = [
  [
    [14, -4.5],
    [20, -2],
    [23, 6]
  ],
  [
    [13, -5],
    [19, -4],
    [22, 3]
  ]
];
exports.job = ([qy, run, j, s]) => {
  const d = D.defenses[j],
    o = { n: 0, nan: 0, esc: 0, pitch: 0 };
  for (let k = 0; k < 60; k++) {
    const r = E.simulate(
      play(qy, RUNS[run]),
      { ...d, perfect: k % 2 > 0, qperf: k % 2 > 0 },
      { yard: s, down: 2 },
      null,
      E.seedOf(k * 7 + s),
      true
    );
    o.n++;
    if (r.esc) o.esc++;
    if (r.log.some(l => /Rückwärtspass/.test(l.m))) o.pitch++;
    if (!Number.isFinite(r.yards) || r.frames.some(q => q.b.concat(...q.p).some(v => !Number.isFinite(v)))) o.nan++;
  }
  return o;
};
if (L.isMain)
  (async () => {
    const jobs = [];
    for (const qy of [-2.5, -3.5])
      for (const run of [0, 1]) D.defenses.forEach((_, j) => [15, 42].forEach(s => jobs.push([qy, run, j, s])));
    const R = await L.map(__filename, jobs),
      t = k => R.reduce((a, r) => a + r[k], 0);
    L.ok('Ausbruch und Rückwärtspass kommen vor', t('esc') > 50 && t('pitch') > 500, `${t('esc')} und ${t('pitch')} von ${t('n')}`);
    L.ok('Alle Positionen und Yards sind Zahlen', t('nan') === 0, t('nan') + ' Spielzüge kaputt');
  })();
