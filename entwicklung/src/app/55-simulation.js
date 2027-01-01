/* ---------- Simulation ---------- */
const SIMN = 1000;
let simPaint = null,
  simSeed = null,
  simSpeed = 1,
  showR = true;
const folds = {},
  SET = $('#set'),
  calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fold = (k, t, v, h) =>
  h
    ? `<details class="fold" data-f="${k}" ${(k in folds ? folds[k] : !phone() && ['tgt', 'log', 'aflt', 'abest', 'bw', 'dab'].includes(k)) ? 'open' : ''}><summary><span>${t}</span><em>${v || ''}</em></summary><div>${h}</div></details>`
    : '';
document.addEventListener(
  'toggle',
  e => {
    const k = e.target.dataset && e.target.dataset.f;
    if (k) folds[k] = e.target.open;
  },
  true
);
/* Vor dem Neufüllen Handler lösen: ein Feld mit Fokus meldet beim Entfernen sonst noch eine Änderung */
const fillSet = h => {
  $$('input,select', SET).forEach(e => (e.onchange = null));
  SET.innerHTML = h;
};
SET.onclick = e => {
  if (e.target === SET) SET.close();
};
/* Zeitlupe beim Catch: Anzeigewunsch dieses Geräts, gehört nicht zum Playbook */
let sloOn = true;
try {
  sloOn = localStorage.getItem('flagslo') !== '0';
} catch (e) {}
const slomo = () => sloOn;
/* Großes Wort fürs Ergebnis und seine Farbe */
const bigText = r =>
  r.type === 'illegal'
    ? 'NICHT ERLAUBT'
    : r.type === 'pen'
      ? 'STRAFE'
      : r.type === 'lost'
        ? 'BALL VERLOREN'
        : r.td && r.S.tryP
          ? `+${r.S.tryP} PUNKT${r.S.tryP > 1 ? 'E' : ''}`
          : r.td
            ? 'TOUCHDOWN'
            : r.type === 'int'
              ? 'INT'
              : r.safety
                ? 'SAFETY'
                : r.type === 'sack'
                  ? 'SACK'
                  : r.type === 'inc'
                    ? 'INCOMPLETE'
                    : `${Math.round(r.yards) > 0 ? '+' : Math.round(r.yards) < 0 ? '−' : ''}${Math.abs(Math.round(r.yards))} YD`;
const bigCol = r =>
  r.td || (r.type === 'gain' && r.success)
    ? 'good'
    : ['int', 'sack', 'lost', 'illegal', 'pen'].includes(r.type) || r.safety
      ? 'bad'
      : 'flat';
const subText = r =>
  r.td
    ? `${r.yards >= 0 ? '+' : ''}${nf(r.yards)} yd`
    : r.type === 'inc'
      ? WHY[r.why] || outText(r)
      : r.type === 'sack' && !r.safety && !r.clock
        ? `${nf(r.yards)} yd`
        : outText(r);
function renderSim() {
  const p = st.plays.find(q => q.id === st.pick.p) || st.plays[0],
    mixOn = st.pick.d === MIX,
    lg = E.lageOf(E.situation(st.sit)),
    pool = mixOn ? st.defenses.filter(q => !st.defOut[q.id] && E.callW(eff(q), lg) > 0) : [];
  let d = st.defenses.find(q => q.id === st.pick.d) || st.defenses[0];
  const CL = E.calls(p),
    call = CL.length > 1 && CL.some(c => c.name === st.pick.call) ? st.pick.call : '';
  st.pick = { p: p.id, d: mixOn ? MIX : d.id, call };
  if (simSeed == null) simSeed = Math.floor(Math.random() * 1e9);
  const pc0 = { ...p, call, moves: st.moves },
    rd = {
      ...(mixOn ? { pool: (pool.length ? pool : st.defenses).map(q => reactTo(eff(q))) } : reactTo(d)),
      perfect: st.flaw.s === 'perf',
      qperf: st.qfl === 'perf',
      level: LV[st.lvl.s][1]
    },
    r = E.simulate(pc0, rd, st.sit, st.team, simSeed, true),
    fr = r.frames,
    shown = (CL.find(c => c.name === r.call) || CL[0]).play;
  if (mixOn) d = st.defenses.find(q => q.id === r.defn) || d;
  const dn0 = mixOn ? 'Mix nach Lage' : d.name;
  const ctx = `${p.steps.length ? `<h3>Ballweg</h3><p class="mut">${esc(pathText(p))}</p>` : ''}<h3>Kontext</h3><p class="mut" style="white-space:pre-line">${esc(p.notes) || '–'}</p>${p.players
    .filter(q => q.note)
    .map(q => `<p class="mut"><b>${q.id}:</b> ${esc(q.note)}</p>`)
    .join('')}<h3>Defense</h3><p class="mut" style="white-space:pre-line">${esc(d.notes) || '–'}</p>${d.players
    .filter(q => q.note)
    .map(q => `<p class="mut"><b>${esc(q.label)}:</b> ${esc(q.note)}</p>`)
    .join('')}`;
  const ph = phone(),
    Si = E.situation(st.sit),
    rx = hasBack2(p) ? reactHTML() : '',
    yd = st.sit.yard,
    where = yd === 25 ? 'Mittellinie' : yd < 25 ? 'eigene ' + yd : 'gegnerische ' + (50 - yd),
    dn = st.sit.try
      ? `Try, ${st.sit.try} Punkt${st.sit.try > 1 ? 'e' : ''}`
      : ['1st', '2nd', '3rd', '4th'][st.sit.down - 1] + ' & ' + (yd >= 25 ? 'Goal' : Si.need);
  const tags = [
    mixOn && ovName() && 'Häufigkeiten: ' + ovName(),
    st.flaw.s === 'perf' && 'Defense fehlerfrei',
    st.qfl === 'perf' && 'Offense perfekt',
    st.lvl.s !== 'even' && 'Gegner: ' + LV[st.lvl.s][0],
    !st.moves && 'ohne Moves',
    call && 'Call: ' + call,
    rx && st.react.m !== 'auto' && 'Reaktion: ' + RN.find(a => a[0] === st.react.m)[1]
  ].filter(Boolean);
  fillSet(
    `<div class="grab"></div><div class="shh"><h2>Einstellungen</h2><button id="setX">Fertig</button></div>${CL.length > 1 ? `<label class="cl">Call des QB<select id="scl">${opt('', 'alle reihum', call)}${CL.map(c => opt(c.name, c.name, call)).join('')}</select></label>` : ''}<h3>Situation</h3><div class="bar">${sitHTML()}</div><h3>Offense und Defense</h3>${lvlHTML()}${flawHTML()}${qflHTML()}${movHTML()}${rx}<h3>Anzeige</h3><label class="ck"><input type="checkbox" id="sr" ${showR ? 'checked' : ''}><span>Routen und Zonen zeigen</span></label><label class="ck"><input type="checkbox" id="slo" ${slomo() ? 'checked' : ''}><span>Zeitlupe beim Catch</span></label>`
  );
  main.innerHTML = `<div class="ed simv"><div class="stage"><div class="simtop"><select id="sp" class="src" data-raw aria-hidden="true" tabindex="-1">${st.plays.map(q => opt(q.id, q.name, p.id)).join('')}</select><select id="sd" class="src" data-raw aria-hidden="true" tabindex="-1">${opt(MIX, 'Mix nach Lage', st.pick.d)}${st.defenses.map(q => opt(q.id, q.name, st.pick.d)).join('')}</select><button id="sov" class="vs" aria-label="Offense wählen: ${esc(p.name)}"><small>Offense</small><b>${esc(p.name)}</b></button><i>vs.</i><button id="sdv" class="vs vd" aria-label="Defense wählen: ${esc(dn0)}"><small>${mixOn ? 'Mix nach Lage' : 'Defense'}</small><b>${esc(d.name)}</b></button></div>
   ${tags.length ? `<div class="tags">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}<div class="cv"><canvas></canvas><div id="bn" class="${bigCol(r)}" aria-live="polite" hidden><b>${bigText(r)}</b><span id="rs">&nbsp;</span></div></div><div class="tl"><span>Einzelbeispiel</span><input type="range" id="sc" min="0" max="${Math.max(0, fr.length - 1)}" step="1" value="0" aria-label="Zeitleiste"></div>
   <button class="l3" id="l3" aria-label="Situation ${dn}, ändern"><b>${dn}</b><span id="cap">${where}</span><i id="tm"></i></button>
   <div class="ctr"><button class="pri" id="pp">Pause</button><button id="nx">Neuer Versuch</button><select id="sv" class="${ph ? 'nosg' : ''}" aria-label="Tempo">${[
     [0.25, '¼×'],
     [0.5, '½×'],
     [1, '1×'],
     [2, '2×']
   ]
     .map(a => opt(a[0], a[1], simSpeed))
     .join(
       ''
     )}</select><button id="simSet" aria-label="Einstellungen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg><span class="wd">Einstellungen</span></button></div></div>
   <div class="col prop simres"><div id="q">${statHTML(null)}</div><div id="q2"></div>${fold('log', 'Ablauf dieses Versuchs', '', `<ul class="log">${r.log.map(l => `<li data-t="${l.t}"${/^Fehler:/.test(l.m) ? ' class="bad"' : ''}><b>${nf(l.t)}s</b><span>${esc(l.m)}</span></li>`).join('')}</ul>`)}${fold('ctx', 'Kontext und Anweisungen', '', ctx)}<div class="btns"><button id="eP">Play bearbeiten</button><button id="eD">Defense bearbeiten</button></div></div></div>`;
  F = new Field($('canvas'));
  F.full = true;
  F.glow = true;
  let i = 0,
    play = fr.length > 1,
    last = 0,
    raf = 0,
    dead = false,
    camS = null,
    bnT = 0;
  const sc = $('#sc'),
    lis = $$('.log li'),
    end = () => i >= fr.length - 1.01,
    bn = $('#bn'),
    FN = s => Math.round(s / E.DT);
  /* Wurf, Ankunft und Zeitlupe rund um den Catch: reine Wiedergabe, das Ergebnis steht vorher fest */
  const iThrow = fr.findIndex(f => f.ph === 'air'),
    iArr = iThrow < 0 ? -1 : (n => (n < 0 ? fr.length - 1 : n))(fr.findIndex((f, n) => n > iThrow && f.ph !== 'air')),
    caught = iArr >= 0 && (r.type === 'int' || r.type === 'gain'),
    slow = () => (slomo() && caught && simSpeed >= 1 && !calm() && i > iArr - FN(0.25) && i < iArr + FN(0.25) ? 0.3 : 1);
  const result = on => {
    if (on === !bn.hidden) return;
    clearTimeout(bnT);
    bn.hidden = !on;
    bn.classList.remove('rest');
    $('#rs').textContent = on ? subText(r) : '\u00a0';
    if (on) bnT = setTimeout(() => bn.classList.add('rest'), 2000);
  };
  const draw = () => {
    const R = F.c.getBoundingClientRect(),
      vis = Math.max(ph ? 30 : 34, Math.min(44, R.height / (R.width / (W + 0.6))));
    if (!fr.length) {
      F.y0 = -8.5;
      F.y1 = F.y0 + vis;
      F.fit();
      F.grid();
      F.play(shown);
      F.defense(d);
      result(true);
      lis.forEach(l => l.classList.add('on'));
      return;
    }
    const fi = Math.floor(i),
      a = fr[fi],
      b = fr[Math.min(fr.length - 1, fi + 1)],
      u = i - fi,
      L = (m, n) => m + (n - m) * u,
      ball = [0, 1, 2].map(n => L(a.b[n], b.b[n])),
      cam = Math.max(0, ball[1] - vis / 2);
    camS = camS == null || !play || calm() ? cam : camS + (cam - camS) * 0.16;
    F.y0 = -8.5 + camS;
    F.y1 = F.y0 + vis;
    F.fit();
    F.grid();
    const g = F.g,
      still = calm();
    if (showR) {
      F.defense(
        r.zsh && a.t > -0.6
          ? { ...d, players: d.players.map(q => (q.zone && r.zsh[q.id] ? { ...q, zone: { ...q.zone, x: q.zone.x + r.zsh[q.id] } } : q)) }
          : d,
        { noMen: true }
      );
      F.play(shown, { noMen: true, a: a.t < 0 ? 0.95 : Math.max(0.4, 0.95 - a.t * 1.1), tx: a.t < 0 });
    }
    const at = n => ({ x: L(a.p[n][0], b.p[n][0]), y: L(a.p[n][1], b.p[n][1]) }),
      colOf = m => {
        const dd = m.side === 'd' && d.players.find(q => q.id === m.id);
        return m.side === 'o' ? COL[m.id] : dd && dd.job === 'rush' ? C.rush : DCOL;
      };
    /* Bewegungsspuren: die letzte gute Sekunde, nach hinten ausblendend */
    g.lineCap = g.lineJoin = 'round';
    const n0 = Math.max(0, fi - FN(1.1));
    r.meta.forEach((m, n) => {
      const P = [];
      for (let j = n0; j <= fi; j++) P.push({ x: fr[j].p[n][0], y: fr[j].p[n][1] });
      P.push(at(n));
      g.strokeStyle = colOf(m);
      for (let j = 1; j < P.length; j++) {
        g.globalAlpha = ((m.side === 'o' ? 0.75 : 0.4) * j) / P.length;
        g.lineWidth = ((m.side === 'o' ? 7 : 4) * j) / P.length + 1;
        g.beginPath();
        g.moveTo(F.X(P[j - 1].x), F.Y(P[j - 1].y));
        g.lineTo(F.X(P[j].x), F.Y(P[j].y));
        g.stroke();
      }
    });
    g.globalAlpha = 1;
    /* Weg des Ballträgers nach dem Catch */
    if (caught && fi > iArr && a.h) {
      const P = [];
      for (let j = iArr; j <= fi; j++) P.push({ x: fr[j].b[0], y: fr[j].b[1] });
      P.push({ x: ball[0], y: ball[1] });
      F.path(P, C.run, { w: 4, end: 'none' });
    }
    if (a.eye) {
      const n = r.meta.findIndex(m => m.id === a.eye && m.side === 'o'),
        t = at(n),
        q = { x: ball[0], y: ball[1] };
      g.strokeStyle = C.eye;
      g.globalAlpha = 0.6;
      g.setLineDash([2, 5]);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(F.X(q.x), F.Y(q.y));
      g.lineTo(F.X(t.x), F.Y(t.y));
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
    /* Ballflug: Zielpunkt, Leuchtspur mit Höhe, Schatten am Boden */
    const bp = (x, y, z, h) => {
        const H = Math.max(0, z - 1);
        return { x: F.X(x) + (h ? F.k * 0.6 : 0), y: F.Y(y) - (h ? F.k * 0.3 : 0) - H * F.k * 0.35, H };
      },
      ring = (x, y, R, al, w) => {
        g.strokeStyle = C.run;
        g.globalAlpha = al;
        g.lineWidth = w;
        g.beginPath();
        g.arc(F.X(x), F.Y(y), R, 0, 7);
        g.stroke();
        g.globalAlpha = 1;
      };
    if (a.ph === 'air' && iArr > fi) {
      const e = fr[iArr].b,
        w = still ? 0.5 : (i * E.DT * 2) % 1;
      ring(e[0], e[1], F.k * 0.9, 0.9, 2);
      if (!still) ring(e[0], e[1], F.k * (0.9 + w * 1.1), 0.6 * (1 - w), 2);
    }
    r.meta.forEach((m, n) =>
      F.man(at(n), colOf(m), m.label, { def: m.side === 'd', sel: m.side === 'o' && a.h === m.id && a.ph === 'run' })
    );
    const B = bp(ball[0], ball[1], ball[2], a.h);
    if (!a.h) {
      let s = fi;
      while (s > 0 && !fr[s - 1].h) s--;
      const P = [];
      for (let j = s; j <= fi; j++) P.push(bp(...fr[j].b));
      P.push(B);
      for (const [w, al] of [
        [9, 0.18],
        [4, 0.85]
      ]) {
        g.strokeStyle = C.trail;
        for (let j = 1; j < P.length; j++) {
          g.globalAlpha = al * (0.25 + (0.75 * j) / P.length);
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(P[j - 1].x, P[j - 1].y);
          g.lineTo(P[j].x, P[j].y);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      g.fillStyle = '#0006';
      g.beginPath();
      g.ellipse(F.X(ball[0]), F.Y(ball[1]), 6, 3.5, 0, 0, 7);
      g.fill();
    }
    g.fillStyle = C.ball;
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(B.x, B.y, 7 + B.H * 1.1, 4.8 + B.H * 0.7, -0.6, 0, 7);
    g.fill();
    g.stroke();
    if (caught && !still && i > iArr && i < iArr + FN(0.45)) {
      const w = (i - iArr) / FN(0.45);
      ring(fr[iArr].b[0], fr[iArr].b[1], F.k * (0.8 + w * 2.4), 1 - w, 4);
    }
    sc.value = fi;
    $('#tm').textContent = nf(a.t) + ' s';
    let li = null;
    lis.forEach(l => {
      const on = +l.dataset.t <= a.t + 0.01;
      l.classList.toggle('on', on);
      if (on) li = l;
    });
    const cp = $('#cap'),
      ct = li ? li.lastChild.textContent : where;
    if (cp.textContent !== ct) {
      cp.textContent = ct;
      cp.className = li && li.classList.contains('bad') ? 'er' : '';
    }
    result(end());
    $('#pp').textContent = play ? 'Pause' : end() ? 'Nochmal' : 'Abspielen';
  };
  const loop = ts => {
    if (dead) return;
    if (play) {
      i += (Math.min(0.1, (ts - (last || ts)) / 1000) / E.DT) * simSpeed * slow();
      if (i >= fr.length - 1) {
        i = fr.length - 1;
        play = false;
      }
      draw();
    }
    last = ts;
    raf = requestAnimationFrame(loop);
  };
  F.redraw = simPaint = draw;
  stopSim = () => {
    dead = true;
    simPaint = null;
    clearTimeout(bnT);
    cancelAnimationFrame(raf);
  };
  draw();
  raf = requestAnimationFrame(loop);
  const re = () => {
      const e = $('.ed'),
        y = e ? e.scrollTop : 0;
      stopSim();
      renderSim();
      if (phone()) $('.ed').scrollTop = y;
    },
    setP = id => {
      st.pick.p = id;
      st.pick.call = '';
      save(false);
      re();
    },
    setD = id => {
      st.pick.d = id;
      save(false);
      re();
    };
  $('#sov').onclick = () => overview('off', setP, p.id);
  $('#sdv').onclick = () => overview('def', setD, st.pick.d, true);
  $('#eP').onclick = () => {
    sel.off = p.id;
    go('off');
  };
  $('#eD').onclick = () => {
    sel.def = d.id;
    go('def');
  };
  $('#simSet').onclick = $('#l3').onclick = () => {
    SET.showModal();
    if (coarse) document.activeElement.blur();
  };
  $('#setX').onclick = () => SET.close();
  if (coarse || ph) {
    let a = null;
    const cv = F.c;
    cv.onpointerdown = e => (a = { x: e.clientX, y: e.clientY });
    cv.onpointercancel = () => (a = null);
    cv.onpointerup = e => {
      if (!a) return;
      const dx = e.clientX - a.x,
        dy = e.clientY - a.y;
      a = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      const n = st.plays[st.plays.indexOf(p) + (dx < 0 ? 1 : -1)];
      if (n) setP(n.id);
    };
  }
  $('#pp').onclick = () => {
    if (!play && end()) i = 0;
    play = !play;
    camS = null;
    draw();
  };
  $('#nx').onclick = () => {
    simSeed = Math.floor(Math.random() * 1e9);
    re();
  };
  sc.oninput = () => {
    play = false;
    i = +sc.value;
    draw();
  };
  $('#sv').onchange = e => (simSpeed = +e.target.value);
  $('#slo').onchange = e => {
    sloOn = e.target.checked;
    try {
      localStorage.setItem('flagslo', sloOn ? '1' : '0');
    } catch (x) {}
  };
  $('#sr').onchange = e => {
    showR = e.target.checked;
    draw();
  };
  if ($('#scl'))
    $('#scl').onchange = e => {
      st.pick.call = e.target.value;
      save(false);
      re();
    };
  $('#sp').onchange = e => {
    st.pick.p = e.target.value;
    save(false);
    re();
  };
  $('#sd').onchange = e => setD(e.target.value);
  $('#lvl').onchange = e => {
    st.lvl.s = e.target.value;
    save(false);
    re();
  };
  $('#flw').onchange = e => {
    st.flaw.s = e.target.value;
    save(false);
    re();
  };
  $('#qfl').onchange = e => {
    st.qfl = e.target.value;
    save(false);
    re();
  };
  $('#mvs').onchange = e => {
    st.moves = e.target.value === '1';
    save(false);
    re();
  };
  bindSit(re);
  /* Mit Protokoll, um verfehlte Flags zu zählen: gleicher Zufall, gleiche Ergebnisse */
  const a = E.emptyAgg(),
    M = { n: 0, y: 0, cn: 0, cy: 0 },
    RB = {},
    DF = {};
  let sN = 0,
    shown1 = false;
  const part = () => {
    if (dead) return;
    const t0 = performance.now();
    while (sN < SIMN && performance.now() - t0 < 8) {
      const x = E.simulate(pc0, rd, st.sit, st.team, E.seedOf(sN), true);
      E.addAgg(a, x);
      miss(M, x);
      rubAdd(RB, x);
      if (x.defn) {
        const q = (DF[x.defn] = DF[x.defn] || { n: 0, s: 0, y: 0 });
        q.n++;
        q.s += x.success ? 1 : 0;
        q.y += x.yards;
      }
      sN++;
    }
    const all = sN >= SIMN;
    if (!all) setTimeout(part, 8);
    if (!all && (shown1 || sN < 200)) return;
    shown1 = true;
    const el = $('#q');
    if (!el) return;
    const top = Object.keys(a.tgt).sort((x, y) => a.tgt[y].n - a.tgt[x].n)[0];
    el.innerHTML =
      statHTML(a) +
      `<p class="mut cnt">${all ? `Aus ${nf(SIMN, 0)} Läufen, der Ablauf auf dem Feld ist ein einzelnes Beispiel.` : `Zwischenstand nach ${sN} von ${SIMN} Läufen`}</p>` +
      watchHTML(a) +
      (mixOn ? fold('pool', 'Calls der Defense', LN[lg], poolTab(DF, a.n)) : '') +
      fold('rub', 'Rubs und Picks', rubHead(RB, a.n), rubTab(RB, a.n)) +
      fold('call', 'Calls des QB', '', callHTML(a)) +
      fold('tgt', 'Ziele des QB', top ? `meist ${top}, ${pc(a.tgt[top].n / a.att)}` : '', tgtTab(a)) +
      fold('mode', 'Lauf oder Pass', a.runN ? `${pc(a.runN / a.n)} Lauf` : '', modeHTML(a)) +
      (rd.perfect ? '' : fold('err', 'Fehler der Defense', `Flag verfehlt ${pc(M.n / a.n)}`, flawTab(a, M))) +
      (rd.qperf || !a.qb ? '' : fold('qerr', 'Fehler des QB', `${pc(a.qb / a.n)} der Versuche`, qerrTab(a))) +
      fold('mv', 'Moves der Receiver', '', mvHTML(a).replace(/^<h3>.*?<\/h3>/, ''));
    bindWatch(el);
    if (all) cmp();
  };
  /* danach die andere Fassung der Defense, für den Vergleich */
  const b = E.emptyAgg(),
    ro = { ...rd, perfect: !rd.perfect };
  let bN = 0;
  const cmp = () => {
    if (dead) return;
    const t0 = performance.now();
    while (bN < SIMN && performance.now() - t0 < 8) {
      E.addAgg(b, E.simulate(pc0, ro, st.sit, st.team, E.seedOf(bN)));
      bN++;
    }
    if (bN < SIMN) return setTimeout(cmp, 8);
    const q = $('#q2'),
      [x, y] = rd.perfect ? [b, a] : [a, b];
    if (q)
      q.innerHTML = fold(
        'cmp',
        'Gegen fehlerfreie Defense',
        `${pc(y.succ / y.n)} statt ${pc(x.succ / x.n)}`,
        cmpHTML(x, y).replace(/^<h3>.*?<\/h3>/, '')
      );
  };
  setTimeout(part, 30);
}
const QE = {
  blind: 'übersieht einen Verteidiger',
  force: 'zwingt den Ball in die Deckung',
  late: 'wirft zu spät',
  short: 'unterwirft',
  long: 'überwirft',
  behind: 'wirft in den Rücken'
};
const qerrTab = a =>
  `<table class="t"><tr><th>Was passiert</th><th>Versuche</th><th>Fang</th><th>INT</th><th>yd</th></tr>${Object.keys(QE)
    .filter(k => a.qe[k])
    .map(k => {
      const q = a.qe[k];
      return `<tr><td style="white-space:normal">${QE[k]}</td><td>${pc(q.n / a.n)}</td><td>${pc(q.c / q.n)}</td><td>${pc(q.i / q.n)}</td><td>${nf(q.y / q.n)}</td></tr>`;
    })
    .join(
      ''
    )}<tr><td>nichts davon</td><td>${pc(a.qkN / a.n)}</td><td></td><td>${pc(a.qkI / a.qkN)}</td><td>${nf(a.qkY / a.qkN)}</td></tr></table><p class="mut">Gute Werte bei Genauigkeit und Entscheidung im Kader machen Fehler seltener. Komplett verunglückte Würfe gibt es nicht.</p>`;
const LN = { norm: 'normale Lage', short: 'kurzes Down', long: 'langes Down', goal: 'Goalline' };
const poolTab = (D, n) =>
  `<table class="t"><tr><th>Defense</th><th>Anteil</th><th>Erfolg</th><th>yd</th></tr>${Object.entries(D)
    .sort((x, y) => y[1].n - x[1].n)
    .map(
      ([k, q]) =>
        `<tr><td>${esc((st.defenses.find(d => d.id === k) || {}).name || k)}</td><td>${pc(q.n / n)}</td><td>${pc(q.s / q.n)}</td><td>${nf(q.y / q.n)}</td></tr>`
    )
    .join(
      ''
    )}</table><p class="mut">Wie oft welche Defense kommt, stellst du bei jeder Defense unter „Abstimmung“ ein. In der Analyse abgewählte sind hier auch nicht dabei.</p>`;
/* Rubs am Manndecker, je Paar: Wer läuft wem in den Weg, und wie riskant ist das nach 9-2-2 */
function rubAdd(B, x) {
  const s = {};
  for (const r of x.rubs || []) {
    const k = r.o + ' für ' + r.r,
      q = (B[k] = B[k] || { n: 0, legal: 0, risk: 0, pick: 0, pen: 0, s: 0 });
    q[r.k]++;
    if (!s[k]) {
      s[k] = 1;
      q.n++;
      if (x.success) q.s++;
      if (x.foulRub && x.foul === r.o) q.pen++;
    }
  }
}
const rubList = (B, n) =>
    Object.entries(B)
      .filter(q => q[1].n / n >= 0.03)
      .sort((a, b) => b[1].n - a[1].n),
  rubRate = q => {
    const t = q.legal + q.risk + q.pick;
    return q.legal / t > 0.6 ? ['legal', 'rok'] : q.pick / t > 0.35 ? ['Foul droht', 'rno'] : ['riskant', 'rmb'];
  };
const rubHead = (B, n) => {
  const L = rubList(B, n);
  return L.length ? (L.some(q => rubRate(q[1])[1] === 'rno') ? 'Foul droht' : `${L.length} im Play`) : '';
};
const rubTab = (B, n) => {
  const L = rubList(B, n);
  return L.length
    ? `<table class="t"><tr><th>Wer für wen</th><th>in</th><th>Einschätzung</th><th>Flagge</th></tr>${L.map(([k, q]) => {
        const r = rubRate(q);
        return `<tr><td>${esc(k)}</td><td>${pc(q.n / n)}</td><td><span class="rb ${r[1]}">${r[0]}</span></td><td>${pc(q.pen / q.n)}</td></tr>`;
      }).join(
        ''
      )}</table><p class="mut">Legal ist ein Rub, wenn der Mitspieler steht. Kreuzt er im normalen Routenlauf, entscheidet der Schiedsrichter. Steuert er auf den Verteidiger zu oder bremst er vor ihm ab, ist es Abschirmen. „Flagge“ ist der Anteil dieser Versuche mit Strafe.</p>`
    : '';
};
/* Zählt Versuche mit verfehlter Flag und solche ganz ohne Fehler. Läuft auch im Worker, daher ohne Abhängigkeiten. */
function miss(M, x) {
  if (x.miss) {
    M.n++;
    M.y += x.yards;
  } else if (!(x.errs && x.errs.length)) {
    M.cn++;
    M.cy += x.yards;
  }
}
const flawTab = (a, M) =>
  `<table class="t"><tr><th>Was passiert</th><th>Versuche</th><th>yd / Play</th></tr><tr><td>Flag verfehlt</td><td>${pc(M.n / a.n)}</td><td>${M.n ? nf(M.y / M.n) : '–'}</td></tr><tr><td>Abstimmung Mann</td><td>${pc(a.bMan / a.n)}</td><td rowspan="2">${a.bust ? nf(a.bustY / a.bust) : '–'}</td></tr><tr><td>Abstimmung Zone</td><td>${pc(a.bZone / a.n)}</td></tr><tr><td>nichts davon</td><td>${pc(M.cn / a.n)}</td><td>${M.cn ? nf(M.cy / M.cn) : '–'}</td></tr></table><p class="mut">„Flag verfehlt“ heißt: Mindestens ein Verteidiger greift daneben. Verfehlte Flags und Abstimmungsfehler können im selben Versuch vorkommen.</p>`;
const statHTML = a =>
  `<div class="stats">${[
    ['Erfolg' + (a ? ` <small>${pm(E.ciP(a))} Punkte</small>` : ''), a && pc(a.succ / a.n)],
    ['Yards pro Play' + (a ? ` <small>±${nf(E.ciY(a))}</small>` : ''), a && nf(a.yards / a.n)],
    ['Completion', a && (a.att ? pc(a.comp / a.att) : '–')],
    ['TD', a && pc(a.td / a.n)],
    ['INT', a && pc(a.int / a.n)],
    ['Sack', a && pc(a.sack / a.n)]
  ]
    .map(q => `<div><b>${q[1] || '…'}</b>${q[0]}</div>`)
    .join('')}</div>`;
const modeHTML = a =>
  a.runN || a.lost
    ? `<table class="t"><tr><th>Wie es endet</th><th>Anteil</th><th>Erfolg</th><th>yd</th></tr>${[
        ['Lauf', a.runN, a.runS, a.runY],
        ['Vorwärtspass', a.passN, a.passS, a.passY]
      ]
        .filter(r => r[1])
        .map(r => `<tr><td>${r[0]}</td><td>${pc(r[1] / a.n)}</td><td>${pc(r[2] / r[1])}</td><td>${nf(r[3] / r[1])}</td></tr>`)
        .join(
          ''
        )}${a.lost ? `<tr><td>Rückwärtspass verloren</td><td>${pc(a.lost / a.n)}</td><td>–</td><td>–</td></tr>` : ''}${a.pen ? `<tr><td>Strafe: Abschirmen</td><td>${pc(a.pen / a.n)}</td><td>–</td><td>–</td></tr>` : ''}</table>`
    : '';
const callHTML = a => {
  const L = Object.entries(a.call || {});
  if (L.length < 2) return '';
  const m = Math.min(...L.map(c => c[1].n)),
    lo = L.some(c => c[1].cover0 + c[1].one0 + c[1].two0),
    rt = (s, n) => (n ? pc(s / n) : '–');
  return `<table class="t tc"><tr><th>Call des QB</th><th>Erfolg</th><th>yd</th>${lo ? '<th>deckt ab</th><th>1 blitzt</th><th>2 blitzen</th>' : '<th>Punktwert</th>'}</tr>${L.sort(
    (x, y) => y[1].p / y[1].n - x[1].p / x[1].n
  )
    .map(
      ([k, c]) =>
        `<tr><td style="white-space:normal">${esc(k)}</td><td>${pc(c.s / c.n)}</td><td>${nf(c.y / c.n)}</td>${lo ? ['cover', 'one', 'two'].map(k => `<td>${rt(c[k + '1'], c[k + '0'])}</td>`).join('') : `<td>${nf(c.p / c.n, 2)}</td>`}</tr>`
    )
    .join(
      ''
    )}</table><p class="mut">Je Call ab ${m} Versuche, Unschärfe der Erfolgsquote etwa ±${Math.round(98 / Math.sqrt(m))} Prozentpunkte.${lo ? ' Rechts die Erfolgsquote je Reaktion der Defense auf zwei im Backfield, dort ist die Unschärfe deutlich größer. Für genaue Werte in der Analyse alle Defenses mit vielen Wiederholungen nehmen.' : ''}</p>`;
};
function typical(a) {
  const s = a.seeds.slice().sort((x, y) => x[1] - y[1]);
  return s.length ? s[Math.floor(s.length / 2)][0] : 1;
}
const watchHTML = a =>
    `<div class="btns watch">${[
      ['Bester', a.best.seed],
      ['Typischer', typical(a)],
      ['Schlechtester', a.worst.seed]
    ]
      .map(b => `<button data-seed="${b[1]}">${b[0]} Versuch</button>`)
      .join('')}</div>`,
  tgtHTML = a => tgtTab(a) + watchHTML(a);
function tgtTab(a) {
  const k = Object.keys(a.tgt).sort((x, y) => a.tgt[y].n - a.tgt[x].n);
  return `${
    k.length
      ? `<table class="t"><tr><th>Ziel</th><th>Anteil</th><th>offen</th><th>Catch</th><th>yd/Wurf</th><th>INT</th></tr>${k
          .map(i => {
            const t = a.tgt[i];
            return `<tr><td><b style="color:${COL[i]}">${i}</b></td><td>${pc(t.n / a.att)}</td><td>${pc(t.open / t.n)}</td><td>${pc(t.c / t.n)}</td><td>${nf(t.y / t.n)}</td><td>${pc(t.int / t.n)}</td></tr>`;
          })
          .join('')}</table>`
      : ''
  }`;
}
/* Übernimmt alle Einstellungen, mit denen der Versuch gerechnet wurde, sonst läuft beim Ansehen ein anderer */
function bindWatch(el, p, d, R) {
  $$('[data-seed]', el).forEach(
    b =>
      (b.onclick = () => {
        if (p && !(st.plays.some(q => q.id === p) && st.defenses.some(q => q.id === d)))
          return toast('Dieses Play oder diese Defense gibt es nicht mehr.');
        simSeed = +b.dataset.seed;
        if (p) {
          st.pick = { p, d, call: '' };
          st.flaw.s = R.flaw === 'perf' ? 'perf' : 'real';
          st.qfl = R.qfl === 'perf' ? 'perf' : 'real';
          st.lvl.s = LV[R.lvl] ? R.lvl : 'even';
          st.sit = { ...R.sit };
          st.react = clone(R.react);
          st.moves = R.moves;
          save(false);
          toast(
            ana.stale
              ? 'Einstellungen der Analyse übernommen. Seitdem hat sich etwas geändert, der Versuch kann anders laufen.'
              : 'Einstellungen der Analyse übernommen.'
          );
        }
        go('sim', false, true);
      })
  );
}
