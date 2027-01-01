/* node tests/tarnung.js – Erwartung vor dem Snap, Tarnung, Randblick und Scramble-Regeln */
const KO = require('../src/konstanten.js'),
  E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js'),
  V = D.defenses.filter(d => d.id.startsWith('v_') && d.id !== 'v_c0'),
  sit = { yard: 5, down: 1 },
  DT = E.DT;
exports.job = ([over, i, n]) => {
  KO.reset();
  Object.assign(KO.K, over);
  const a = { int: 0, att: 0, succ: 0, n: 0 };
  for (const d of V)
    for (let s = 0; s < n; s++) {
      const r = E.simulate({ ...D.plays[i], moves: true }, d, sit, null, E.seedOf(s));
      a.n++;
      a.succ += r.success;
      if (r.target) {
        a.att++;
        a.int += r.type === 'int';
      }
    }
  return a;
};
if (L.isMain)
  (async () => {
    const ok = L.ok,
      pct = (a, b) => ((a / b) * 100).toFixed(2) + ' %';
    /* vor dem Snap: gleiche Aufstellung, gleiche Erwartung */
    const still = D.plays.filter(p => !p.steps.length && !p.players.some(q => q.motion)).slice(0, 6),
      sees = (id, shell) => {
        KO.reset();
        KO.K.shell = shell;
        let m = 0,
          n = 0;
        for (const p of still)
          for (let s = 0; s < 260; s++) {
            const q = { ...p, players: p.players.map((k, i) => (i === 1 ? { ...k, hot: 'man', read: k.read || 4 } : k)) },
              r = E.simulate(
                q,
                D.defenses.find(d => d.id === id),
                sit,
                null,
                E.seedOf(s),
                true
              ),
              l = r.log.find(l => /erwartet (Mann|Zone)/.test(l.m));
            n++;
            if (/Mann/.test(l.m)) m++;
          }
        return [m, n];
      };
    const a = sees('v_c0', 1),
      b = sees('v_c3', 1),
      c = sees('v_c0', 0),
      e = sees('v_c3', 0);
    ok(
      'getarnt: C0 und C3 vor dem Snap nicht zu unterscheiden',
      Math.abs(L.z2(...a, ...b)) < 3,
      `erwartet Mann ${pct(...a)} / ${pct(...b)}`
    );
    ok('offen: C0 und C3 sind zu unterscheiden', L.z2(...c, ...e) > 5, `erwartet Mann ${pct(...c)} / ${pct(...e)}`);
    KO.reset();
    const X = [
        [{ shell: 1 }, 130],
        [{ shell: 1, rotMin: 99 }, 130],
        [{ shell: 0 }, 60],
        [{ shell: 0, rotMin: 99 }, 60],
        [{ shell: 0 }, 1]
      ].slice(0, 4),
      J = X.flatMap(([o, n]) => D.plays.map((_, i) => [o, i, n])),
      O = await L.map(__filename, J),
      S = X.map((_, k) =>
        O.slice(k * D.plays.length, (k + 1) * D.plays.length).reduce(
          (s, q) => {
            for (const f in s) s[f] += q[f];
            return s;
          },
          { int: 0, att: 0, succ: 0, n: 0 }
        )
      );
    ok(
      'Tarnung bringt mehr INT',
      L.z2(S[0].int, S[0].att, S[1].int, S[1].att) > 2,
      `${pct(S[0].int, S[0].att)} statt ${pct(S[1].int, S[1].att)}`
    );
    ok(
      'ohne Tarnung kein Unterschied',
      Math.abs(L.z2(S[2].int, S[2].att, S[3].int, S[3].att)) < 2.5,
      `${pct(S[2].int, S[2].att)} / ${pct(S[3].int, S[3].att)}`
    );
    /* Scramble */
    let n = 0,
      two = 0,
      drift = 0,
      hold = 0,
      early = 0,
      toward = 0,
      tn = 0,
      out = 0,
      back = 0,
      deepAll = 0;
    const run = (p, d, s) => E.simulate(p, d, { yard: 5, down: 1 }, null, E.seedOf(s), true);
    const check = (p, d, s) => {
      const r = run(p, d, s);
      if (!r.scr) return;
      const g = r.log.find(l => /^Scramble/.test(l.m));
      n++;
      if (g.t < KO.K.scrMin - 0.05) early++;
      const B = r.lv.filter(q => q.sm === 'back');
      if (B.length > 1) two++;
      back += B.length;
      const F = r.frames.filter(f => f.ph === 'live' && f.t >= g.t + 0.8),
        G = r.frames.find(f => f.t >= g.t + 0.25 && f.ph === 'live');
      if (!F.length || !G) return;
      const Z = F[F.length - 1],
        id = q => r.meta.findIndex(m => m.id === q),
        qb = Z.p[id(Z.h)];
      if (!qb) return;
      for (const q of r.lv) {
        const x = Z.p[id(q.id)],
          x0 = G.p[id(q.id)];
        if (x[0] < 0 || x[0] > 25) out++;
        if (q.sm === 'level') {
          hold++;
          if (Math.abs(x[1] - q.y) > 2.6) drift++;
          if (Math.abs(x0[0] - qb[0]) > 5) {
            tn++;
            toward += Math.abs(x[0] - qb[0]) < Math.abs(x0[0] - qb[0]);
          }
        }
      }
    };
    for (const p of D.plays) for (const d of D.defenses.slice(8)) for (let s = 0; s < 40; s++) check(p, d, s);
    /* vier Tiefe: höchstens einer kommt zurück */
    const v4 = {
      ...D.plays[3],
      players: D.plays[3].players.map(q =>
        q.id === 'Q' ? q : { ...q, delay: 0, alts: [], motion: null, option: 'none', end: 'go', route: [{ x: q.x, y: 30 }] }
      )
    };
    KO.K.scrDeep = 12;
    for (const d of D.defenses.slice(8))
      for (let s = 0; s < 60; s++) {
        const r = run(v4, d, s);
        if (!r.scr) continue;
        const k = r.lv.filter(q => q.sm === 'back').length;
        if (k > 1) two++;
        if (k === 1) deepAll++;
      }
    KO.reset();
    ok('Scramble kommt vor, nie zu früh', n > 200 && !early, n + ' Scrambles');
    ok('höchstens ein Tiefer kommt zurück', !two && deepAll > 5, deepAll + ' mal genau einer');
    ok('alle anderen halten ihre Tiefe', hold > 80 && drift / hold < 0.05, `${drift} von ${hold} mehr als 2,6 yd daneben`);
    ok('kommen in Richtung QB', toward / tn > 0.7, pct(toward, tn));
    ok('niemand läuft ins Aus', !out);
    const w = (scr, k) => {
      let y = 0,
        m = 0;
      for (const d of D.defenses.slice(8))
        for (let s = 0; s < 60; s++) {
          const p = { ...D.plays[1], players: D.plays[1].players.map(q => (q.id === 'X' ? { ...q, scr } : q)) },
            r = run(p, d, s),
            q = r.scr && r.lv.find(z => z.id === 'X');
          if (scr === 'route' ? r.scr && !q : q && q.sm === k) y++;
          if (r.scr) m++;
        }
      return [y, m];
    };
    for (const [s, k] of [
      ['back', 'back'],
      ['deep', 'deep'],
      ['route', '']
    ]) {
      const [y, m] = w(s, k);
      ok('Vorgabe je Spieler: ' + s, y > 10 && y >= m * 0.9, `${y} von ${m}`);
    }
  })();
