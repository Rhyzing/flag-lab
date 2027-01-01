/* node tests/qb-fehler.js – Fehler des QB: abschaltbar, benannt, keine Quatschwürfe, hängen an Genauigkeit und Entscheidung */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js'),
  T = D.defenses.filter(d => d.id.startsWith('v_')),
  S0 = { yard: 5, down: 1 },
  KIND = ['blind', 'force', 'late', 'short', 'long', 'behind'];
const team = (a, d) => ({ off: { Q: { ...E.DEFAULT_RATING, accuracy: a, decision: d } }, def: {} });
exports.job = i => {
  const R = ['real', 'perf', 'gut', 'schwach'].map(() => E.emptyAgg());
  let far = 0,
    named = 0,
    err = 0;
  T.forEach((d, j) => {
    for (let s = 0; s < 70; s++) {
      const p = { ...D.plays[i], moves: true },
        sd = E.seedOf(s + i * 1e4 + j * 1e6),
        r = E.simulate(p, d, S0, null, sd, true);
      E.addAgg(R[0], r);
      if (r.qerrs.length) {
        err++;
        if (r.log.some(l => /^Fehler: .*(übersieht|zwingt|zu spät|unterwirft|überwirft|in den Rücken)/.test(l.m))) named++;
      }
      if (r.at && r.qerrs.some(k => /short|long|behind/.test(k))) {
        const f = r.frames.find(q => q.ph === 'air'),
          k = r.meta.findIndex(m => m.side === 'o' && m.id === r.target),
          e = [...r.frames].reverse().find(q => q.ph === 'air');
        if (e && e.p[k] && Math.hypot(e.p[k][0] - r.at[0], e.p[k][1] - r.at[1]) > 6) far++;
      }
      E.addAgg(R[1], E.simulate(p, { ...d, qperf: true }, S0, null, sd));
      if (s < 35) {
        E.addAgg(R[2], E.simulate(p, d, S0, team(92, 92), sd));
        E.addAgg(R[3], E.simulate(p, d, S0, team(58, 58), sd));
      }
    }
  });
  return { R, far, named, err };
};
if (L.isMain)
  (async () => {
    const ok = L.ok,
      O = await L.map(
        __filename,
        D.plays.map((_, i) => i)
      ),
      A = [0, 1, 2, 3].map(k => O.reduce((a, o) => E.addTo(a, o.R[k]), E.emptyAgg())),
      S = k => O.reduce((a, o) => a + o[k], 0),
      pc = (a, b) => ((a / b) * 100).toFixed(1) + ' %',
      [a, p, g, w] = A;
    ok('fehlerfrei: kein einziger Fehler', p.qb === 0);
    ok('perfekt: keine Drops', !(p.why.drop || 0), `${p.why.drop || 0} statt ${a.why.drop}`);
    ok('perfekt: Würfe präzise', (p.why.overthrow || 0) < 0.35 * a.why.overthrow, `${p.why.overthrow} statt ${a.why.overthrow}`);
    ok(
      'perfekt ist nicht unschlagbar',
      p.int > 0 && p.why.pbu > 0 && p.succ / p.n < 0.8,
      `Erfolg ${pc(p.succ, p.n)}, ${p.why.pbu} abgewehrt`
    );
    ok('realistisch: 12–22 % der Versuche', a.qb / a.n > 0.12 && a.qb / a.n < 0.22, pc(a.qb, a.n));
    ok(
      'alle sechs Arten kommen vor',
      KIND.every(k => a.qe[k] && a.qe[k].n > 5),
      KIND.map(k => k + ' ' + pc((a.qe[k] || { n: 0 }).n, a.n)).join(', ')
    );
    ok('jeder Fehler steht im Ablauf', S('named') === S('err'));
    ok('keine Quatschwürfe', S('far') / a.n < 0.004, S('far'));
    ok(
      'Fehler kosten Completion und bringen INT',
      p.comp / p.att > a.comp / a.att + 0.02 && a.int / a.att > p.int / p.att,
      `${pc(p.comp, p.att)} → ${pc(a.comp, a.att)}, INT ${pc(p.int, p.att)} → ${pc(a.int, a.att)}`
    );
    ok('INT bei Fehler mindestens doppelt so häufig', a.qbI / a.qb > (2 * a.qkI) / a.qkN, `${pc(a.qbI, a.qb)} gegen ${pc(a.qkI, a.qkN)}`);
    ok('guter QB macht weniger Fehler als schwacher', g.qb / g.n < (0.6 * w.qb) / w.n, `${pc(g.qb, g.n)} gegen ${pc(w.qb, w.n)}`);
    ok('guter QB bringt mehr Erfolg', g.succ / g.n > w.succ / w.n + 0.03, `${pc(g.succ, g.n)} gegen ${pc(w.succ, w.n)}`);
  })();
