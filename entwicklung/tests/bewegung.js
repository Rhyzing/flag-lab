/* node tests/bewegung.js – Sprintzeiten, Bremsen, Trägheitsfenster und Temperament der Verteidiger */
const KO = require('../src/konstanten.js'),
  E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js');
const base = D.plays[0],
  mk = (rx, end) => ({
    ...base,
    id: 't',
    name: 't',
    steps: [],
    fin: 'pass',
    paths: [],
    snapTo: null,
    moves: false,
    players: base.players.map(q => ({
      ...q,
      alts: [],
      motion: null,
      via: [],
      delay: 0,
      option: 'none',
      ...(q.id === 'Q'
        ? { x: 12.5, y: -5, route: [], read: 0 }
        : {
            C: { x: 12.5, y: 0, route: [{ x: 12.5, y: 4 }], read: 3, end: 'sit' },
            X: { x: 3, y: 0, route: rx, read: 1, end },
            Y: {
              x: 7,
              y: 0,
              route: [
                { x: 9, y: 3 },
                { x: 15, y: 4 }
              ],
              read: 4,
              end: 'go'
            },
            Z: { x: 22, y: 0, route: [{ x: 22, y: 5 }], read: 2, end: 'sit' }
          }[q.id])
    }))
  });
const PL = {
    doppel: [
      mk(
        [
          { x: 3, y: 6 },
          { x: 4.2, y: 6.8 },
          { x: 4, y: 24 }
        ],
        'go'
      )
    ],
    break: [
      mk(
        [
          { x: 3, y: 8 },
          { x: 3.5, y: 7 }
        ],
        'sit'
      ),
      mk(
        [
          { x: 3, y: 11 },
          { x: 3.6, y: 9.8 }
        ],
        'sit'
      ),
      mk(
        [
          { x: 5, y: 10 },
          { x: 0.9, y: 10 }
        ],
        'sit'
      )
    ]
  },
  DD = D.defenses.slice(0, 8);
exports.job = ([pl, tp, dec, k]) => {
  KO.reset();
  if (dec) {
    KO.K.dBase = dec;
    KO.K.dAgil = 0;
  }
  const a = { n: 0, y: 0, y2: 0, s: 0 };
  for (const p of PL[pl])
    for (const d of DD)
      for (let s = k; s < (pl === 'doppel' ? 700 : 500); s += 4) {
        const r = E.simulate(
          { ...p, moves: pl === 'doppel' },
          { ...d, players: d.players.map(q => ({ ...q, temper: tp })) },
          { yard: 15, down: 1 },
          null,
          E.seedOf(s)
        );
        a.n++;
        a.y += r.yards;
        a.y2 += r.yards ** 2;
        a.s += r.success;
      }
  return a;
};
if (L.isMain)
  (async () => {
    const ok = L.ok,
      b = E.body(E.DEFAULT_RATING),
      near = (v, x, t) => Math.abs(v - x) <= t + 1e-9,
      f = v => v.toFixed(2);
    ok('5 yd 1,05 ± 0,05 s', near(E.sprint(b, 5), 1.05, 0.05), f(E.sprint(b, 5)));
    ok('20 yd 2,85 ± 0,05 s', near(E.sprint(b, 20), 2.85, 0.05), f(E.sprint(b, 20)));
    ok('10-0-10 3,84 ± 0,08 s', near(E.shuttle(b), 3.84, 0.08), f(E.shuttle(b)));
    let w = 0;
    for (const [t20, t10] of [
      [2.6, 3.5],
      [2.7, 3.7],
      [2.9, 3.8],
      [3.1, 4.1]
    ]) {
      const q = E.body({ ...E.DEFAULT_RATING, t20, t10 });
      w = Math.max(w, Math.abs(E.sprint(q, 20) - t20), Math.abs(E.shuttle(q) - t10));
    }
    ok('gemessene Zeiten werden getroffen', w < 0.02, 'größte Abweichung ' + w.toFixed(3) + ' s');
    ok('ohne Zeiten zählt der Regler', E.body({ ...E.DEFAULT_RATING, t20: 0, t10: 0 }).vmax === b.vmax);
    /* gemessene Zeiten dürfen das Gegnerniveau und die übrigen Werte nicht stören */
    const r = E.simulate(
      D.plays[0],
      { ...D.defenses[0], level: 10 },
      { yard: 5, down: 1 },
      { off: { X: { t20: 2.7, t10: 3.6 } }, def: { B: { t20: 2.7 } } },
      5,
      true
    );
    ok(
      'Ablauf mit Zeiten gültig',
      Number.isFinite(r.yards) && r.frames.every(q => q.p.every(z => Number.isFinite(z[0]) && Number.isFinite(z[1])))
    );
    const J = [];
    for (const pl of ['doppel', 'break'])
      for (const tp of ['agg', 'neu', 'dis'])
        for (const dec of pl === 'doppel' && tp === 'agg' ? [0, 13.5] : [0]) for (let k = 0; k < 4; k++) J.push([pl, tp, dec, k]);
    const R = await L.map(__filename, J),
      S = {};
    J.forEach((j, i) => {
      const c = (S[j.slice(0, 3)] = S[j.slice(0, 3)] || { n: 0, y: 0, y2: 0, s: 0 });
      for (const k in c) c[k] += R[i][k];
    });
    for (const k in S) {
      const c = S[k];
      console.log('     ', k.padEnd(18), ((c.s / c.n) * 100).toFixed(1) + ' %', (c.y / c.n).toFixed(2) + ' yd', c.n);
    }
    const zy = (a, c) => (a.y / a.n - c.y / c.n) / Math.sqrt((a.y2 / a.n - (a.y / a.n) ** 2) / a.n + (c.y2 / c.n - (c.y / c.n) ** 2) / c.n),
      zs = (a, c) => L.z2(a.s, a.n, c.s, c.n);
    ok(
      'aggressiv: Double Move bringt mehr als gegen diszipliniert',
      zy(S['doppel,agg,0'], S['doppel,dis,0']) > 2,
      zy(S['doppel,agg,0'], S['doppel,dis,0']).toFixed(1)
    );
    ok(
      'diszipliniert: Wurf auf den Break bringt mehr als gegen aggressiv',
      zs(S['break,dis,0'], S['break,agg,0']) > 2,
      zs(S['break,dis,0'], S['break,agg,0']).toFixed(1)
    );
    ok(
      'Trägheit öffnet das Fenster: Double Move bringt mehr als mit altem Bremsen',
      zy(S['doppel,agg,0'], S['doppel,agg,13.5']) > 2,
      zy(S['doppel,agg,0'], S['doppel,agg,13.5']).toFixed(1)
    );
  })();
