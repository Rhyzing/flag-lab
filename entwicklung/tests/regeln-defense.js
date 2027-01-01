/* node tests/regeln-defense.js – je Regel der Defense ein Test: Mittragen, Absinken, Bruch auf den Zweiten, Bunch, Calls nach Lage, Rubs, eigene Defenses unverändert */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js'),
  V = id => D.defenses.find(d => d.id === id),
  P = n => D.plays.find(p => p.name.startsWith(n)),
  T = D.defenses.filter(d => d.id.startsWith('v_')),
  S0 = { yard: 5, down: 1 };
const run = (p, d, n, sit, off) => {
  const o = { n: 0, y: 0, big: 0, s: 0, log: 0 };
  for (let s = 0; s < n; s++) {
    const r = E.simulate({ ...p, moves: true }, d, sit || S0, null, E.seedOf(s + (off || 0)), false);
    o.n++;
    o.y += r.yards;
    o.big += r.yards >= 15;
    o.s += r.success;
  }
  return o;
};
exports.job = i => {
  const o = { att: 0, int: 0, rush: 0, drop: 0, risk: 0, pick: 0, legal: 0, pR: 0, pP: 0 };
  for (const d of T)
    for (let s = 0; s < 130; s++) {
      const r = E.simulate({ ...D.plays[i], moves: true }, d, S0, null, E.seedOf(s + i * 977));
      if (r.target && !r.run && r.type !== 'pen') o.att++;
      if (r.type === 'int' && r.why !== 'pitch') {
        o.int++;
        if (r.drop) o.drop++;
        if ((d.players.find(q => q.id === r.by) || {}).job === 'rush') o.rush++;
      }
      if (r.rubs.length === 1) {
        const k = r.rubs[0].k;
        o[k]++;
        if (r.foul === r.rubs[0].o) {
          if (k === 'risk') o.pR++;
          if (k === 'pick') o.pP++;
          if (k === 'legal') o.pL = (o.pL || 0) + 1;
        }
      }
    }
  return o;
};
if (L.isMain)
  (async () => {
    const ok = L.ok,
      O = await L.map(
        __filename,
        D.plays.map((_, i) => i)
      ),
      S = k => O.reduce((a, o) => a + (o[k] || 0), 0),
      pc = (a, b) => ((a / b) * 100).toFixed(1) + ' %';
    /* INT: wer und wie */
    const sea = (S('rush') / S('att')) * 350;
    ok('Blitzer fängt 0,5–2,2 INT je 350 Pässe', sea >= 0.5 && sea <= 2.2, sea.toFixed(1));
    ok('Bruch auf den Zweiten: 12–40 % der INT', S('drop') / S('int') > 0.12 && S('drop') / S('int') < 0.4, pc(S('drop'), S('int')));
    /* Mittragen bei nur einem Tiefen */
    let a = [0, 0];
    for (const n of ['Four Vert', 'Flood', 'Stick Tr'])
      [false, true].forEach((m, k) => (a[k] += run(P(n), { ...V('v_c1'), match: m }, 1600).big));
    ok('C1: Mittragen senkt lange Gewinne deutlich', a[1] < a[0] * 0.85, a.map(x => pc(x, 4800)).join(' → '));
    ok('C1 bleibt gegen vertikale Konzepte schlagbar', a[1] / 4800 > 0.2);
    const logs = (p, d, re, n) => {
      let k = 0;
      for (let s = 0; s < n; s++) if (E.simulate(p, d, S0, null, E.seedOf(s), true).log.some(l => re.test(l.m))) k++;
      return k;
    };
    ok('Mittragen steht im Ablauf', logs(P('Four Vert'), V('v_c1'), /trägt . tief mit/, 60) > 30);
    ok(
      'Absinken unter #2, wenn #1 kurz bleibt',
      T.some(d => D.plays.some(p => logs(p, d, /sinkt: . bleibt kurz/, 20) > 2))
    );
    ok(
      'Bruch auf den Zweiten steht im Ablauf',
      D.plays.some(p => logs(p, V('v_c2o'), /bricht auf den Ball/, 20) > 2)
    );
    /* Bunch: mit Abstand nicht schlechter */
    const B = D.plays.filter(p => {
      const q = p.players.filter(k => /[XYZ]/.test(k.id));
      return q.some(x => q.some(y => x.id < y.id && Math.hypot(x.x - y.x, x.y - y.y) < 3.6));
    });
    const b = [false, true].map(m => B.reduce((t, p) => t + run(p, { ...V('v_c0'), banjo: m }, 3000).y, 0) / B.length / 3000);
    ok('Bunch-Tausch kostet Off-Man nichts', b[1] < b[0] + 0.5, b.map(x => x.toFixed(1)).join(' → ') + ' yd');
    ok(
      'Tausch steht im Ablauf',
      B.some(p => logs(p, V('v_c0'), /tauschen wie abgesprochen/, 30) > 3)
    );
    /* Calls nach Lage */
    const sit = { norm: { yard: 5, down: 1 }, short: { yard: 22, down: 3 }, long: { yard: 12, down: 3 }, goal: { yard: 45, down: 3 } },
      q = {};
    for (const l of E.LAGE) {
      ok('Lage ' + l + ' erkannt', E.lageOf(E.situation(sit[l])) === l);
      q[l] = {};
      for (let s = 0; s < 1500; s++) {
        const d = E.pickCall(T, E.situation(sit[l]), E.seedOf(s));
        q[l][d.id] = (q[l][d.id] || 0) + 1;
      }
      const W = T.reduce((t, d) => t + E.callW(d, l), 0);
      ok(
        'Häufigkeiten ' + l + ' wie eingestellt',
        T.every(d => Math.abs((q[l][d.id] || 0) / 1500 - E.callW(d, l) / W) < 0.04)
      );
    }
    ok('langes Down: mehr C3/C4 als bei kurzem', q.long.v_c3 + q.long.v_c4 > 2 * (q.short.v_c3 + (q.short.v_c4 || 0)));
    let same = true;
    for (let s = 0; s < 200; s++) {
      const r = E.simulate(P('Mesh'), { pool: T }, S0, null, s),
        x = E.simulate(P('Mesh'), V(r.defn), S0, null, s);
      if (x.yards !== r.yards || x.type !== r.type) same = false;
    }
    ok('Mix rechnet genau wie die gezogene Defense', same);
    /* Rubs */
    ok('Platzrecht wird nie gepfiffen', !S('pL'), S('legal') + ' legale');
    ok(
      'Zusteuern wird deutlich öfter gepfiffen als Kreuzen',
      S('pP') / S('pick') > (3 * S('pR')) / S('risk'),
      `${pc(S('pP'), S('pick'))} gegen ${pc(S('pR'), S('risk'))}`
    );
    /* ohne Schalter greift keine der Regeln */
    const own = D.defenses.filter(d => !d.match);
    ok(
      'eigene Defenses ohne Schalter: keine neuen Zonenregeln',
      own.length > 0 && own.every(d => D.plays.every(p => !logs(p, d, /tief mit, die Tiefen|sinkt: |Banjo/, 4)))
    );
    /* gespiegelt gleich */
    const mir = o => ({
      ...o,
      players: o.players.map(k => ({
        ...k,
        x: 25 - k.x,
        ...(k.route ? { route: k.route.map(w => ({ ...w, x: 25 - w.x })) } : {}),
        ...(k.zone ? { zone: { ...k.zone, x: 25 - k.zone.x } } : {})
      }))
    });
    const m = [run(P('Four Vert'), V('v_c1'), 1500).y, run(mir(P('Four Vert')), mir(V('v_c1')), 1500, null, 5000).y].map(x => x / 1500);
    ok('gespiegelt gleich', Math.abs(m[0] - m[1]) < 2, m.map(x => x.toFixed(1)).join(' und '));
  })();
