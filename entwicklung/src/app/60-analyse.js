/* ---------- Analyse ---------- */
const anaPos = () => {
    const s = $('.scroll.big');
    return { y: $('.pagec').scrollTop, x: s ? s.scrollLeft : 0, t: s ? s.scrollTop : 0 };
  },
  anaTo = p => {
    const s = $('.scroll.big');
    if (s) {
      s.scrollLeft = p.x;
      s.scrollTop = p.t;
    }
    $('.pagec').scrollTop = p.y;
  };
function anaBack() {
  ana.cell = null;
  renderAna();
  if (ana.back) anaTo(ana.back);
}
const PF = {
  perf: ['Erfolg gegen fehlerfreie Defense', a => (a.pf ? a.pf.succ / a.pf.n : NaN), v => pc(v), 1],
  gap: [
    'Vorteil durch Fehler (Punkte)',
    a => (a.pf ? (a.succ / a.n - a.pf.succ / a.pf.n) * 100 : NaN),
    v => (v > 0 ? '+' : '') + nf(v, 0),
    1
  ],
  gapy: ['Vorteil durch Fehler (yd)', a => (a.pf ? a.yards / a.n - a.pf.yards / a.pf.n : NaN), v => (v > 0 ? '+' : '') + nf(v), 1]
};
const PL = {
  top: ['Erfolg gegen Topteam', a => (a.lt ? a.lt.succ / a.lt.n : NaN), v => pc(v), 1],
  topy: ['Yards gegen Topteam', a => (a.lt ? a.lt.yards / a.lt.n : NaN), v => nf(v), 1],
  drop: ['Verlust gegen Topteam (Punkte)', a => (a.lt ? (a.succ / a.n - a.lt.succ / a.lt.n) * 100 : NaN), v => nf(v, 0), -1]
};
const isX = k => PF[k] || PL[k],
  okX = (R, k) => !((PF[k] && R.flaw !== 'both') || (PL[k] && R.lvl !== 'all'));
const MET = {
  ...PF,
  ...PL,
  succ: ['Erfolgsquote', a => a.succ / a.n, v => pc(v), 1],
  pts: ['Punktwert', a => a.pts / a.n, v => (v > 0 ? '+' : '') + nf(v, 2), 1],
  yards: ['Yards / Play', a => a.yards / a.n, v => nf(v), 1],
  fd: ['First Downs', a => a.fd / a.n, v => pc(v), 1],
  big: ['Big Plays ab 15 yd', a => a.big / a.n, v => pc(v), 1],
  td: ['Touchdowns', a => a.td / a.n, v => pc(v), 1],
  comp: ['Completion', a => (a.att ? a.comp / a.att : NaN), v => pc(v), 1],
  int: ['Interceptions', a => a.int / a.n, v => nf(v * 100) + ' %', -1],
  sack: ['Sacks', a => a.sack / a.n, v => nf(v * 100) + ' %', -1]
};
const act = () => ({ P: st.plays.filter(p => !st.offOut[p.id]), D: st.defenses.filter(d => !st.defOut[d.id]) });
/* Arbeit auf Web-Worker verteilen; ohne Worker-Unterstützung im Hauptthread */
function runBatch(jobs, ctx, onDone, onReset) {
  const body = `let ctx;onmessage=e=>{if(e.data.ctx){ctx=e.data.ctx;return}const j=e.data.j,a=Engine.emptyAgg();a.M={n:0,y:0,cn:0,cy:0};for(let s=j[2];s<j[3];s++){const x=Engine.simulate(ctx.P[j[0]],ctx.D[j[1]],ctx.sit,ctx.team,Engine.seedOf(s));Engine.addAgg(a,x);miss(a.M,x)}postMessage({j,a})};const miss=${miss}`;
  let q = jobs.slice(),
    left = jobs.length,
    stop = false,
    ws = [];
  const fallback = () => {
    const step = () => {
      if (stop || !q.length) return;
      const j = q.shift(),
        a = E.emptyAgg();
      a.M = { n: 0, y: 0, cn: 0, cy: 0 };
      for (let s = j[2]; s < j[3]; s++) {
        const x = E.simulate(ctx.P[j[0]], ctx.D[j[1]], ctx.sit, ctx.team, E.seedOf(s));
        E.addAgg(a, x);
        miss(a.M, x);
      }
      left--;
      onDone(j, a, left);
      setTimeout(step, 0);
    };
    step();
  };
  try {
    const url = URL.createObjectURL(new Blob([$('#engine').textContent + '\n' + body], { type: 'text/javascript' })),
      n = Math.min(8, jobs.length, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
    let failed = false;
    for (let k = 0; k < n; k++) {
      const w = new Worker(url);
      ws.push(w);
      w.onerror = () => {
        if (failed) return;
        failed = true;
        ws.forEach(x => x.terminate());
        q = jobs.slice();
        left = jobs.length;
        onReset();
        fallback();
      };
      w.onmessage = e => {
        if (stop || failed) return;
        left--;
        onDone(e.data.j, e.data.a, left);
        if (q.length) w.postMessage({ j: q.shift() });
        else w.terminate();
      };
      w.postMessage({ ctx });
      if (q.length) w.postMessage({ j: q.shift() });
    }
  } catch (e) {
    fallback();
  }
  return () => {
    stop = true;
    ws.forEach(w => w.terminate());
  };
}
let cancelRun = null;
/* Favoriten der Schnell-Analyse: das beste Play gegen jede Defense, dann die besten insgesamt */
const FAVN = 1000,
  FAVP = 12;
function favs(R, n) {
  const f = MET.pts[1],
    w = wOf(R),
    rows = classify(R).filter(r => r.cat !== 'Nicht erlaubt'),
    out = new Set();
  R.D.forEach((_, j) => {
    if (w[j] > 0 && rows.length) out.add(rows.reduce((a, b) => (f(R.m[b.i][j]) > f(R.m[a.i][j]) ? b : a)).i);
  });
  rows.forEach(r => {
    if (out.size < n) out.add(r.i);
  });
  return [...out].slice(0, n);
}
function startAna() {
  if (cancelRec) cancelRec();
  const { P, D } = act();
  if (!P.length || !D.length) return toast('Mindestens ein Play und eine Defense auswählen.');
  const strip = o => ({ ...clone({ ...o, image: null }) });
  const jobs = [],
    fl = st.flaw.a,
    lv = st.lvl.a,
    nD = D.length,
    nF = ana.fav ? Math.min(FAVP, P.length) : 0,
    base = { perfect: fl === 'perf', qperf: st.qfl === 'perf', level: (LV[lv] || LV.even)[1] };
  const V = [['', base]].concat(
    fl === 'both' ? [['pf', { ...base, perfect: true }]] : [],
    lv === 'all'
      ? [
          ['lw', { ...base, level: -10 }],
          ['lt', { ...base, level: 10 }]
        ]
      : []
  ); // zusätzliche Fassungen der Defense
  /* Erst 200 Läufe für alle Paarungen als Zwischenstand, dann der Rest. Defense für Defense, damit früh alle Plays vergleichbar sind. */
  const N1 = Math.min(200, ana.n),
    part = (from, to) => V.forEach((_, v) => D.forEach((_, j) => P.forEach((_, i) => jobs.push([i, j + v * nD, from, to]))));
  part(0, N1);
  if (ana.n > N1) part(N1, ana.n);
  const res = {
    P: P.map(p => ({ id: p.id, name: p.name })),
    D: D.map(d => ({ id: d.id, name: d.name })),
    m: P.map(() => []),
    sit: { ...st.sit },
    react: clone(st.react),
    flaw: fl,
    qfl: st.qfl,
    lvl: lv,
    moves: st.moves,
    n: ana.n
  };
  ana.running = true;
  ana.touched = false;
  ana.cell = null;
  ana.pos = null;
  folds.aset = false;
  ana.selOpen = false;
  ana.prog = {
    res,
    t0: performance.now(),
    done: 0,
    n1: 0,
    cells: P.length * D.length * V.length,
    total: P.length * D.length * V.length * ana.n + nF * nD * V.length * (FAVN - ana.n)
  };
  renderAna();
  let liveT = 0;
  const ctx = {
    P: P.map(p => ({ ...strip(p), moves: st.moves })),
    D: V.flatMap(v => D.map(d => ({ ...reactTo(strip(d)), ...v[1] }))),
    sit: st.sit,
    team: st.team,
    n: ana.n
  };
  const add = (j, a) => {
    const key = j[0] + ',' + j[1],
      T = j[1] < nD ? res.m[j[0]] : (res.x = res.x || {}),
      k = j[1] < nD ? j[1] : key,
      o = T[k];
    T[k] = !o ? a : j[2] ? E.addTo(o, a) : E.addTo(a, o);
    ana.prog.done += j[3] - j[2];
    ana.prog.n1 += j[2] ? 0 : 1;
  };
  const live = () => {
    if (performance.now() - liveT > 250) {
      liveT = performance.now();
      drawLive();
    }
  };
  const finish = () => {
    ana.prog = null;
    if (res.x)
      res.m.forEach((r, i) =>
        r.forEach((q, k) =>
          V.forEach((v, n) => {
            if (n) q[v[0]] = res.x[[i, k + n * nD]];
          })
        )
      );
    delete res.x;
    ana.running = false;
    ana.res = res;
    ana.stale = ana.touched;
    if (tab === 'ana') renderAna();
    else toast('Analyse fertig.');
  };
  /* Zweite Stufe: nur die Favoriten mit weiteren Läufen. Die erste Stufe bleibt als Kopie für Summen über alle Plays, sonst zählten die Favoriten mehrfach. */
  const refine = () => {
    const F = favs(res, nF),
      keep = [clone(res.m), res.x && clone(res.x), ana.prog.done],
      J = [];
    res.b = {};
    F.forEach(i => (res.b[i] = keep[0][i]));
    res.fav = F.length;
    res.nFav = FAVN;
    ana.prog.fav = F.length;
    ana.prog.total = ana.prog.done + F.length * nD * V.length * (FAVN - ana.n);
    drawLive();
    V.forEach((_, v) => F.forEach(i => D.forEach((_, j) => J.push([i, j + v * nD, ana.n, FAVN]))));
    if (!J.length) return finish();
    cancelRun = runBatch(
      J,
      ctx,
      (j, a, left) => {
        add(j, a);
        if (left) live();
        else finish();
      },
      () => {
        res.m = clone(keep[0]);
        res.x = keep[1] && clone(keep[1]);
        ana.prog.done = keep[2];
      }
    );
  };
  cancelRun = runBatch(
    jobs,
    ctx,
    (j, a, left) => {
      add(j, a);
      if (left) live();
      else if (nF) refine();
      else finish();
    },
    () => {
      res.m = P.map(() => []);
      delete res.x;
      ana.prog.done = ana.prog.n1 = 0;
    }
  );
}
const wOf = R =>
  R.D.map(d => {
    const x = st.defenses.find(q => q.id === d.id);
    return x ? eff(x).weight : 1;
  });
/* Einordnung: Allrounder / Nische / solide / schwach. Vergleich je Defense gegen den Schnitt aller Plays. */
function classify(R) {
  const f = MET.pts[1],
    w = wOf(R),
    sw = w.reduce((a, b) => a + b, 0) || 1;
  const ill = i => R.m[i][0].illegal > 0,
    L = R.P.map((_, i) => i).filter(i => !ill(i)),
    nL = L.length || 1; // verbotene Läufe zählen nicht in den Schnitt
  const cm = R.D.map((_, j) => L.reduce((s, i) => s + f(R.m[i][j]), 0) / nL),
    cs = R.D.map((_, j) => Math.sqrt(L.reduce((s, i) => s + (f(R.m[i][j]) - cm[j]) ** 2, 0) / nL) || 1);
  const rows = R.P.map((p, i) => {
    const dv = R.D.map((_, j) => f(R.m[i][j]) - cm[j]),
      z = dv.map((v, j) => v / cs[j]),
      tot = dv.reduce((s, v, j) => s + v * w[j], 0) / sw;
    return { p, i, dv, z, tot, abs: R.D.reduce((s, _, j) => s + f(R.m[i][j]) * w[j], 0) / sw };
  });
  const sp = Math.sqrt(rows.filter(r => !ill(r.i)).reduce((s, r) => s + r.tot * r.tot, 0) / nL) || 1,
    few = nL < 4;
  rows.forEach(r => {
    const act = r.z.map((z, j) => (w[j] > 0 ? j : -1)).filter(j => j >= 0),
      good = act.filter(j => r.z[j] > 0.8),
      bad = act.filter(j => r.z[j] < -0.8),
      pos = act.filter(j => r.z[j] > 0).length / (act.length || 1);
    r.good = good.sort((a, b) => r.z[b] - r.z[a]);
    r.bad = bad.sort((a, b) => r.z[a] - r.z[b]);
    r.cat = ill(r.i)
      ? 'Nicht erlaubt'
      : few
        ? '–'
        : r.tot > 0.35 * sp && pos >= 0.7 && bad.length <= act.length * 0.15
          ? 'Allrounder'
          : good.length && (bad.length || r.tot < 0.35 * sp)
            ? 'Nische'
            : r.tot > 0.35 * sp
              ? 'Stark'
              : r.tot < -0.5 * sp
                ? 'Schwach'
                : 'Solide';
  });
  return rows.sort((a, b) => b.abs - a.abs);
}
function mix(a, b, u) {
  const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)),
    x = h(a),
    y = h(b);
  return x.map((v, i) => Math.round(v + (y[i] - v) * u));
}
function cellStyle(v, mid, span, dir) {
  const u = E.clamp(((v - mid) / (span || 1)) * dir, -1, 1),
    c = mix(C.mid, u < 0 ? C.neg : C.pos, Math.abs(u) * 0.85);
  const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return `background:rgb(${c});color:${l < 150 ? '#fff' : '#0d1310'}`;
}
/* Einordnungen: Farbe und Kurzbeschreibung */
const CAT = {
  Allrounder: ['var(--ok)', 'Gegen fast alles überdurchschnittlich'],
  Stark: ['var(--pos)', 'Insgesamt gut, mit einzelnen Schwächen'],
  Nische: ['var(--acc)', 'Nur gegen bestimmte Defenses gezielt callen'],
  Schwach: ['var(--bad)', 'Insgesamt unter dem Schnitt'],
  Solide: ['var(--mut)', 'Durchschnitt'],
  'Nicht erlaubt': ['var(--mut)', 'Lauf in der No-Run-Zone']
};
/* Fortschritt und Zwischenstand. Verglichen wird nur, was schon alle Plays gegen dieselben Defenses gespielt haben. */
/* Restzeit erst zeigen, wenn genug gerechnet ist, um sie zu schätzen */
const restT = g => {
  const e = (performance.now() - g.t0) / 1000,
    s = g.done ? (e * (g.total - g.done)) / g.done : 0;
  return e < 3 || g.done < g.total * 0.01
    ? ''
    : s < 50
      ? `noch etwa ${Math.max(5, Math.ceil(s / 10) * 10)} s`
      : `noch etwa ${Math.round(s / 60) || 1} min`;
};
function liveHTML() {
  const g = ana.prog,
    R = g.res,
    nD = R.D.length,
    cols = R.D.map((_, j) => j).filter(j => R.m.every(r => r[j])),
    pct = Math.floor((g.done / g.total) * 100);
  const L = cols.length
    ? R.P.map((p, i) => {
        const q = cols.map(j => R.m[i][j]),
          n = q.reduce((s, a) => s + a.n, 0);
        return {
          p,
          ill: q[0].illegal,
          s: q.reduce((s, a) => s + a.succ, 0) / n,
          y: q.reduce((s, a) => s + a.yards, 0) / n,
          v: q.reduce((s, a) => s + a.pts, 0) / n
        };
      })
        .filter(r => !r.ill)
        .sort((a, b) => b.v - a.v)
        .slice(0, 6)
    : [];
  return `<div class="pgr"><b>${pct} %</b><progress id="pg" max="${g.total}" value="${g.done}"></progress><button id="aX">Abbrechen</button></div><p class="mut rest">${restT(g)}</p><h3>${cols.length ? (cols.length < nD ? `Zwischenstand nach ${cols.length} von ${nD} Defenses` : g.n1 < g.cells ? 'Matrix steht, Vergleich läuft noch' : g.fav ? `Matrix steht, jetzt die ${g.fav} Favoriten genauer` : 'Zwischenstand gegen alle Defenses, wird genauer') : 'Erste Ergebnisse kommen gleich'}</h3>${cols.length ? '<p class="mut" style="margin:-4px 0 8px">Die besten sechs nach Punktwert, die Reihenfolge kann sich noch ändern</p>' : ''}${L.map((r, k) => `<div class="lv"><i>${k + 1}</i><span>${esc(r.p.name)}</span><em>${pc(r.s)} Erfolg, ${nf(r.y)} yd</em><u style="width:${Math.round(E.clamp(r.s, 0, 1) * 100)}%"></u></div>`).join('')}`;
}
function drawLive() {
  const e = $('#live');
  if (!e || !ana.running) return;
  e.innerHTML = liveHTML();
  $('#aX').onclick = () => {
    cancelRun && cancelRun();
    ana.running = false;
    ana.prog = null;
    renderAna();
  };
}
function renderAna() {
  const R = ana.running ? null : ana.res,
    { P, D } = act(),
    inl = 'margin:0;display:inline-flex;gap:5px;align-items:center';
  const Si = E.situation(st.sit),
    short = [
      `${st.sit.try ? 'Try' : st.sit.down + '. Down'}, ${Si.need} yd`,
      ana.fav ? 'Schnell' : `${ana.n}×`,
      st.lvl.a === 'all' ? 'alle Niveaus' : LV[st.lvl.a][0]
    ].join(', ');
  let h = `<div class="pagec ana"><div class="card top"><div class="run">${ana.running ? '<div id="live"></div>' : `<button class="pri" id="aGo">${P.length} Plays gegen ${D.length} Defenses simulieren</button>`}</div>
   ${
     ana.running
       ? ''
       : `<details class="fold" data-f="aset" ${('aset' in folds ? folds.aset : !R) ? 'open' : ''}><summary><span>Einstellungen</span><em>${esc(short)}</em></summary><div class="aform"><div class="bar">${sitHTML()}<label style="${inl}" title="Schnell: 200 Läufe je Duell, die Favoriten danach 1000">Läufe je Duell <select id="aN">${[
           ['fav', 'Schnell'],
           [200, '200'],
           [1000, '1000']
         ]
           .map(o => opt(o[0], o[1], ana.fav ? 'fav' : ana.n))
           .join(
             ''
           )}</select></label></div>${lvlHTML(true)}${flawHTML(true)}${qflHTML()}${movHTML()}${P.some(hasBack2) ? reactHTML() : ''}</div></details>
   <details class="fold" id="asel" ${ana.selOpen ? 'open' : ''}><summary><span>Plays und Defenses auswählen</span><em id="aSelN">${P.length} von ${st.plays.length}, ${D.length} von ${st.defenses.length}</em></summary><div class="checks"><h3>Plays</h3><div class="btns"><button data-all="1">Alle</button><button data-all="0">Keine</button><button data-all="own">Nur eigene</button><button data-all="ok">Nur geprüfte</button></div>${st.plays.map(p => `<label><input type="checkbox" data-o="${esc(p.id)}" ${st.offOut[p.id] ? '' : 'checked'}><span>${esc(p.name)}</span></label>`).join('')}<h3>Defenses</h3>${st.defenses.map(p => `<label><input type="checkbox" data-d="${esc(p.id)}" ${st.defOut[p.id] ? '' : 'checked'}><span>${esc(p.name)}</span></label>`).join('')}</div></details>${scHTML()}`
   }</div>${ana.running ? '' : `<div class="seg dcs" role="group" aria-label="Blick"><button data-dc="0" class="${dcOn ? '' : 'on'}" aria-pressed="${!dcOn}">Offense-Blick</button><button data-dc="1" class="${dcOn ? 'on' : ''}" aria-pressed="${dcOn}">Defense-Blick</button></div>`}`;
  if (!R)
    h += ana.running
      ? ''
      : `<p class="mut">Hier läuft jedes Play mehrfach gegen jede Defense. Danach siehst du, welche Plays überall funktionieren, welche nur in einer Nische und welche du streichen kannst.</p>`;
  else if (dcOn) {
    if (!okX(R, ana.metric)) ana.metric = 'succ';
    h += dcHTML(R);
  } else {
    if (ana.cell && ana.cell[0] < 0) ana.cell = null;
    if (!okX(R, ana.metric)) ana.metric = 'succ';
    const [mn, mf, fm, dir] = MET[ana.metric],
      w = wOf(R),
      sw = w.reduce((a, b) => a + b, 0) || 1,
      rows = classify(R),
      avg = i =>
        R.D.reduce((s, _, j) => {
          const v = mf(R.m[i][j]);
          return s + (Number.isFinite(v) ? v : 0) * w[j];
        }, 0) / sw;
    const vals = R.m
        .flat()
        .filter(a => !a.illegal)
        .map(mf)
        .filter(Number.isFinite),
      mid = vals.reduce((a, b) => a + b, 0) / (vals.length || 1),
      span = Math.max(...vals.map(v => Math.abs(v - mid)), 1e-6) * 0.8;
    const sj = ana.sort != null && ana.sort < R.D.length ? ana.sort : -1,
      sv = i => {
        const v = sj < 0 ? avg(i) : mf(R.m[i][sj]);
        return Number.isFinite(v) ? v * dir : -1e9;
      };
    const order = sj < 0 && ana.metric === 'pts' ? rows : rows.slice().sort((a, b) => sv(b.i) - sv(a.i));
    const S = E.situation(R.sit),
      of = c => rows.filter(r => r.cat === c);
    if (ana.cat && !of(ana.cat).length) ana.cat = '';
    if (ana.stale)
      h += `<div class="warn">Plays, Kader oder Situation haben sich seit dieser Analyse geändert. Für aktuelle Werte neu simulieren.</div>`;
    const pw = r => MET.pts[2](r.abs),
      full = c => {
        const l = of(c).map(
          r =>
            `<b>${esc(r.p.name)}</b> <span class="pw">${pw(r)}</span>${
              c === 'Nische' && r.good.length
                ? ` <span class="mut">gut gegen ${r.good
                    .slice(0, 2)
                    .map(j => esc(R.D[j].name))
                    .join(', ')}</span>`
                : ''
            }`
        );
        return l.length
          ? `<h3><i class="dot" style="background:${CAT[c][0]}"></i>${c}</h3><p class="mut" style="margin:0">${CAT[c][1]}</p><p style="margin:4px 0">${l.join('<br>')}</p>`
          : '';
      },
      few = R.P.length < 4;
    h += `<section id="asum"><h2>${R.sit.try ? 'Try' : R.sit.down + '. Down'}, ${S.need} yd ${S.need === S.goal ? 'zur Endzone' : 'zum First Down'}</h2>${few ? '' : '<p class="mut" style="margin:-4px 2px 8px">Einordnung nach Punktwert, im Vergleich zu deinen anderen Plays</p>'}${
      few
        ? '<p>Für eine Einordnung mindestens vier Plays vergleichen.</p>'
        : `<div class="cats">${['Allrounder', 'Stark', 'Nische', 'Schwach']
            .map(c => {
              const l = of(c);
              return `<button data-cat="${c}" class="${ana.cat === c ? 'sel' : ''}" style="--c:${CAT[c][0]}" aria-pressed="${ana.cat === c}" ${l.length ? '' : 'disabled'}><b>${l.length}</b><strong>${c}</strong><small>${
                l.length
                  ? l
                      .slice(0, 3)
                      .map(r => `${esc(r.p.name)} ${pw(r)}`)
                      .join(', ') + (l.length > 3 ? ` und ${l.length - 3} weitere` : '')
                  : 'kein Play'
              }</small></button>`;
            })
            .join('')}</div>${
            of('Solide').length || of('Nicht erlaubt').length
              ? `<p class="mut" style="margin:8px 2px">Dazu ${[
                  ['Solide', 'solide'],
                  ['Nicht erlaubt', 'in dieser Situation nicht erlaubt']
                ]
                  .filter(c => of(c[0]).length)
                  .map(c => `${of(c[0]).length} ${c[1]}`)
                  .join(', ')}. Tippe eine Kachel an, um die Matrix danach zu filtern.</p>`
              : ''
          }`
    }${few ? '' : fold('acl', 'Alle Plays nach Einordnung', 'nach Punktwert', Object.keys(CAT).map(full).join(''))}${R.lvl === 'all' && !few ? fold('ahold', 'Plays über alle Gegnerniveaus', '', holdHTML(R)) : ''}</section>`;
    h += `<div class="split${ana.cell ? '' : ' one'}"><div><div class="card">${fold(
      'aflt',
      'Filter und Kennzahl',
      esc([mn, ana.cat, ana.q && `„${ana.q}“`].filter(Boolean).join(', ')),
      `<div class="flt"><label>Kennzahl<select id="aM">${Object.keys(MET)
        .filter(k => okX(R, k))
        .sort((a, b) => !!isX(a) - !!isX(b))
        .map(k => opt(k, MET[k][0], ana.metric))
        .join(
          ''
        )}</select></label><label>Einordnung nach Punktwert<select id="acat">${opt('', 'alle Einordnungen', ana.cat || '')}${[...new Set(rows.map(r => r.cat))].map(c => opt(c, `${c} (${of(c).length})`, ana.cat || '')).join('')}</select></label><label>Play<input type="search" id="aq" placeholder="Play suchen" value="${esc(ana.q || '')}"></label><button id="aC">Als CSV speichern</button></div>`
    )}<div class="scroll big"><table class="hm"><tr><th class="l">Play</th><th>Einordnung<br><small>nach Punktwert</small></th><th><button data-so2="-1" class="${sj < 0 ? 'on' : ''}">Gesamt</button></th>${R.D.map((d, j) => `<th><button data-so2="${j}" class="${sj === j ? 'on' : ''}" title="Danach sortieren">${esc(d.name)}</button></th>`).join('')}</tr>
    ${order
      .map(
        r =>
          `<tr data-rn="${r.i}" data-rc="${esc(r.cat)}"><td class="l"><button data-row="${r.i}">${esc(r.p.name)}</button><small><i class="dot" style="background:${(CAT[r.cat] || CAT.Solide)[0]}"></i>${r.cat} <span class="pw">${pw(r)}</span></small></td><td style="text-align:center"><span class="chip"><i class="dot" style="background:${(CAT[r.cat] || CAT.Solide)[0]}"></i>${r.cat} <span class="pw">${pw(r)}</span></span></td><td style="text-align:center;font-weight:600">${fm(avg(r.i))}</td>${R.D.map(
            (_, j) => {
              const v = mf(R.m[r.i][j]);
              return `<td class="c${ana.cell && ana.cell[0] === r.i && ana.cell[1] === j ? ' on' : ''}" tabindex="0" data-c="${r.i},${j}" style="${Number.isFinite(v) ? cellStyle(v, mid, span, dir) : ''}">${fm(v)}</td>`;
            }
          ).join('')}</tr>`
      )
      .join('')}
    <tr><td class="l mut">Häufigkeit beim Gegner<br><button id="wL" title="Häufigkeiten aus den Einstellungen der Defenses für ${LN[E.lageOf(E.situation(R.sit || st.sit))]} übernehmen">nach Lage</button></td><td></td><td></td>${R.D.map((d, j) => `<td style="text-align:center"><input type="number" min="0" max="20" step="1" data-w="${esc(d.id)}" value="${w[j]}" aria-label="Häufigkeit ${esc(d.name)}"></td>`).join('')}</tr></table></div><div class="legend"><span>schlechter</span><i></i><span>besser als der Schnitt (${fm(mid)})</span></div><p class="mut">${R.react.m !== 'auto' ? `Reaktion auf zwei im Backfield: ${RN.find(a => a[0] === R.react.m)[1]}. ` : ''}${R.lvl === 'all' ? 'Die Matrix gilt für Gegner auf Augenhöhe, unter „Kennzahl“ stehen zusätzlich die Werte gegen ein Topteam. ' : R.lvl && R.lvl !== 'even' ? `Gegnerniveau: ${LV[R.lvl][0]}. ` : ''}${R.moves ? '' : 'Ohne Moves der Receiver gerechnet. '}${R.qfl === 'perf' ? 'Offense perfekt ausgeführt: keine QB-Fehler, präzise Würfe, keine Drops. ' : ''}${R.flaw === 'perf' ? 'Defense ohne Fehler gerechnet. ' : R.flaw === 'both' ? `Unter „Kennzahl“ stehen zusätzlich der Erfolg gegen die fehlerfreie Defense und der Vorteil durch Fehler (Unschärfe je Zelle etwa ±${Math.round(98 * Math.sqrt(2 / R.n))} Punkte, „Gesamt“ ist genauer). ` : ''}Zelle antippen für Details, Spaltenkopf zum Sortieren. Unschärfe der Erfolgsquote: etwa ±${Math.round(98 / Math.sqrt(R.n))} Prozentpunkte je Zelle${R.fav ? `, bei den ${R.fav} Favoriten ±${Math.round(98 / Math.sqrt(R.nFav))}` : ''}.</p>${fold('ahow', 'So liest du die Matrix', '', '<p class="mut">Hat ein Play mehrere Calls, laufen sie reihum: Die Zelle zeigt den Schnitt, die Details jeden Call einzeln. Die Einordnung richtet sich immer nach dem Punktwert, nicht nach der gerade gewählten Kennzahl. Die Häufigkeit gewichtet „Gesamt“ und die Einordnung nach dem, was euer Gegner spielt.</p>')}</div>
    <div class="card">${fold(
      'abest',
      'Bestes Play gegen jede Defense',
      '',
      `<table class="t"><tr><th>Defense</th><th style="text-align:left">Beste Antworten (nach Punktwert)</th><th style="text-align:left">Eher meiden</th></tr>${R.D.map(
        (d, j) => {
          const o = R.P.map((p, i) => [p.name, MET.pts[1](R.m[i][j])]).sort((a, b) => b[1] - a[1]);
          return `<tr><td>${esc(d.name)}</td><td style="text-align:left">${o
            .slice(0, 3)
            .map(x => esc(x[0]))
            .join(', ')}</td><td style="text-align:left">${
            o.length > 4
              ? o
                  .slice(-2)
                  .reverse()
                  .map(x => esc(x[0]))
                  .join(', ')
              : '–'
          }</td></tr>`;
        }
      ).join('')}</table>`
    )}</div></div>${ana.cell ? `<div class="card" id="det">${detail(R, rows)}</div>` : ''}</div>`;
  }
  main.innerHTML = h + '</div>';
  if (ana.running) return drawLive();
  bindSit(() => renderAna());
  bindSc();
  $$('[data-dc]').forEach(
    b =>
      (b.onclick = () => {
        dcOn = b.dataset.dc === '1';
        try {
          localStorage.setItem('flagdc', dcOn ? '1' : '0');
        } catch (e) {}
        if (ana.cell && (ana.cell[0] < 0 || ana.cell[1] < 0)) ana.cell = null;
        const y = $('.pagec').scrollTop;
        renderAna();
        $('.pagec').scrollTop = y;
      })
  );
  $('#lvl').onchange = e => {
    st.lvl.a = e.target.value;
    save();
    const p = anaPos();
    renderAna();
    anaTo(p);
  };
  $('#flw').onchange = e => {
    st.flaw.a = e.target.value;
    save();
    const p = anaPos();
    renderAna();
    anaTo(p);
  };
  $('#qfl').onchange = e => {
    st.qfl = e.target.value;
    save();
    const p = anaPos();
    renderAna();
    anaTo(p);
  };
  $('#mvs').onchange = e => {
    st.moves = e.target.value === '1';
    save();
    const p = anaPos();
    renderAna();
    anaTo(p);
  };
  $('#asel').ontoggle = e => (ana.selOpen = e.target.open);
  $$('[data-all]').forEach(
    b =>
      (b.onclick = () => {
        const v = b.dataset.all;
        st.offOut = {};
        st.plays.forEach(p => {
          if (v === '0' || (v === 'own' && Defaults.plays.some(q => q.id === p.id)) || (v === 'ok' && open1(p))) st.offOut[p.id] = 1;
        });
        save(false);
        const y = $('.pagec').scrollTop;
        renderAna();
        $('.pagec').scrollTop = y;
      })
  );
  $('#aN').onchange = e => {
    ana.n = (ana.fav = e.target.value === 'fav') ? 200 : +e.target.value;
  };
  if ($('#aGo')) $('#aGo').onclick = startAna;
  $$('[data-o],[data-d]').forEach(
    c =>
      (c.onchange = () => {
        const k = c.dataset.o ? 'offOut' : 'defOut',
          id = c.dataset.o || c.dataset.d;
        if (c.checked) delete st[k][id];
        else st[k][id] = 1;
        save(false);
        const a = act(),
          b = $('#aGo');
        if (b) b.textContent = `${a.P.length} Plays gegen ${a.D.length} Defenses simulieren`;
        $('#aSelN').textContent = `${a.P.length} von ${st.plays.length}, ${a.D.length} von ${st.defenses.length}`;
      })
  );
  if (!R) return;
  if (dcOn) return bindDC(R);
  $$('[data-cat]').forEach(
    b =>
      (b.onclick = () => {
        ana.cat = ana.cat === b.dataset.cat ? '' : b.dataset.cat;
        keep();
        if (ana.cat && phone()) $('.split').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
      })
  );
  const keep = () => {
      const p = anaPos();
      renderAna();
      anaTo(p);
    },
    narrow = innerWidth <= 1050,
    open = c => {
      ana.back = anaPos();
      ana.cell = c;
      keep();
      if (narrow) $('#det').scrollIntoView();
    };
  const flt = () =>
    $$('[data-rn]').forEach(t => (t.hidden = !(hits(R.P[+t.dataset.rn], ana.q || '') && (!ana.cat || t.dataset.rc === ana.cat))));
  flt();
  $('#aq').oninput = e => {
    ana.q = e.target.value;
    flt();
  };
  $('#acat').onchange = e => {
    ana.cat = e.target.value;
    keep();
  };
  $$('[data-so2]').forEach(
    b =>
      (b.onclick = () => {
        ana.sort = +b.dataset.so2;
        keep();
      })
  );
  $('#aM').onchange = e => {
    ana.metric = e.target.value;
    keep();
  };
  if ($('#wL'))
    $('#wL').onclick = () => {
      const l = E.lageOf(E.situation(R.sit || st.sit)),
        L = st.defenses.filter(d => R.D.some(q => q.id === d.id)),
        was = L.map(d => eff(d).weight);
      L.forEach(d => setW(d, E.callW(eff(d), l)));
      keep();
      toast(`Häufigkeit für ${LN[l]} übernommen.`, 'Rückgängig', () => {
        L.forEach((d, i) => setW(d, was[i]));
        keep();
      });
    };
  $$('[data-w]').forEach(
    i =>
      (i.onchange = () => {
        const d = st.defenses.find(q => q.id === i.dataset.w);
        if (d) setW(d, E.clamp(+i.value || 0, 0, 20));
        keep();
      })
  );
  bindCells(R, open);
  $$('[data-row]').forEach(b => (b.onclick = () => open([+b.dataset.row, -1])));
  if ($('#dEd'))
    $('#dEd').onclick = () => {
      const id = R.P[ana.cell[0]].id;
      if (!st.plays.some(q => q.id === id)) return toast('Dieses Play gibt es nicht mehr.');
      sel.off = id;
      go('off');
    };
  $('#aC').onclick = () => {
    const q = s =>
        '"' +
        String(s)
          .replace(/^[=+\-@]/, "'$&")
          .replace(/"/g, '""') +
        '"',
      L = [
        [
          'Play',
          'Defense',
          'n',
          'Erfolg',
          'Punktwert',
          'Yards',
          'Completion',
          'BigPlay',
          'TD',
          'INT',
          'Sack',
          'Unschaerfe Erfolg',
          'Unschaerfe Yards'
        ].join(';')
      ];
    R.P.forEach((p, i) =>
      R.D.forEach((d, j) => {
        const a = R.m[i][j];
        L.push(
          [
            q(p.name),
            q(d.name),
            a.n,
            ...['succ', 'pts', 'yards', 'comp', 'big', 'td', 'int', 'sack'].map(k => nf(MET[k][1](a), 3)),
            nf(E.ciP(a), 3),
            nf(E.ciY(a), 2)
          ].join(';')
        );
      })
    );
    download('flaglab-analyse.csv', '\ufeff' + L.join('\r\n'), 'text/csv');
  };
  const dv = $('#det');
  if (ana.cell && ana.cell[1] >= 0) bindWatch(dv, R.P[ana.cell[0]].id, R.D[ana.cell[1]].id, R);
  drawMap(R);
}
const WHY = {
  pen: 'Strafe: Abschirmen',
  pitch: 'Rückwärtspass verloren oder abgefangen',
  sack: 'Sack / Passzeit',
  throwaway: 'Ball weggeworfen',
  pbu: 'Pass verteidigt',
  lane: 'in der Wurflinie abgefangen oder abgewehrt',
  drop: 'Drop',
  norun: 'Pass nicht über die Line of Scrimmage',
  overthrow: 'ungenauer Wurf',
  oob: 'im Aus',
  int: 'Interception'
};
function combine(L) {
  const o = E.emptyAgg();
  o.M = { n: 0, y: 0, cn: 0, cy: 0 };
  for (const a of L) {
    for (const k in o.M) o.M[k] += a.M[k];
    for (const k in a.call) {
      const c = o.call[k] || (o.call[k] = { n: 0, s: 0, y: 0, p: 0, cover0: 0, cover1: 0, one0: 0, one1: 0, two0: 0, two1: 0 });
      for (const i in c) c[i] += a.call[k][i];
    }
    for (const k of [
      'n',
      'p2',
      'succ',
      'yards',
      'y2',
      'td',
      'fd',
      'int',
      'sack',
      'inc',
      'comp',
      'big',
      'att',
      'pts',
      'press',
      'tt',
      'runN',
      'runY',
      'runS',
      'passN',
      'passY',
      'passS',
      'lost',
      'skip',
      'pen',
      'bust',
      'bustY',
      'bustS',
      'bMan',
      'bZone',
      'mvN',
      'mvB',
      'dmN',
      'dmB',
      'dmT'
    ])
      o[k] += a[k];
    for (const k in a.why) o.why[k] = (o.why[k] || 0) + a.why[k];
    for (const i in a.tgt) {
      const t = o.tgt[i] || (o.tgt[i] = { n: 0, c: 0, y: 0, open: 0, int: 0, succ: 0 });
      for (const k in t) t[k] += a.tgt[i][k];
    }
    for (const i in a.dfd) {
      const t = o.dfd[i] || (o.dfd[i] = { n: 0, c: 0, y: 0, int: 0, succ: 0 });
      for (const k in t) t[k] += a.dfd[i][k];
    }
    o.pointsMap = o.pointsMap.concat(a.pointsMap.slice(0, 60));
    o.ok = o.ok.concat(a.ok);
  }
  return o;
}
/* Plays, die auf jedem Niveau über dem Schnitt aller Plays liegen */
function holdHTML(R) {
  const w = wOf(R),
    sw = w.reduce((a, b) => a + b, 0) || 1,
    ok = R.P.map((_, i) => i).filter(i => !R.m[i][0].illegal),
    v = (i, k) =>
      R.m[i].reduce((s, q, j) => {
        const a = k ? q[k] : q;
        return s + (a.pts / a.n) * w[j];
      }, 0) / sw,
    T = ['lw', '', 'lt'].map(k => {
      const x = ok.map(i => v(i, k)),
        m = x.reduce((a, b) => a + b, 0) / (x.length || 1);
      return x.map(y => y - m);
    });
  const pick = f => ok.filter((_, n) => f(T[0][n], T[1][n], T[2][n])),
    nm = L =>
      L.length
        ? L.slice()
            .sort((a, b) => v(b, 'lt') - v(a, 'lt'))
            .map(i => `<b>${esc(R.P[i].name)}</b>`)
            .join(', ')
        : 'keine';
  const A = pick((a, b, c) => a > 0 && b > 0 && c > 0),
    B = pick((a, b, c) => a > 0 && c <= 0);
  return `<h3>Hält auf jedem Niveau</h3><p class="mut" style="margin:0">Gegen schwächere, gleich starke und bessere Gegner über dem Schnitt aller Plays, bestes gegen Topteams zuerst</p><p style="margin:4px 0">${nm(A)}</p><h3>Lebt von schwächeren Gegnern</h3><p class="mut" style="margin:0">Gegen schwächere über dem Schnitt, gegen Topteams nicht</p><p style="margin:4px 0">${nm(B)}</p>`;
}
function detail(R, rows) {
  const [i, j] = ana.cell,
    all = j < 0,
    a = all ? combine(R.m[i]) : R.m[i][j],
    r = rows.find(q => q.i === i),
    fails = Object.entries(a.why)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 4);
  const tt = Object.entries(a.tgt)
    .filter(t => t[1].n > a.att * 0.08)
    .sort((x, y) => y[1].y / y[1].n - x[1].y / x[1].n)[0];
  let txt = '';
  if (all)
    txt =
      (r.good.length ? `<p><b>Stark gegen:</b> ${r.good.map(k => esc(R.D[k].name)).join(', ')}</p>` : '') +
        (r.bad.length ? `<p><b>Schwach gegen:</b> ${r.bad.map(k => esc(R.D[k].name)).join(', ')}</p>` : '') ||
      '<p>Keine deutlichen Ausschläge gegen einzelne Defenses.</p>';
  if (tt)
    txt += `<p>Ergiebigstes Ziel ist <b>${tt[0]}</b> mit ${nf(tt[1].y / tt[1].n)} yd pro Wurf. Der Ball ist im Schnitt nach ${nf(a.tt / a.att)} s raus, ${pc(a.press / a.n)} der Plays laufen unter Druck.</p>`;
  return `<div class="btns" style="margin-top:0"><button id="dBack">‹ Zur Matrix</button><button id="dEd">Play bearbeiten</button></div><h2>${esc(R.P[i].name)}</h2><p class="mut" style="margin:0">${all ? 'gegen alle gewählten Defenses (ungewichtet)' : 'gegen ' + esc(R.D[j].name)}, ${nf(a.n, 0)} Läufe${R.flaw === 'perf' ? ', Defense fehlerfrei' : ''}${R.qfl === 'perf' ? ', Offense perfekt' : ''}</p>${statHTML(a)}${R.flaw === 'both' ? cmpHTML(a, all ? combine(R.m[i].map(q => q.pf)) : a.pf) : ''}${R.lvl === 'all' ? lvlCmp(...(all ? [combine(R.m[i].map(q => q.lw)), a, combine(R.m[i].map(q => q.lt))] : [a.lw, a, a.lt])) : ''}${callHTML(a)}${R.flaw === 'perf' ? '' : `<h3>Fehler der Defense</h3>${flawTab(a, a.M)}`}${mvHTML(a)}${modeHTML(a)}${txt}${all ? tgtTab(a) : tgtHTML(a) + dfdTab(a, R.D[j].id)}
  ${fails.length ? `<h3>Woran es scheitert</h3><table class="t">${fails.map(f => `<tr><td>${WHY[f[0]] || 'sonstiges'}</td><td>${pc(f[1] / a.n)}</td></tr>`).join('')}</table>` : ''}${a.att ? `<h3>Wohin die Würfe gehen</h3><div style="position:relative;height:420px" class="cv"><canvas id="mp"></canvas></div><div class="legend"><span style="color:var(--pos)">●</span>Catch <span style="color:var(--mut)">○</span>Incomplete <span style="color:var(--neg)">✕</span>Interception</div>` : ''}`;
}
function drawMap(R) {
  const b = $('#dBack');
  if (b) b.onclick = anaBack;
  const c = $('#mp');
  if (!c) {
    F = null;
    return;
  }
  const [i, j] = ana.cell,
    a =
      i < 0
        ? combine(
            R.m
              .map((r, x) => (R.b && R.b[x]) || r)
              .filter((r, x) => !r[j].illegal && pwOf(R.P[x].id) > 0)
              .map(r => r[j])
          )
        : j < 0
          ? combine(R.m[i])
          : R.m[i][j],
    f = (F = new Field(c)),
    p = i < 0 ? null : st.plays.find(q => q.id === R.P[i].id);
  f.S = E.situation(R.sit);
  f.redraw = () => {
    f.fit();
    f.grid();
    if (p) f.play(p, { a: 0.35 });
    const g = f.g;
    for (const [x, y, t] of a.pointsMap) {
      const X = f.X(x),
        Y = f.Y(y);
      g.lineWidth = 1.6;
      g.beginPath();
      if (t === 1) {
        g.globalAlpha = 0.55;
        g.fillStyle = C.pos;
        g.arc(X, Y, 4, 0, 7);
        g.fill();
      } else if (t === 0) {
        g.globalAlpha = 0.6;
        g.strokeStyle = C.inc;
        g.arc(X, Y, 3.5, 0, 7);
        g.stroke();
      } else {
        g.globalAlpha = 1;
        g.strokeStyle = C.neg;
        g.lineWidth = 2.5;
        g.moveTo(X - 4, Y - 4);
        g.lineTo(X + 4, Y + 4);
        g.moveTo(X + 4, Y - 4);
        g.lineTo(X - 4, Y + 4);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  };
  f.redraw();
}
