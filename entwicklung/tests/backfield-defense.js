/* Defense gegen Ballwechsel im Backfield: Zuteilung, Coverage bis zur LOS, Fehler unter Entscheidungsdruck und ihr Schalter.
   node tests/backfield-defense.js [engine.js] */
const path = require('path');
const E = require(path.resolve(process.argv[2] || path.join(__dirname, '../src/engine.js'))),
  D = require('../src/plays.js');
let bad = 0;
const ok = (n, c, x) => {
  if (!c) bad++;
  console.log(c ? 'ok    ' : 'FEHLER', n, x == null ? '' : x);
};
const FEHLER = /gehen beide auf|geht zu früh auf den Lauf|erkennt den Lauf/,
  play = re => D.plays.find(p => re.test(p.name)),
  all = [/^Jet Sweep/, /^Jet Pass/, /^Speed/, /^Reverse/, /^Throwback/].map(play),
  sim = (p, d, s, rec) => E.simulate(p, d, { yard: 20, down: 1 }, { off: {}, def: {} }, s * 7919 + 1, { rec: rec || 0 }),
  each = (plays, n, opt, fn, rec) => {
    for (const p of plays) for (const d of D.defenses) for (let s = 0; s < n; s++) fn(sim(p, { ...d, ...opt }, s, rec), p, d);
  };
const rate = (plays, n, opt) => {
  let k = 0,
    m = 0,
    stumm = 0;
  each(plays, n, opt, r => {
    m++;
    if (r.log.some(l => FEHLER.test(l.m))) {
      k++;
      if (!r.errs || !r.errs.length) stumm++;
    }
  });
  return { q: (k / m) * 100, k, stumm };
};
/* Schalter „Fehler der Defense“ */
const perf = rate(all, 15, { perfect: true }),
  aus = rate(all, 15, { err: 0 }),
  ein = rate(all, 15, {}),
  viel = rate(all, 15, { err: 2 });
ok('fehlerfrei: keine Übergabefehler', perf.k === 0, perf.k);
ok('Fehlerrate 0: keine Übergabefehler', aus.k === 0, aus.k);
ok('realistisch: Übergabefehler kommen vor', ein.q > 5 && ein.q < 35, ein.q.toFixed(1) + ' %');
ok('höhere Fehlerrate: mehr davon', viel.q > ein.q * 1.4, viel.q.toFixed(1) + ' %');
ok('alle zählen in der Fehlerstatistik', ein.stumm + viel.stumm === 0);
/* Entscheidungsdruck */
const einer = rate([play(/^Jet Sweep/)], 40, {}),
  zwei = rate([play(/^Reverse/)], 40, {});
ok('zwei Ballwechsel: mehr Fehler als bei einem', zwei.q > einer.q * 1.2, `${einer.q.toFixed(1)} % → ${zwei.q.toFixed(1)} %`);
/* Zu früh auf den Lauf: Pass dahinter wird wertvoller */
const passWert = f => {
  E.force = { twin: 0, slowread: 0, hasty: f };
  let a = 0,
    n = 0;
  each([play(/^Jet Pass/)], 40, {}, r => {
    a += E.points(r);
    n++;
  });
  E.force = null;
  return a / n;
};
const p0 = passWert(0),
  p1 = passWert(1);
ok('zu früh auf den Lauf: der Pass wird belohnt', p1 > p0 + 0.03, `${p0.toFixed(2)} → ${p1.toFixed(2)} Punkte`);
/* Jeder Ballwechsel bekommt einen Zugeteilten; Läufe bleiben im Rahmen */
let n = 0,
  mit = 0;
const yd = {};
each(all, 15, { perfect: true }, (r, p) => {
  if (r.log.some(l => /^Handoff/.test(l.m))) {
    n++;
    if (r.log.some(l => /nimmt den Ball bei/.test(l.m))) mit++;
  }
  if (r.run) (yd[p.name] = yd[p.name] || []).push(r.yards);
});
ok('nach dem Handoff ist dem Läufer jemand zugeteilt', n > 100 && mit / n > 0.97, ((mit / n) * 100).toFixed(1) + ' %');
for (const re of [/^Jet Sweep/, /^Speed/, /^Reverse/]) {
  const a = yd[play(re).name],
    m = a.reduce((x, y) => x + y, 0) / a.length;
  ok(`${play(re).name}: Lauf im Schnitt 2,5 bis 5,5 yd`, m > 2.5 && m < 5.5, m.toFixed(1));
}
/* Blitzer: Position entscheidet, feste Vorgaben gehen vor */
const anteil = (x, blitz) => {
  let k = 0,
    m = 0;
  /* ohne die DC-Vorlagen: die spiegeln sich nach der Strong Side */
  for (const d of D.defenses.slice(0, 8)) {
    const b = d.players.find(q => q.job === 'rush');
    if (!b || d.players.filter(q => q.job === 'rush').length > 1) continue;
    for (let s = 0; s < 8; s++) {
      const r = sim(
        play(/^Jet Sweep/),
        { ...d, perfect: true, blitz, players: d.players.map(q => (q === b && x ? { ...q, x, y: 7 } : q)) },
        s
      );
      const l = r.log.find(l => /nimmt den Ball bei/.test(l.m));
      if (!l) continue;
      m++;
      if (l.m.startsWith((b.label || b.id) + ' nimmt')) k++;
    }
  }
  return (k / m) * 100;
};
const nah = anteil(18, 'auto'),
  fern = anteil(7, 'auto');
ok('Blitzer auf der Laufseite bleibt am Ball', nah > 75, nah.toFixed(0) + ' %');
ok('Blitzer auf der Gegenseite bleibt am QB', fern < 25, fern.toFixed(0) + ' %');
ok('Vorgabe „folgt dem Ballträger“ gilt immer', anteil(7, 'ball') === 100);
ok('Vorgabe „immer auf den QB“ gilt immer', anteil(18, 'qb') === 0);
/* Einstellungen: höchstens so viele im Backfield, Spy für späte Releases */
const imBack = opt => {
  let n = 0,
    drei = 0,
    zwei = 0,
    spy = 0,
    auf = 0;
  for (const p of all)
    for (const d of D.defenses) {
      if (d.players.filter(q => q.job === 'rush').length > 1) continue;
      for (let s = 0; s < 8; s++) {
        const r = sim(p, { ...d, perfect: true, ...opt }, s, 1);
        let m = 0;
        for (const f of r.frames) {
          if (f.t < 0 || !f.b) continue;
          if (f.b[1] > -0.3 || f.ph === 'air') break;
          m = Math.max(m, f.p.slice(5).filter(q => q[1] < -1).length);
        }
        n++;
        if (m > 2) drei++;
        if (m > 1) zwei++;
        if (r.log.some(l => /als Spy/.test(l.m))) spy++;
        if (r.log.some(l => /späten Release/.test(l.m))) auf++;
      }
    }
  return { drei: (drei / n) * 100, zwei: (zwei / n) * 100, spy, auf };
};
const std = imBack({}),
  eins = imBack({ inMax: '1' }),
  ohne = imBack({ spy: 'off' });
ok('Standard: höchstens zwei im Backfield', std.drei < 1.5, std.drei.toFixed(1) + ' % mit drei');
ok('Grenze „einer“: seltener zwei', eins.zwei < std.zwei * 0.6, `${std.zwei.toFixed(1)} % → ${eins.zwei.toFixed(1)} %`);
ok('Spy steht an der LOS und nimmt späte Releases auf', std.spy > 20 && std.auf > 10, `${std.spy} Mal, ${std.auf} aufgenommen`);
ok('Spy „keiner“: niemand spielt ihn', ohne.spy === 0 && ohne.auf === 0);
/* Spiegeln statt jagen: beim Reverse gegen Mann bleiben beide auf ihrer Seite und tauschen */
const c0 = D.defenses[0],
  rev = (opt, n) => {
    let tausch = 0,
      weit = 0,
      tief = 0,
      m = 0;
    for (let s = 0; s < n; s++) {
      const r = sim(play(/^Reverse/), { ...c0, ...opt }, s, 1);
      if (r.log.some(l => /bleiben stehen und tauschen/.test(l.m))) tausch++;
      const fr = r.frames.filter(f => f.t >= 0.3 && f.b && f.b[1] < -0.3 && f.ph !== 'air');
      if (fr.length < 10) continue;
      c0.players.forEach((q, i) => {
        if (q.job !== 'man' || !/^(CR|SL)$/.test(q.label || q.id)) return;
        const xs = fr.map(f => f.p[5 + i]);
        m++;
        if (Math.max(...xs.map(p => Math.abs(p[0] - xs[0][0]))) > 8) weit++;
        if (xs.some(p => p[1] < -1)) tief++;
      });
    }
    return { tausch: (tausch / n) * 100, weit: (weit / m) * 100, tief: (tief / m) * 100 };
  };
const rv = rev({ perfect: true }, 60);
ok('Reverse gegen Mann: sie bleiben stehen und tauschen', rv.tausch > 80, rv.tausch.toFixed(0) + ' %');
ok('Reverse gegen Mann: keiner jagt quer übers Feld', rv.weit < 15, rv.weit.toFixed(0) + ' %');
ok('Reverse gegen Mann: sie halten die LOS', rv.tief < 20, rv.tief.toFixed(0) + ' %');
ok('„mitlaufen“: kein Tausch', rev({ perfect: true, man: 'run' }, 20).tausch === 0);
/* Coverage hält: Tiefe Zonenspieler kommen nicht hoch, solange der Läufer klar hinter der LOS ist */
let hoch = 0,
  m = 0;
for (const d of D.defenses)
  for (let s = 0; s < 15; s++) {
    const r = sim(play(/^Jet Sweep/), { ...d, perfect: true }, s, 1);
    if (!r.run) continue;
    const fr = r.frames.filter(f => f.t > 0.4 && f.b && f.b[1] < -1);
    if (fr.length < 5) continue;
    d.players.forEach((q, i) => {
      if (q.job !== 'zone' || !q.zone || q.zone.y < 11) return;
      const a = fr[0].p[5 + i],
        b = fr[fr.length - 1].p[5 + i];
      m++;
      if (b[1] < a[1] - 2.5) hoch++;
    });
  }
ok('Tiefe bleiben tief, bis der Läufer an der LOS ist', m > 50 && hoch / m < 0.1, `${hoch} von ${m}`);
process.exit(bad ? 1 : 0);
