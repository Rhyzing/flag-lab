/* node tests/fehler.js – die in Punkt 2 behobenen Fehler der Engine. Mit ENG=<datei> gegen eine alte Engine laufen lassen. */
const E = require(process.env.ENG ? require('path').resolve(process.env.ENG) : '../src/engine.js'),
  D = require('../src/plays.js'),
  { ok } = require('./lib.js'),
  sit = { yard: 5, down: 1 },
  N = 60,
  c = o => JSON.parse(JSON.stringify(o));
const each = (P, DF, f, o = {}, st = sit, n = N) => {
  for (const p of P)
    for (const d of DF)
      for (let s = 0; s < n; s++) f(E.simulate({ ...p, moves: true }, { ...d, ...o }, st, null, s * 7919 + 1, true), p, d);
};
/* fehlerfrei: kein Verteidiger verfehlt die Flag, auch nicht am QB */
let miss = 0,
  n = 0;
each(
  D.plays,
  D.defenses,
  r => {
    n++;
    if (r.log.some(l => /greift daneben$| weicht .* aus$/.test(l.m))) miss++;
  },
  { perfect: true },
  sit,
  40
);
ok('fehlerfrei: Flag-Pull 100 %', !miss, `${miss} verfehlte in ${n}`);
/* Try */
const tr = (y, t) => {
  const a = new Set();
  each(D.plays.slice(0, 6), D.defenses, r => a.add(+E.points(r).toFixed(2)), {}, { yard: y, down: 4, try: t }, 30);
  return [...a].sort((x, y) => x - y);
};
const t1 = tr(45, 1),
  t2 = tr(40, 2);
ok('Try zählt 1 Punkt', Math.max(...t1) === 1 && t1.every(v => [-1, 0, 0.3, 1].includes(v)), t1.join(' '));
ok('Try zählt 2 Punkte', Math.max(...t2) === 2 && t2.every(v => [-1, 0, 0.6, 2].includes(v)), t2.join(' '));
let td6 = 0;
each(
  D.plays.slice(0, 6),
  D.defenses,
  r => {
    if (r.td && E.points(r) === 6) td6++;
  },
  {},
  { yard: 40, down: 4 },
  20
);
ok('normaler TD bleibt 6', td6 > 0);
/* feste Man-Ziele bei Motion */
const d0 = c(D.defenses[0]),
  T = ['X', 'Y', 'C', 'Z'];
d0.players.filter(q => q.job === 'man').forEach((q, i) => (q.target = T[i]));
const lab = Object.fromEntries(d0.players.map(q => [q.label || q.id, q.target]));
let sw = 0,
  m = 0,
  sa = 0;
each(
  D.plays.filter(p => p.players.some(q => q.motion)),
  [d0],
  r => {
    m++;
    if (r.log.some(l => l.t < 0 && /übergeben/.test(l.m))) sw++;
  },
  { man: 'pass' },
  sit,
  150
);
ok('feste Man-Ziele bleiben bei Motion', !sw, `${sw} von ${m} getauscht`);
each(
  D.plays.filter(p => p.players.some(q => q.motion)),
  [D.defenses[0]],
  r => {
    if (r.log.some(l => l.t < 0 && /übergeben/.test(l.m))) sa++;
  },
  { man: 'pass' },
  sit,
  150
);
ok('automatische Ziele werden weiter übergeben', sa > 0, sa);
/* keine INT im Aus: Ball und Fänger im Feld */
let bad = 0,
  ints = 0;
each(
  D.plays,
  D.defenses,
  r => {
    if (r.type !== 'int') return;
    ints++;
    const f = r.frames[r.frames.length - 1],
      S = r.S,
      i = r.meta.findIndex(q => q.side === 'd' && q.id === r.by),
      b = f.p[i];
    if (f.b[0] < 0 || f.b[0] > E.W || f.b[1] > S.back || b[0] < 0.15 || b[0] > E.W - 0.15) bad++;
  },
  {},
  { yard: 40, down: 2 },
  80
);
ok('keine INT im Aus', !bad && ints > 50, `${bad} von ${ints}`);
/* Wegwerfer zählen als Passversuch */
const a = E.emptyAgg();
let aw = 0,
  tg = 0;
each(
  D.plays,
  D.defenses,
  r => {
    E.addAgg(a, r);
    if (r.thrownAway) aw++;
    if (r.target) tg++;
  },
  {},
  sit,
  40
);
ok('Wegwerfer sind Passversuche', aw > 0 && a.att === aw + tg, `${tg} Würfe + ${aw} Wegwerfer = ${a.att}`);
/* bester Versuch läuft mit denselben Einstellungen genauso */
const b = E.emptyAgg(),
  q = [{ ...D.plays[2], moves: false }, { ...D.defenses[3], level: 10, los: 'cover' }, { yard: 40, down: 4, try: 2 }, null];
for (let s = 0; s < 50; s++) E.addAgg(b, E.simulate(...q, s * 7919 + 1));
ok('bester Versuch wiederholbar', E.points(E.simulate(...q, b.best.seed, true)) === b.best.p);
