/* node tests/zonen.js – Zonenspieler: Anker halten, erst lesen, Aufrücken nach Temperament */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js'),
  ok = (...a) => L.ok(...a),
  sit = { yard: 5, down: 1 },
  Z = D.defenses.find(d => /^Zone 3-2/.test(d.name));
const mk = z => ({
  ...D.plays[3],
  id: 'tz',
  name: 'Test',
  steps: [],
  paths: [],
  players: D.plays[3].players.map(p => ({
    ...p,
    motion: null,
    alts: [],
    ...({
      C: {
        x: 12.5,
        route: [
          { x: 12.5, y: 5 },
          { x: 9, y: 5 }
        ],
        read: 2
      },
      X: {
        x: 3,
        route: [
          { x: 3, y: 5 },
          { x: 5, y: 5 }
        ],
        read: 3
      },
      Y: {
        x: 9,
        route: [
          { x: 9, y: 4 },
          { x: 5, y: 4 }
        ],
        read: 1
      },
      Z: { x: 21, route: z, read: 4 }
    }[p.id] || {})
  }))
});
const stop = mk([
    { x: 21, y: 11 },
    { x: 20.8, y: 10 }
  ]),
  dbl = mk([
    { x: 21, y: 9 },
    { x: 20.2, y: 8.4 },
    { x: 21, y: 24 }
  ]),
  D2 = tp => ({ ...Z, players: Z.players.map(q => ({ ...q, temper: tp })) });
exports.job = ([w, tp, n]) => {
  const pl = w === 'stop' ? stop : dbl,
    o = { n: 0, fw: 0, gap: 0, v: 0, hi: 0, z: 0 };
  for (let s = 0; s < n; s++) {
    const r = E.simulate(pl, D2(tp), sit, null, E.seedOf(s), true),
      F = r.frames,
      i = pl.players.findIndex(p => p.id === 'Z'),
      k = 5 + Z.players.findIndex(p => p.id === 'SR');
    let m = -9,
      f = 0,
      vm = 0,
      last = null;
    for (const q of F) {
      if (q.ph !== 'live' || q.t > 3.2) continue;
      m = Math.max(m, q.p[k][1]);
      f = Math.max(f, m - q.p[k][1]);
      if (last && q.t > 1) vm = Math.max(vm, (last.p[k][1] - q.p[k][1]) / (q.t - last.t));
      last = q;
    }
    if (!last || last.t < 2.4 || (tp === 'agg' && /SR lauert/.test(r.log.map(l => l.m).join()))) continue;
    /* wer lauert, zählt beim Hingehen nicht mit */ o.n++;
    o.fw += f;
    o.gap += last.p[k][1] - last.p[i][1];
    o.v += vm;
  }
  return o;
};
if (L.isMain)
  (async () => {
    const T = ['neu', 'dis', 'agg'],
      A = await L.map(
        __filename,
        T.map(t => ['stop', t, 500])
      ),
      q = (o, k) => o[k] / o.n;
    T.forEach((t, i) =>
      console.log(
        '      ',
        t,
        'n',
        A[i].n,
        'vor',
        q(A[i], 'fw').toFixed(2),
        'Abstand',
        q(A[i], 'gap').toFixed(2),
        'Tempo',
        q(A[i], 'v').toFixed(2)
      )
    );
    const [n, d, a] = A;
    ok('genug lange Plays', n.n > 60 && d.n > 60 && a.n > 60);
    ok('neutral rückt auf, aber vorsichtig', q(n, 'fw') > 0.2 && q(n, 'v') < 3);
    ok('diszipliniert langsamer und mit mehr Abstand als neutral', q(d, 'v') < q(n, 'v') && q(d, 'gap') > q(n, 'gap') + 0.2);
    ok('aggressiv geht schneller hin als neutral', q(a, 'v') > q(n, 'v'));
    let lu = 0,
      qu = 0;
    for (let s = 0; s < 300; s++) {
      const r = E.simulate(stop, D2('agg'), sit, null, E.seedOf(s), true),
        m = r.log.map(l => l.m).join('|');
      if (/SR lauert/.test(m)) lu++;
      else if (/SR rückt schnell auf|SR springt/.test(m)) qu++;
    }
    ok('aggressiv: mal lauern, mal hingehen', lu > 20 && qu > 20, `${lu} / ${qu}`);
    /* Flache: keine Schritte nach vorn in der Lesephase, Tiefe: nicht ohne Grund nach vorn */
    let fn = 0,
      fb = 0,
      tn = 0,
      tb = 0;
    for (const p of D.plays.slice(0, 9))
      for (let s = 0; s < 60; s++) {
        const r = E.simulate(p, Z, sit, null, E.seedOf(s), true),
          F = r.frames.filter(f => f.ph === 'live');
        if (!F.length) continue;
        Z.players.forEach((z, j) => {
          const y = f => f.p[5 + j][1];
          if (z.zone.y < 10) {
            fn++;
            const g = F.filter(f => f.t < 0.7);
            if (Math.max(...g.map(f => y(g[0]) - y(f))) > 0.8) fb++;
          } else {
            tn++;
            let m = -9,
              w = 0;
            F.forEach(f => {
              m = Math.max(m, y(f));
              w = Math.max(w, m - y(f));
            });
            if (w > 2) tb++;
          }
        });
      }
    ok('Flache lesen erst: Schritt nach vorn in unter 5 %', fb / fn < 0.05, ((fb / fn) * 100).toFixed(1) + ' %');
    ok('Tiefe kommen vor dem Wurf in unter 3 % mehr als 2 yd vor', tb / tn < 0.03, ((tb / tn) * 100).toFixed(1) + ' %');
    /* Double Move gegen Mann: aggressiv beißt auf den ersten Break. In der Zone ist der Unterschied zu klein zum Messen. */
    const Y = {},
      dm = mk([
        { x: 21, y: 6 },
        { x: 20, y: 5.4 },
        { x: 21, y: 24 }
      ]),
      pl = { ...dm, players: dm.players.map(p => ({ ...p, read: p.id === 'Z' ? 1 : p.id === 'Q' ? p.read : 2 })) };
    for (const t of T) {
      let y = 0,
        c = 0;
      for (const d of D.defenses.slice(0, 2))
        for (let s = 0; s < 500; s++) {
          const r = E.simulate(pl, { ...d, players: d.players.map(q => ({ ...q, temper: t })) }, sit, null, E.seedOf(s), false);
          if (r.target === 'Z') {
            c++;
            y += r.yards;
          }
        }
      Y[t] = y / (c || 1);
    }
    ok(
      'Double Move gegen Mann: aggressiv zahlt am meisten, diszipliniert am wenigsten',
      Y.agg > Y.neu * 1.4 && Y.neu > Y.dis * 0.95,
      `agg ${Y.agg.toFixed(1)} neu ${Y.neu.toFixed(1)} dis ${Y.dis.toFixed(1)} yd je Wurf`
    );
  })();
