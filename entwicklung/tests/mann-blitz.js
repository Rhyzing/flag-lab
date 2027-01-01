/* node tests/mann-blitz.js – Manndecker: Leseschritte, Pedal, Hüfte, Temperament. Blitzer: Anlaufseite, Abbremsen, Ausbruch zur offenen Seite */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  KO = require('../src/konstanten.js'),
  { ok } = require('./lib.js');
const S = { yard: 5, down: 1 },
  V = D.defenses.filter(d => d.id.startsWith('v_')),
  av = a => a.reduce((x, y) => x + y, 0) / a.length,
  f = v => v.toFixed(2),
  TP = ['agg', 'neu', 'dis'],
  by = g => Object.fromEntries(TP.map(t => [t, g(t)]));
const base = D.plays[3],
  own0 = {
    C: { route: [{ x: 12.5, y: 5 }] },
    X: {
      x: 3,
      route: [
        { x: 3, y: 5 },
        { x: 6, y: 5 }
      ]
    },
    Y: {
      x: 8,
      route: [
        { x: 8, y: 4 },
        { x: 4, y: 4 }
      ]
    }
  };
const mk = (route, end) => ({
  ...base,
  id: 't',
  steps: [],
  paths: [],
  players: base.players.map(q => ({
    ...q,
    motion: null,
    alts: [],
    option: 'none',
    read: { C: 1, X: 2, Y: 3, Z: 4 }[q.id] || 0,
    ...(q.id === 'Z' ? { x: 20, route, end } : own0[q.id] || {})
  }))
});
const tp = (d, t) => ({ ...d, players: d.players.map(q => ({ ...q, temper: t })) }),
  c0 = V.find(d => d.id === 'v_c0');

/* Abstand zum Receiver Z 1 s nach dem Snap und 0,5 s nach dem Break, dazu das höchste Tempo rückwärts in der Lesephase */
function look(p, t, bk) {
  const o = { c: [], s: [], v: 0 };
  for (let n = 0; n < 200; n++) {
    const r = E.simulate(p, tp(c0, t), S, null, E.seedOf(n), true),
      z = r.meta.findIndex(m => m.side === 'o' && m.id === 'Z'),
      F = r.frames.filter(q => q.ph === 'live');
    if (F.length < 25) continue;
    let j = 0,
      k = 99;
    for (let i = 5; i < 10; i++) {
      const a = Math.abs(F[0].p[i][0] - F[0].p[z][0]);
      if (c0.players[i - 5].job === 'man' && a < k) {
        k = a;
        j = i;
      }
    }
    const q = F.find(x => x.t >= 1),
      dt = F[1].t - F[0].t,
      b = F.findIndex(x => Math.hypot(x.p[z][0] - bk.x, x.p[z][1] - bk.y) < 0.8),
      e = b >= 0 && F[b + Math.round(0.5 / dt)];
    if (q) o.c.push(q.p[j][1] - q.p[z][1]);
    if (e) o.s.push(Math.hypot(e.p[j][0] - e.p[z][0], e.p[j][1] - e.p[z][1]));
    for (let i = 4; i < F.length && F[i].t < 0.6; i++) o.v = Math.max(o.v, (F[i].p[j][1] - F[i - 4].p[j][1]) / (F[i].t - F[i - 4].t));
  }
  return o;
}
const hitch = mk([{ x: 20, y: 6 }], 'sit'),
  H = by(t => look(hitch, t, { x: 20, y: 6 })),
  cap = E.vmaxOf(E.DEFAULT_RATING) * KO.K.pedal;
ok('Off-Man hält nach 1 s noch Abstand', av(H.neu.c) > 3.3 && av(H.neu.c) < 4.6, f(av(H.neu.c)) + ' yd');
ok('rückwärts höchstens Pedaltempo, bevor die Hüfte auf ist', H.neu.v < cap * 1.06, `${f(H.neu.v)} von ${f(cap)} yd/s`);
ok(
  'Hitch: diszipliniert lässt mehr Platz als neutral, aggressiv weniger',
  av(H.dis.s) > av(H.neu.s) + 0.15 && av(H.neu.s) > av(H.agg.s) + 0.3,
  TP.map(t => t + ' ' + f(av(H[t].s))).join(', ')
);
const G = look(mk([{ x: 20, y: 28 }], 'go'), 'neu', { x: 20, y: 14 });
ok('tiefer Weg: Fenster ja, frei nein', av(G.s) > 0.7 && av(G.s) < 2.5, f(av(G.s)) + ' yd');

/* Blitzer */
function rush(t, team) {
  const o = { n: 0, right: 0, near: [], esc: 0, open: 0, far: [], close: [] };
  for (const p of D.plays.filter(p => !(p.steps || []).length))
    for (const d of V)
      for (let s = 0; s < 12; s++) {
        const r = E.simulate(p, tp(d, t), S, team, E.seedOf(s), true),
          q = r.meta.findIndex(m => m.side === 'o' && m.id === 'Q'),
          b = 5 + d.players.findIndex(z => z.job === 'rush'),
          F = r.frames.filter(x => x.ph === 'live'),
          g = x => Math.hypot(x.p[b][0] - x.p[q][0], x.p[b][1] - x.p[q][1]);
        if (!F.length) continue;
        const x0 = F[0].p[b][0] - F[0].p[q][0],
          h = F.find(x => g(x) < 3);
        o.n++;
        if (x0 > 0) o.right++;
        if (h) o.near.push(h.t);
        for (let i = 2; i < F.length; i++) {
          const w = g(F[i]),
            v = Math.hypot(F[i].p[b][0] - F[i - 2].p[b][0], F[i].p[b][1] - F[i - 2].p[b][1]) / (F[i].t - F[i - 2].t);
          if (w > 4 && w < 6) o.far.push(v);
          else if (w < 2 && w > 1) o.close.push(v);
        }
        const l = r.log.find(z => /aussteigen und bricht/.test(z.m));
        if (l) {
          o.esc++;
          if (/rechts/.test(l.m) !== x0 > 0) o.open++;
        }
      }
  return o;
}
const A = by(t => rush(t, null)),
  L = rush('neu', { off: { Q: { left: true } }, def: {} }),
  pct = o => o.right / o.n;
ok(
  'Blitzer wechselt die Seite, meist Wurfarm',
  pct(A.neu) > 0.5 && pct(A.neu) < 0.85 && pct(L) < 0.5 && pct(L) > 0.15,
  `rechts ${f(pct(A.neu))}, gegen Linkshänder ${f(pct(L))}`
);
ok(
  'bremst vor dem QB ab',
  av(A.neu.close) < av(A.neu.far) * 0.9 && av(A.dis.close) < av(A.neu.close) && av(A.neu.close) < av(A.agg.close),
  TP.map(t => `${t} ${f(av(A[t].far))} → ${f(av(A[t].close))}`).join(', ')
);
ok(
  'Druck nach 2 bis 2,6 s, aggressiv früher',
  av(A.neu.near) > 2 && av(A.neu.near) < 2.6 && av(A.agg.near) < av(A.dis.near),
  TP.map(t => f(av(A[t].near))).join(' / ')
);
ok(
  'QB entkommt dem aggressiven öfter als dem disziplinierten',
  A.agg.esc > A.dis.esc * 1.2 && A.dis.esc > 0,
  TP.map(t => A[t].esc).join(' / ')
);
ok('Ausbruch meist zur offenen Seite', A.neu.open / A.neu.esc > 0.6, f(A.neu.open / A.neu.esc));
const own = JSON.parse(JSON.stringify(D.defenses[0])),
  q0 = own.players.find(q => q.job === 'rush'),
  b0 = 5 + own.players.indexOf(q0);
q0.x = 10;
const X0 = [];
for (let s = 0; s < 200; s++) X0.push(E.simulate(hitch, own, S, null, E.seedOf(s), true).frames[0].p[b0][0]);
ok('gezeichnete Position bleibt (bis auf die übliche Streuung)', Math.abs(av(X0) - 10) < 0.2, f(av(X0)));
