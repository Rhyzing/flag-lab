/* ---------- Defense-Blick (DC) ----------
   Rechnet nichts neu: dieselben Zellen wie im Offense-Blick, nur aus Sicht der Defense gelesen. */
let dcOn = false;
try {
  dcOn = localStorage.getItem('flagdc') === '1';
} catch (e) {}
/* Gegner-Tendenzen: eigener Platz im Gerät, nicht Teil des Playbooks und nicht in der Sicherung */
let sc = { pw: {}, L: [], cur: '', ov: null, pw0: null };
const LS = { norm: { yard: 5, down: 1 }, short: { yard: 22, down: 3 }, long: { yard: 15, down: 3 }, goal: { yard: 45, down: 2 } };
const cnt = v => E.clamp(Math.round(num(v, 0)), 0, 999),
  normPw = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, E.clamp(num(v, 1), 0, 20)])),
  normSc = s => ({
    pw: normPw(s && s.pw),
    pw0: s && s.ov && s.pw0 ? normPw(s.pw0) : null,
    ov:
      s && s.ov && s.ov.d
        ? {
            id: String(s.ov.id || ''),
            d: Object.fromEntries(
              Object.entries(s.ov.d)
                .filter(q => Array.isArray(q[1]))
                .map(([k, v]) => [
                  k,
                  [Object.fromEntries(E.LAGE.map(l => [l, E.clamp(num(v[0] && v[0][l], 1), 0, 5)])), E.clamp(num(v[1], 1), 0, 20)]
                ])
            )
          }
        : null,
    cur: String((s && s.cur) || ''),
    L: (s && Array.isArray(s.L) ? s.L : [])
      .filter(c => c && c.id)
      .map(c => ({
        id: String(c.id),
        name: String(c.name || 'Gegner'),
        d: Object.fromEntries(Object.entries(c.d || {}).map(([k, v]) => [k, Object.fromEntries(E.LAGE.map(l => [l, cnt(v && v[l])]))])),
        p: Object.fromEntries(Object.entries(c.p || {}).map(([k, v]) => [k, cnt(v)]))
      }))
  });
const scSave = () => DB.put('scout', clone(sc)).catch(() => toast('Gegner konnten nicht gespeichert werden.')),
  pwOf = id => (sc.pw[id] == null ? 1 : sc.pw[id]);
/* Übernommene Gegner-Häufigkeiten liegen als Schicht über den eigenen. Das Playbook selbst bleibt unverändert. */
const ovD = d => sc.ov && sc.ov.d[d.id],
  eff = d => {
    const o = ovD(d);
    return o ? { ...d, calls: o[0], weight: o[1] } : d;
  },
  ovName = () => (sc.ov ? (sc.L.find(q => q.id === sc.ov.id) || { name: 'Gegner' }).name : ''),
  setW = (d, v) => {
    const o = ovD(d);
    if (o) {
      o[1] = v;
      scSave();
    } else {
      d.weight = v;
      save(false);
    }
  };
const scReset = () => {
  if (!sc.ov) return false;
  sc.pw = sc.pw0 || {};
  sc.pw0 = null;
  sc.ov = null;
  return true;
};
/* Ein Call gegen das ganze Offense-Set. m: Zellen [Play][Defense], w: Häufigkeit je Play */
function callRows(m, w, nD, x) {
  const L = m.map((_, i) => i).filter(i => m[i][0] && !m[i][0].illegal && w[i] > 0),
    sw = L.reduce((s, i) => s + w[i], 0) || 1,
    out = [];
  for (let j = 0; j < nD; j++) {
    const avg = f => L.reduce((s, i) => s + f(m[i][j]) * w[i], 0) / sw,
      r = { j, L, v: L.reduce((s, i) => s + E.varP(m[i][j]) * (w[i] / sw) ** 2, 0) };
    for (const k of ['pts', 'succ', 'yards', 'fd', 'int', 'sack', 'big']) r[k] = avg(a => a[k] / a.n);
    r.top = L.slice().sort((a, b) => m[b][j].pts / m[b][j].n - m[a][j].pts / m[a][j].n);
    const t0 = r.top.slice(0, 3),
      F = i => x && x[i] && x[i][j],
      fine = t0.length && t0.every(F),
      A = i => (fine ? F(i) : m[i][j]),
      t = t0.sort(
        (a, b) => A(b).pts / A(b).n - A(a).pts / A(a).n
      ); /* fine: eigene zusätzliche Läufe, damit die Auswahl der drei höchsten Werte nicht schönt */
    r.worst = t.reduce((s, i) => s + A(i).pts / A(i).n, 0) / (t.length || 1);
    r.vw = t.reduce((s, i) => s + E.varP(A(i)), 0) / (t.length || 1) ** 2;
    r.hurt = t;
    r.sure = t.length < 2 || A(t[0]).pts / A(t[0]).n - A(t[1]).pts / A(t[1]).n > 1.96 * Math.sqrt(E.varP(A(t[0])) + E.varP(A(t[1])));
    out.push(r);
  }
  return out.sort((a, b) => a.pts - b.pts);
}
const tied = (a, b) => Math.abs(a.pts - b.pts) < 1.96 * Math.sqrt(a.v + b.v),
  sg = v => MET.pts[2](v),
  tiedW = (a, b) => Math.abs(a.worst - b.worst) < 1.96 * Math.sqrt(a.vw + b.vw),
  pmW = r => '±' + nf(1.96 * Math.sqrt(r.vw), 2),
  eqTxt = L =>
    L.length ? `gleichauf mit ${L.length > 2 ? L.slice(0, 2).join(', ') + ` und ${L.length - 2} weiteren` : L.join(' und ')}` : '';
const hurtT = (r, P) => esc(P[r.hurt[0]].name) + (r.sure ? '' : ` oder ${esc(P[r.hurt[1]].name)} (unsicher)`);
const DCC = [
  ['pts', 'Punktwert', sg],
  ['succ', 'Erfolg', pc],
  ['yards', 'yd / Play', v => nf(v)],
  ['fd', 'First Down', pc],
  ['big', 'ab 15 yd', pc],
  ['int', 'INT', pc],
  ['sack', 'Sack', pc]
];
function dcHTML(R) {
  const w = R.P.map(p => pwOf(p.id)),
    rows = callRows(R.m, w, R.D.length),
    S = E.situation(R.sit),
    nm = j => esc(R.D[j].name),
    by = (f, d = 1) => rows.slice().sort((a, b) => (f(a) - f(b)) * d)[0];
  let h = ana.stale
    ? '<div class="warn">Plays, Kader oder Situation haben sich seit dieser Analyse geändert. Für aktuelle Werte neu simulieren.</div>'
    : '';
  if (!rows[0].L.length) return h + '<p>In dieser Situation ist keins der gewählten Plays erlaubt, oder alle haben die Häufigkeit 0.</p>';
  const mm = by(r => r.worst),
    to = by(r => r.int + r.sack, -1),
    hi = rows[rows.length - 1],
    eq = rows.slice(1).filter(r => tied(rows[0], r)),
    eqW = rows.filter(r => r !== mm && tiedW(mm, r)),
    T = [
      ['Beste Wahl', rows[0], `lässt im Schnitt ${sg(rows[0].pts)} zu${eq.length ? ', ' + eqTxt(eq.map(r => nm(r.j))) : ''}`, 'var(--ok)'],
      [
        'Gegen ihre Besten',
        mm,
        `${sg(mm.worst)} ${pmW(mm)} gegen die drei Plays, die hier am meisten wehtun (eigenes Maß)${eqW.length ? ', ' + eqTxt(eqW.map(r => nm(r.j))) : ''}`,
        'var(--pos)'
      ],
      ['Ballgewinne', to, `${pc(to.int)} INT, ${pc(to.sack)} Sack`, 'var(--acc)'],
      ['Anfällig', hi, `lässt ${sg(hi.pts)} zu, am meisten durch ${hurtT(hi, R.P)}`, 'var(--bad)']
    ];
  h += `<section id="asum"><h2>${R.sit.try ? 'Try' : R.sit.down + '. Down'}, ${S.need} yd ${S.need === S.goal ? 'zur Endzone' : 'zum First Down'}</h2><p class="mut" style="margin:-4px 2px 8px">Was deine Calls zulassen. Ein niedriger Punktwert ist gut für die Defense.</p>${rows.length > 1 ? `<div class="cats dcc">${T.map(t => `<button data-call="${t[1].j}" style="--c:${t[3]}"><small>${t[0]}</small><strong>${nm(t[1].j)}</strong><small>${t[2]}</small></button>`).join('')}</div>` : '<p>Für einen Vergleich mindestens zwei Defenses auswählen.</p>'}</section>
   <div class="card"><h2>Calls im Vergleich</h2><div class="scroll"><table class="t dct"><tr><th>Call</th>${DCC.map(c => `<th>${c[1]}</th>`).join('')}</tr>${rows.map(r => `<tr><td><button data-call="${r.j}">${nm(r.j)}</button></td>${DCC.map(c => `<td>${c[2](r[c[0]])}</td>`).join('')}</tr>`).join('')}</table></div><p class="mut">Gewichtet danach, wie oft ein Play kommt. Sortiert vom niedrigsten Punktwert an. Der Punktwert schätzt grob, wie viele Punkte ein Play wert ist.</p></div>${recHTML()}`;
  const [mn, mf, fm, dir] = MET[ana.metric],
    vals = R.m
      .flat()
      .filter(a => !a.illegal)
      .map(mf)
      .filter(Number.isFinite),
    mid = vals.reduce((a, b) => a + b, 0) / (vals.length || 1),
    span = Math.max(...vals.map(v => Math.abs(v - mid)), 1e-6) * 0.8,
    wd = wOf(R),
    swd = wd.reduce((a, b) => a + b, 0) || 1,
    avg = i =>
      R.D.reduce((s, _, j) => {
        const v = mf(R.m[i][j]);
        return s + (Number.isFinite(v) ? v : 0) * wd[j];
      }, 0) / swd,
    sj = ana.sort != null && ana.sort < R.D.length ? ana.sort : -1,
    sv = i => {
      const v = sj < 0 ? avg(i) : mf(R.m[i][sj]);
      return R.m[i][0].illegal || !Number.isFinite(v) ? -1e9 : v * dir;
    },
    order = R.P.map((_, i) => i).sort((a, b) => sv(b) - sv(a));
  return (
    h +
    `<div class="split${ana.cell ? '' : ' one'}"><div class="card"><h2>Gefährlichste Plays zuerst</h2><div class="flt"><label>Kennzahl<select id="aM">${Object.keys(
      MET
    )
      .filter(k => okX(R, k))
      .sort((a, b) => !!isX(a) - !!isX(b))
      .map(k => opt(k, MET[k][0], ana.metric))
      .join(
        ''
      )}</select></label><label>Play<input type="search" id="aq" placeholder="Play suchen" value="${esc(ana.q || '')}"></label></div><div class="scroll big"><table class="hm"><tr><th class="l">Play</th><th>Wie oft</th><th><button data-so2="-1" class="${sj < 0 ? 'on' : ''}">Gesamt</button></th>${R.D.map((d, j) => `<th><button data-so2="${j}" class="${sj === j ? 'on' : ''}" title="Danach sortieren">${esc(d.name)}</button></th>`).join('')}</tr>
   ${order
     .map(
       i =>
         `<tr data-rn="${i}"><td class="l"><button data-row="${i}">${esc(R.P[i].name)}</button></td><td style="text-align:center"><input type="number" min="0" max="20" step="1" data-pw="${esc(R.P[i].id)}" value="${w[i]}" aria-label="Häufigkeit ${esc(R.P[i].name)}"></td><td style="text-align:center;font-weight:600">${fm(avg(i))}</td>${R.D.map(
           (_, j) => {
             const v = mf(R.m[i][j]);
             return `<td class="c${ana.cell && ana.cell[0] === i && ana.cell[1] === j ? ' on' : ''}" tabindex="0" data-c="${i},${j}" style="${Number.isFinite(v) ? cellStyle(v, mid, span, -dir) : ''}">${fm(v)}</td>`;
           }
         ).join('')}</tr>`
     )
     .join(
       ''
     )}</table></div><div class="legend"><span>schlechter</span><i></i><span>besser für die Defense als der Schnitt (${fm(mid)})</span></div><p class="mut">Dieselben Zahlen wie im Offense-Blick, nur die Farben sind umgedreht. „Wie oft“ steht für den Gegner: 0 heißt, er spielt es nicht. Die Angaben bleiben auf diesem Gerät.</p></div>${ana.cell ? `<div class="card" id="det">${ana.cell[0] < 0 ? detailD(R) : detail(R, classify(R))}</div>` : ''}</div>`
  );
}
/* Wer stand am nächsten, als der Ball ankam */
function dfdTab(a, id) {
  const d = st.defenses.find(q => q.id === id),
    L = Object.entries(a.dfd || {}).sort((x, y) => y[1].n - x[1].n);
  if (!L.length) return '';
  const nm = k => esc((d && (d.players.find(q => q.id === k) || {}).label) || k),
    W = L.filter(q => q[1].n > a.att * 0.08).sort((x, y) => y[1].y / y[1].n - x[1].y / x[1].n)[0];
  return `<h3>Verteidiger am Ball</h3>${W ? `<p>Am meisten kostet <b>${nm(W[0])}</b>: ${nf(W[1].y / W[1].n)} yd je Pass in seine Nähe.</p>` : ''}<table class="t"><tr><th>Verteidiger</th><th>Anteil</th><th>Catch</th><th>yd/Wurf</th><th>INT</th></tr>${L.map(([k, t]) => `<tr><td>${nm(k)}</td><td>${pc(t.n / a.att)}</td><td>${pc(t.c / t.n)}</td><td>${nf(t.y / t.n)}</td><td>${pc(t.int / t.n)}</td></tr>`).join('')}</table><p class="mut">Gezählt wird, wer bei Ankunft des Balls am nächsten steht. In der Zone ist das nicht immer der Verantwortliche.</p>`;
}
function detailD(R) {
  const j = ana.cell[1],
    r = callRows(
      R.m,
      R.P.map(p => pwOf(p.id)),
      R.D.length
    ).find(q => q.j === j),
    a = combine(r.L.map(i => ((R.b && R.b[i]) || R.m[i])[j])),
    li = L =>
      L.map(
        i =>
          `<tr><td><button data-c="${i},${j}">${esc(R.P[i].name)}</button></td><td>${sg(R.m[i][j].pts / R.m[i][j].n)}</td><td>${pc(R.m[i][j].succ / R.m[i][j].n)}</td><td>${nf(R.m[i][j].yards / R.m[i][j].n)}</td></tr>`
      ).join(''),
    hd = '<tr><th>Play</th><th>Punktwert</th><th>Erfolg</th><th>yd / Play</th></tr>',
    t = Object.entries(a.tgt).sort((x, y) => y[1].n - x[1].n)[0],
    why = Object.entries(a.why)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 5),
    k = Math.min(5, Math.floor(r.top.length / 2));
  return `<div class="btns" style="margin-top:0"><button id="dBack">‹ Zur Übersicht</button><button id="dEd">Defense bearbeiten</button></div><h2>${esc(R.D[j].name)}</h2><p class="mut" style="margin:0">gegen ${r.L.length} Plays (ungewichtet), ${nf(a.n, 0)} Läufe. Die Werte sind das, was die Defense zulässt.</p>${statHTML(a)}<p>First Down oder Touchdown in <b>${pc(a.fd / a.n)}</b> der Plays, Druck auf den QB in <b>${pc(a.press / a.n)}</b>.${t ? ` Meist angespielt: <b>${t[0]}</b> mit ${pc(t[1].n / a.att)} der Würfe.` : ''}</p>${k ? `<h3>Das tut weh</h3>${r.sure ? '' : '<p class="mut">Die Reihenfolge ist unsicher, die Werte liegen innerhalb der Unschärfe.</p>'}<table class="t">${hd}${li(r.top.slice(0, k))}</table><h3>Das stoppt sie</h3><table class="t">${hd}${li(r.top.slice(-k).reverse())}</table>` : ''}${dfdTab(a, R.D[j].id)}<h3>Ziele der Offense</h3>${tgtTab(a)}${why.length ? `<h3>Wie sie stoppt</h3><table class="t">${why.map(f => `<tr><td>${WHY[f[0]] || 'sonstiges'}</td><td>${pc(f[1] / a.n)}</td></tr>`).join('')}</table>` : ''}${R.flaw === 'perf' ? '' : `<h3>Fehler der Defense</h3>${flawTab(a, a.M)}`}${a.att ? `<h3>Wohin die Würfe gehen</h3><div style="position:relative;height:420px" class="cv"><canvas id="mp"></canvas></div><div class="legend"><span style="color:var(--pos)">●</span>Catch <span style="color:var(--mut)">○</span>Incomplete <span style="color:var(--neg)">✕</span>Interception</div>` : ''}`;
}
/* ---- Empfehlung je Lage: vier feste Situationen, derselbe Zufall wie in der Analyse ---- */
const RX = 300;
let rec = null;
const recSig = () => JSON.stringify([st.qfl, st.flaw.a === 'perf', st.lvl.a, st.moves, st.react]);
function recHTML() {
  const open = (b, t) => `<div class="card" id="rec"><h2>Empfehlung je Lage</h2>${b}</div>`;
  if (rec && rec.busy)
    return open(
      `<div class="pgr"><b id="rp">0 %</b><progress id="rg" max="1" value="0"></progress><button id="rX">Abbrechen</button></div>`
    );
  if (!rec)
    return open(
      '<p class="mut">Rechnet die gewählten Plays gegen die gewählten Defenses in vier typischen Situationen. Das kann auf dem Handy ein paar Minuten dauern.</p><div class="btns"><button id="rGo">Empfehlung berechnen</button></div>'
    );
  const nm = r => esc(rec.D[r.j].name);
  return open(
    `${rec.sig !== recSig() || rec.touched ? '<div class="warn">Seit dieser Berechnung hat sich etwas geändert. Für aktuelle Werte neu berechnen.</div>' : ''}<div class="recs">${E.LAGE.map(
      l => {
        const R = callRows(
            rec.m[l],
            rec.P.map(p => pwOf(p.id)),
            rec.D.length,
            rec.x && rec.x[l]
          ),
          S = E.situation(LS[l]),
          h = `<div data-rl="${l}"><h3>${LN[l][0].toUpperCase() + LN[l].slice(1)}</h3><p class="mut">${LS[l].down}. Down, ${S.need} yd ${S.need === S.goal ? 'zur Endzone' : 'zum First Down'}</p>`;
        if (!R[0].L.length) return h + '<p>Keins der Plays ist hier erlaubt.</p></div>';
        const eq = R.slice(1).filter(r => tied(R[0], r)),
          mm = R.slice().sort((a, b) => a.worst - b.worst)[0],
          eqW = R.filter(r => r !== mm && tiedW(mm, r)),
          x = R[R.length - 1];
        return (
          h +
          `<p><b>${nm(R[0])}</b> <span class="pw">${sg(R[0].pts)}</span>${eq.length ? `<br><small class="mut">${eqTxt(eq.map(nm))}</small>` : ''}</p><p class="mut">Gegen ihre Besten: <b>${nm(mm)}</b> ${sg(mm.worst)} ${pmW(mm)}${eqW.length ? `<br>${eqTxt(eqW.map(nm))}` : ''}</p>${R.length < 2 ? '' : tied(R[0], x) ? '<p class="mut">Kein Call fällt klar ab.</p>' : `<p class="mut">Eher nicht: ${nm(x)} ${sg(x.pts)}, am meisten durch ${hurtT(x, rec.P)}</p>`}</div>`
        );
      }
    ).join(
      ''
    )}</div><p class="mut">Punktwert, den die Defense zulässt: je niedriger, desto besser. ${rec.n} Läufe je Paarung, gewichtet nach „Wie oft“. „Gegen ihre Besten“ ist ein eigenes Maß: der Schnitt der drei Plays, die gegen den Call am besten laufen, ungewichtet und mit ${nf(RX, 0)} zusätzlichen Läufen je Play. „Gleichauf“ heißt: Der Unterschied ist kleiner als der Zufall.${rec.lvl ? ' Gegner auf Augenhöhe.' : ''}</p><div class="btns"><button id="rGo">Neu berechnen</button></div>`
  );
}
function runRec() {
  const { P, D } = act();
  if (!P.length || D.length < 2) return toast('Mindestens ein Play und zwei Defenses auswählen.');
  const sig = recSig(),
    n = E.clamp(Math.ceil(2000 / P.length), 40, 250),
    strip = o => clone({ ...o, image: null }),
    old = rec,
    all = P.length * D.length * 4 * n + Math.min(3, P.length) * D.length * 4 * RX;
  let done = 0,
    stopB = null,
    paintT = 0;
  rec = { busy: true };
  ana.touched2 = false;
  const out = {
      P: P.map(p => ({ id: p.id, name: p.name })),
      D: D.map(d => ({ id: d.id, name: d.name })),
      m: {},
      x: {},
      n,
      sig,
      lvl: st.lvl.a === 'all'
    },
    ctx = {
      P: P.map(p => ({ ...strip(p), moves: st.moves })),
      D: D.map(d => ({
        ...reactTo(strip(d)),
        perfect: st.flaw.a === 'perf',
        qperf: st.qfl === 'perf',
        level: (LV[st.lvl.a] || LV.even)[1]
      })),
      team: clone(st.team),
      n
    },
    J = P.flatMap((_, i) => D.map((_, j) => [i, j, 0, n])),
    slim = a => ({
      n: a.n,
      illegal: a.illegal,
      pts: a.pts,
      p2: a.p2,
      succ: a.succ,
      yards: a.yards,
      fd: a.fd,
      int: a.int,
      sack: a.sack,
      big: a.big
    }),
    again = () => {
      if (tab === 'ana' && dcOn && !ana.running) {
        const p = anaPos();
        renderAna();
        anaTo(p);
      }
    };
  const prog = () => {
    if ($('#rg') && performance.now() - paintT > 200) {
      paintT = performance.now();
      $('#rg').value = done / all;
      $('#rp').textContent = Math.floor((done / all) * 100) + ' %';
    }
  };
  const next = k => {
    if (k >= 4 && k < 8) {
      /* zweite Runde: nur die drei höchsten je Call, mit neuem Zufall */ const l = E.LAGE[k - 4],
        X = (out.x[l] = P.map(() => [])),
        R2 = callRows(
          out.m[l],
          P.map(p => pwOf(p.id)),
          D.length
        ),
        J2 = R2.flatMap(r => r.top.slice(0, 3).map(i => [i, r.j, n, n + RX]));
      const d0 = done;
      if (!J2.length) return next(k + 1);
      stopB = runBatch(
        J2,
        { ...ctx, sit: LS[l] },
        (j, a, left) => {
          X[j[0]][j[1]] = slim(a);
          done += RX;
          prog();
          if (!left) next(k + 1);
        },
        () => {
          done = d0;
        }
      );
      return;
    }
    if (k === 8) {
      out.touched = ana.touched2;
      rec = out;
      cancelRec = null;
      if (tab === 'ana' && dcOn) again();
      else toast('Empfehlung je Lage ist fertig.');
      return;
    }
    const l = E.LAGE[k],
      m = (out.m[l] = P.map(() => []));
    stopB = runBatch(
      J,
      { ...ctx, sit: LS[l] },
      (j, a, left) => {
        m[j[0]][j[1]] = slim(a);
        done += n;
        prog();
        if (!left) next(k + 1);
      },
      () => {
        done = P.length * D.length * n * k;
      }
    );
  };
  cancelRec = () => {
    if (stopB) stopB();
    rec = old && !old.busy ? old : null;
    cancelRec = null;
    again();
  };
  next(0);
  again();
}
let cancelRec = null;
/* ---- Gegner-Karten: gezählte Häufigkeiten aus dem Film ---- */
function scHTML() {
  const c = sc.L.find(q => q.id === sc.cur);
  return fold(
    'ascout',
    'Gegner',
    c ? esc(c.name) : `${sc.L.length || 'keine'} gespeichert`,
    `<p class="mut">Zähle im Film, was ein Gegner spielt. „Übernehmen“ rechnet danach mit diesen Häufigkeiten statt mit deinen eigenen. Gegner und ihre Häufigkeiten bleiben auf diesem Gerät und stehen nicht in der Playbook-Datei.</p>${sc.ov ? `<div class="warn">Aktiv: Häufigkeiten von ${esc(ovName())}. <button id="scR">Eigene zurückholen</button></div>` : ''}${sc.L.length ? `<label>Gegner<select id="scS">${opt('', 'keiner', sc.cur)}${sc.L.map(q => opt(q.id, q.name, sc.cur)).join('')}</select></label>` : ''}<div class="btns"><button id="scN">Neuer Gegner</button>${c ? '<button id="scE">Zählung bearbeiten</button><button class="pri" id="scU">Übernehmen</button><button id="scD">Löschen</button>' : ''}</div>`
  );
}
function scEdit(c) {
  const d = $('#dlg'),
    D = st.defenses.filter(q => !st.defOut[q.id] || (c.d[q.id] && E.LAGE.some(l => c.d[q.id][l]))),
    P = st.plays.filter(q => !st.offOut[q.id] || c.p[q.id]);
  d.innerHTML = `<h2>Gegner</h2><label class="scn">Name<input id="scNm" type="text" maxlength="40" value="${esc(c.name)}"></label><h3>Ihre Defense</h3><p class="mut">Wie oft hast du sie in welcher Lage gesehen? Hier stehen die in der Analyse ausgewählten Defenses.</p><div class="scg"><span></span>${['normal', 'kurz', 'lang', 'Goalline'].map(x => `<small>${x}</small>`).join('')}${D.map(q => `<span>${esc(q.name)}</span>${E.LAGE.map(l => `<input type="number" inputmode="numeric" min="0" max="999" data-sd="${esc(q.id)}" data-l="${l}" value="${(c.d[q.id] && c.d[q.id][l]) || ''}" placeholder="0" aria-label="${esc(q.name)}, ${LN[l]}">`).join('')}`).join('')}</div>${fold('scp', 'Ihre Offense', 'für den Defense-Blick', `<p class="mut">Nimm deine Plays als Stellvertreter für das, was der Gegner spielt.</p><div class="scg two">${P.map(q => `<span>${esc(q.name)}</span><input type="number" inputmode="numeric" min="0" max="999" data-sp="${esc(q.id)}" value="${c.p[q.id] || ''}" placeholder="0" aria-label="${esc(q.name)}">`).join('')}</div>`)}<div class="btns" style="justify-content:flex-end"><button data-v="0">Abbrechen</button><button class="pri" data-v="s">Speichern</button></div>`;
  d.returnValue = '0';
  $$('[data-v]', d).forEach(b => (b.onclick = () => d.close(b.dataset.v)));
  d.onclose = () => {
    if (d.returnValue !== 's') return;
    const o = { ...c, name: $('#scNm', d).value.trim() || 'Gegner', d: { ...c.d }, p: { ...c.p } };
    $$('[data-sd]', d).forEach(i => {
      o.d[i.dataset.sd] = { ...o.d[i.dataset.sd], [i.dataset.l]: cnt(i.value) };
    });
    $$('[data-sp]', d).forEach(i => {
      if (cnt(i.value)) o.p[i.dataset.sp] = cnt(i.value);
      else delete o.p[i.dataset.sp];
    });
    const k = sc.L.findIndex(q => q.id === o.id);
    if (k < 0) {
      scReset();
      sc.L.push(o);
    } else sc.L[k] = o;
    sc.cur = o.id;
    folds.ascout = true;
    scSave();
    keepAna();
    toast('Gegner gespeichert. Mit „Übernehmen“ rechnest du mit seinen Häufigkeiten.');
  };
  d.showModal();
}
/* Zählung -> Häufigkeit: die häufigste Defense je Lage bekommt 5, alles Gesehene mindestens 1. Lagen ohne Zählung bekommen die Summe aller Lagen. */
function scUse(c) {
  const n = (d, l) => (c.d[d.id] ? c.d[d.id][l] || 0 : 0),
    tot = l => st.defenses.reduce((s, d) => s + n(d, l), 0),
    all = d => E.LAGE.reduce((s, l) => s + n(d, l), 0),
    any = st.defenses.some(all),
    pn = Object.entries(c.p).filter(([k, v]) => v && st.plays.some(p => p.id === k));
  if (!any && !pn.length) return toast('In dieser Karte ist noch nichts gezählt.');
  const was = clone({ ov: sc.ov, pw: sc.pw, pw0: sc.pw0 }),
    scale = (f, top) => {
      const m = Math.max(...st.defenses.map(f));
      return d => (f(d) ? Math.max(1, Math.round((f(d) / m) * top)) : 0);
    },
    now = E.lageOf(E.situation(st.sit));
  scReset();
  const own = clone(sc.pw),
    ov = { id: c.id, d: {} };
  if (any) {
    const F = Object.fromEntries(E.LAGE.map(l => [l, tot(l) ? d => n(d, l) : all])),
      G = Object.fromEntries(E.LAGE.map(l => [l, scale(F[l], 5)])),
      W = scale(F[now], 20);
    st.defenses.forEach(d => {
      ov.d[d.id] = [Object.fromEntries(E.LAGE.map(l => [l, G[l](d)])), W(d)];
    });
  }
  sc.ov = ov;
  sc.pw0 = own;
  if (pn.length) {
    const m = Math.max(...pn.map(q => q[1]));
    sc.pw = Object.fromEntries(st.plays.map(p => [p.id, c.p[p.id] ? Math.max(1, Math.round((c.p[p.id] / m) * 20)) : 0]));
  }
  scSave();
  keepAna();
  toast(`Häufigkeiten von ${c.name} übernommen.`, 'Rückgängig', () => {
    Object.assign(sc, was);
    scSave();
    keepAna();
  });
}
function keepAna() {
  if (tab !== 'ana') return;
  $('#tip').hidden = true;
  const p = anaPos();
  renderAna();
  anaTo(p);
}
function bindSc() {
  if ($('#scS'))
    $('#scS').onchange = e => {
      const x = scReset();
      sc.cur = e.target.value;
      scSave();
      keepAna();
      if (x) toast('Häufigkeiten stehen wieder auf deinen eigenen Werten.');
    };
  if ($('#scR'))
    $('#scR').onclick = () => {
      scReset();
      scSave();
      keepAna();
    };
  if ($('#scN')) $('#scN').onclick = () => scEdit({ id: uid('g'), name: '', d: {}, p: {} });
  const c = sc.L.find(q => q.id === sc.cur);
  if (!c || !$('#scE')) return;
  $('#scE').onclick = () => scEdit(c);
  $('#scU').onclick = () => scUse(c);
  $('#scD').onclick = async () => {
    if (
      !(await ask(
        `<h2>${esc(c.name)} löschen?</h2><p>Die Zählung geht verloren. Danach gelten wieder deine eigenen Häufigkeiten.</p>`,
        'Löschen'
      ))
    )
      return;
    scReset();
    sc.L = sc.L.filter(q => q !== c);
    sc.cur = '';
    scSave();
    keepAna();
  };
}
function bindCells(R, open) {
  $$('[data-c]').forEach(c => {
    c.onclick = () => open(c.dataset.c.split(',').map(Number));
    c.onkeydown = e => {
      if (e.key === 'Enter') c.click();
    };
    c.onpointermove = e => {
      const [i, j] = c.dataset.c.split(',').map(Number),
        a = R.m[i][j],
        t = $('#tip');
      t.textContent = `${R.P[i].name} gegen ${R.D[j].name}\nErfolg ${pc(a.succ / a.n)} ${pm(E.ciP(a))}, ${nf(a.yards / a.n)} yd/Play ±${nf(E.ciY(a))}\nINT ${pc(a.int / a.n)}, Sack ${pc(a.sack / a.n)}, TD ${pc(a.td / a.n)}`;
      t.hidden = false;
      t.style.left = Math.min(innerWidth - 290, e.clientX + 14) + 'px';
      t.style.top = Math.min(innerHeight - 90, e.clientY + 14) + 'px';
    };
    c.onpointerleave = () => ($('#tip').hidden = true);
  });
}
function bindDC(R) {
  const narrow = innerWidth <= 1050,
    open = c => {
      ana.back = anaPos();
      ana.cell = c;
      keepAna();
      if (narrow) $('#det').scrollIntoView();
      else $('.split').scrollIntoView();
    };
  $$('[data-call]').forEach(b => (b.onclick = () => open([-1, +b.dataset.call])));
  if ($('#rGo')) $('#rGo').onclick = runRec;
  if ($('#rX')) $('#rX').onclick = () => cancelRec && cancelRec();
  if (!$('.hm')) return;
  const flt = () => $$('[data-rn]').forEach(t => (t.hidden = !hits(R.P[+t.dataset.rn], ana.q || '')));
  flt();
  $('#aq').oninput = e => {
    ana.q = e.target.value;
    flt();
  };
  $('#aM').onchange = e => {
    ana.metric = e.target.value;
    keepAna();
  };
  $$('[data-so2]').forEach(
    b =>
      (b.onclick = () => {
        ana.sort = +b.dataset.so2;
        keepAna();
      })
  );
  $$('[data-pw]').forEach(
    i =>
      (i.onchange = () => {
        sc.pw[i.dataset.pw] = E.clamp(+i.value || 0, 0, 20);
        scSave();
        keepAna();
      })
  );
  bindCells(R, open);
  $$('[data-row]').forEach(b => (b.onclick = () => open([+b.dataset.row, -1])));
  if ($('#dEd'))
    $('#dEd').onclick = () => {
      const [i, j] = ana.cell,
        k = i < 0 ? 'def' : 'off',
        id = i < 0 ? R.D[j].id : R.P[i].id;
      if (!st[i < 0 ? 'defenses' : 'plays'].some(q => q.id === id)) return toast('Das gibt es nicht mehr.');
      sel[k] = id;
      go(k);
    };
  if (ana.cell && ana.cell[0] >= 0 && ana.cell[1] >= 0) bindWatch($('#det'), R.P[ana.cell[0]].id, R.D[ana.cell[1]].id, R);
  drawMap(R);
}
