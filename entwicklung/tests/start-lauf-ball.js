/* node tests/start-lauf-ball.js – Spätstarter, Lauflücke, Ball in der Luft. Optional: Pfad zu einer anderen Engine */
const E = require(process.argv[2] || '../src/engine.js'),
  D = require('../src/plays.js'),
  ok = require('./lib.js').ok,
  cp = o => JSON.parse(JSON.stringify(o)),
  sit = { yard: 20, down: 1 },
  none = { off: {}, def: {} },
  call = re => D.defenses.find(d => re.test(d.name)),
  play = re => D.plays.find(p => re.test(p.name)),
  rec = { rec: 1 };
const fair = d => ({ ...cp(d), perfect: true, qperf: true, err: 0 });
const go = (delay, flip) => {
  const o = cp(play(/^Four Vert/)),
    x = o.players.find(p => p.id === 'X');
  o.moves = false;
  Object.assign(x, { delay, read: 1, route: [{ x: x.x, y: 24 }] });
  return flip ? require('./lib.js').mirror(o) : o;
};
const near = (f, i) => Math.min(...f.p.slice(5).map(q => Math.hypot(q[0] - f.p[i][0], q[1] - f.p[i][1])));
const at = (r, t) => r.frames.find(f => f.t >= t - 0.01);
/* ---- Spätstarter ---- */
{
  const pts = [0, 0.6].map(v => {
    let hit = 0,
      n = 0,
      cu = 0,
      k = 0;
    for (const d of D.defenses.filter(d => d.players.filter(q => q.job === 'man').length >= 3))
      for (let s = 0; s < 14; s++) {
        const o = go(v),
          i = o.players.findIndex(p => p.id === 'X'),
          r = E.simulate(o, fair(d), sit, none, s * 7919, rec);
        n++;
        hit += r.target === 'X' && r.type === 'gain';
        const f = at(r, 0.9);
        if (f && f.ph === 'live') {
          cu += near(f, i);
          k++;
        }
      }
    return [hit / n, cu / k];
  });
  ok(
    'Man: Wer 0,6 s später startet, ist nicht leichter anzuwerfen',
    pts[1][0] <= pts[0][0] + 0.05,
    pts.map(p => Math.round(p[0] * 100) + ' %').join(' → ')
  );
  ok('Man: Polster bleibt, solange er steht', pts[1][1] > 4, pts[1][1].toFixed(1) + ' yd');
  const d3 = call(/^Zone 1-3/),
    ci = d3.players.findIndex(q => q.id === 'CL'),
    zx = d3.players[ci].zone.x;
  let w = 0;
  for (let s = 0; s < 20; s++) {
    const f = at(E.simulate(go(0.8), fair(d3), sit, none, s * 7919, rec), 1.2);
    if (f && f.ph === 'live') w = Math.max(w, f.p[5 + ci][0] - zx);
  }
  ok('Tiefe Zone zieht nicht vom Stehenden weg', w < 2, w.toFixed(1) + ' yd nach innen');
}
/* ---- Lauflücke ---- */
{
  const o = play(/^Jet Sweep/),
    i = id => o.players.findIndex(p => p.id === id);
  let n = 0,
    line = 0,
    y = 0,
    zig = 0;
  for (const d of D.defenses)
    for (let s = 0; s < 8; s++) {
      const r = E.simulate(cp(o), fair(d), sit, none, s * 7919, rec),
        F = r.frames.filter(f => f.ph === 'run');
      if (!r.run || F.length < 6) continue;
      n++;
      y += r.yards;
      const e = F[F.length - 1].p[i(r.carrier)];
      line += (e[0] < 1 || e[0] > 24) && r.yards < 3;
      let l = 0;
      for (let q = 4; q < F.length; q += 4) {
        const dx = F[q].p[i(r.carrier)][0] - F[q - 4].p[i(r.carrier)][0],
          g = Math.abs(dx) > 0.5 ? Math.sign(dx) : 0;
        if (g && l && g !== l) zig++;
        if (g) l = g;
      }
    }
  ok('Jet Sweep läuft selten ohne Gewinn ins Aus (unter 3 yd)', line / n < 0.15, Math.round((line / n) * 100) + ' %');
  ok('Jet Sweep bringt im Schnitt 2 bis 6 yd', y / n > 2 && y / n < 6, (y / n).toFixed(1));
  ok('Höchstens ein Richtungswechsel, kein Zickzack', zig / n < 0.3, (zig / n).toFixed(2));
  const q = play(/^Sweep-Option/);
  let m = 0,
    bad = 0,
    all = 0;
  for (const d of D.defenses)
    for (let s = 0; s < 12; s++) {
      const r = E.simulate(cp(q), fair(d), sit, none, s * 7919);
      all++;
      if (r.run) {
        m++;
        bad += r.yards < -0.5;
      }
    }
  ok('Sweep-Option: selten ein Lauf mit Raumverlust', bad / all < 0.06, `${bad} von ${all} Plays, ${m} Läufe`);
}
/* ---- Ball in der Luft ---- */
{
  let n = 0,
    crowd = 0,
    bi = 0,
    bn = 0;
  for (const o of D.plays)
    for (const d of D.defenses)
      for (let s = 0; s < 5; s++) {
        const r = E.simulate(cp(o), { ...cp(d) }, sit, none, s * 7919, rec);
        if (!r.at || r.at[1] < 18 || r.run) continue;
        const F = r.frames.filter(f => f.ph === 'air'),
          e = F[F.length - 1];
        if (!e || F.length < 10) continue;
        n++;
        crowd += e.p.slice(5).filter(q => Math.hypot(q[0] - r.at[0], q[1] - r.at[1]) < 2).length;
        if (r.type === 'int' && r.by) {
          bn++;
          const k = 5 + d.players.findIndex(q => q.id === r.by),
            x = o.players.findIndex(q => q.id === r.target);
          bi += k > 4 && x >= 0 && F[0].p[k][1] < F[0].p[x][1] - 2 && d.players[k - 5].job === 'man';
        }
      }
  ok('Tiefer Ball: nicht alle laufen zum selben Punkt', crowd / n < 1.6, (crowd / n).toFixed(2) + ` im Umkreis von 2 yd, ${n} Bälle`);
  ok('Geschlagene Manndecker fangen kaum ab', bi <= Math.max(1, bn * 0.1), `${bi} von ${bn} INTs`);
}
