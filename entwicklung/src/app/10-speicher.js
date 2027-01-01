/* ---------- Speicher (lokal im Browser, IndexedDB mit localStorage-Fallback) ---------- */
let rev = 0,
  busy = 0,
  dirty = false,
  asking = false; // rev: Stand, auf dem dieses Fenster aufsetzt
const DB = {
  open: () =>
    new Promise((ok, no) => {
      const r = indexedDB.open('flaglab', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    }),
  async get(key) {
    const d = await this.open();
    return new Promise((ok, no) => {
      const t = d.transaction('kv'),
        s = t.objectStore('kv'),
        q = s.get(key || 'state'),
        v = s.get('rev');
      t.oncomplete = () => {
        d.close();
        if (!key) rev = v.result || 0;
        ok(q.result);
      };
      t.onerror = t.onabort = () => no(t.error);
    });
  },
  /* Schreibt nur, wenn kein anderes Fenster inzwischen gespeichert hat */
  put: async (k, v) => {
    const d = await DB.open();
    return new Promise((ok, no) => {
      const t = d.transaction('kv', 'readwrite');
      t.objectStore('kv').put(v, k);
      t.oncomplete = () => {
        d.close();
        ok();
      };
      t.onerror = t.onabort = () => {
        d.close();
        no(t.error);
      };
    });
  },
  keep: async v => {
    const d = await DB.open();
    return new Promise((ok, no) => {
      const t = d.transaction('kv', 'readwrite');
      t.objectStore('kv').put(v, 'backup');
      t.oncomplete = () => {
        d.close();
        ok();
      };
      t.onerror = t.onabort = () => {
        d.close();
        no(t.error);
      };
    });
  },
  async set(v, force, extra) {
    const d = await this.open();
    return new Promise((ok, no) => {
      const t = d.transaction('kv', 'readwrite'),
        s = t.objectStore('kv'),
        q = s.get('rev');
      let clash = false;
      q.onsuccess = () => {
        const r = q.result || 0;
        if (r !== rev && !force) {
          clash = true;
          return;
        }
        rev = r + 1;
        s.put(rev, 'rev');
        s.put(v, 'state');
        if (extra) s.put(extra, 'backup');
      };
      t.oncomplete = () => {
        d.close();
        ok(!clash);
      };
      t.onerror = t.onabort = () => {
        d.close();
        no(t.error);
      };
    });
  }
};
async function store(force, extra) {
  if (!st) return;
  const v = clone(st);
  dirty = false;
  try {
    busy++;
    const won = await DB.set(v, force, extra).finally(() => busy--);
    if (won) return PEND.done(v);
    dirty = true;
    if (asking) return;
    asking = true;
    const other = await ask(
      '<h2>Playbook wurde in einem anderen Fenster geändert</h2><p>Welcher Stand soll gelten? Der andere wird aufgehoben und lässt sich in der Hilfe zurückholen.</p>',
      'Anderen Stand laden',
      'Diesen behalten'
    );
    asking = false;
    if (other) {
      const mine = clone(st);
      st = null;
      await DB.keep(mine).catch(() => {});
      PEND.del();
      location.reload();
    } else store(true, await DB.get('state').catch(() => null));
  } catch (e) {
    dirty = true;
    PEND.put(v);
    try {
      localStorage.setItem('flaglab', JSON.stringify(v));
    } catch (e2) {
      toast('Speichern nicht möglich. Bitte sofort im Menü als Datei sichern.');
    }
  }
}
let saveT;
function save(geom) {
  dirty = true;
  st.chg = (st.chg || 0) + 1;
  clearTimeout(saveT);
  saveT = setTimeout(store, 300);
  if (geom !== false) {
    if (ana.res) ana.stale = true;
    ana.touched = ana.touched2 = true;
    if (rec && !rec.busy) rec.touched = true;
  }
}
/* Beim Schließen bleibt keine Zeit für die Datenbank: erst sofort in die Ablage schreiben, sie verschwindet, sobald die Datenbank bestätigt */
const PEND = {
  put: v => {
    try {
      localStorage.setItem('flpend', JSON.stringify({ rev: rev + busy, v }));
      return true;
    } catch (e) {
      return false;
    }
  },
  get: () => {
    try {
      return JSON.parse(localStorage.getItem('flpend'));
    } catch (e) {
      return null;
    }
  },
  del: () => {
    try {
      localStorage.removeItem('flpend');
    } catch (e) {}
  },
  done: v => {
    const q = localStorage.getItem('flpend');
    if (q && q.endsWith(JSON.stringify(v) + '}')) PEND.del();
  }
};
const flush = () => {
  if (!st || !dirty) return;
  clearTimeout(saveT);
  PEND.put(clone(st));
  store();
};
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush();
});
let errN = 0;
const onErr = m => {
  console.error(m);
  if (errN++ < 3) toast('Unerwarteter Fehler. Sichere dein Playbook und lade die Seite neu. (' + String(m).slice(0, 90) + ')');
};
window.addEventListener('error', e => e.message && onErr(e.message));
window.addEventListener('unhandledrejection', e => onErr((e.reason && e.reason.message) || e.reason));
/* Gegnerniveau: alle Werte der Defense um so viele Punkte verschoben */
const LV = { weak: ['schwächer (−10)', -10], even: ['auf Augenhöhe', 0], top: ['Topteam (+10)', 10] };
const oldSamples = L => {
  const sig = d => JSON.stringify(d.players.map(q => [q.x, q.y, q.job, q.zone && [q.zone.x, q.zone.y, q.zone.rx, q.zone.ry]])),
    o = {};
  Defaults.defenses
    .filter(d => !d.id.startsWith('v_'))
    .forEach(d => {
      const q = L.find(k => k.id === d.id);
      if (q && sig(q) === sig(d)) o[d.id] = true;
    });
  return o;
}; // ältere Beispiele: bleiben im Playbook, sind in der Analyse aber abgewählt
const fresh = () => ({
  v: 3,
  dv: 1,
  plays: clone(Defaults.plays),
  defenses: clone(Defaults.defenses),
  team: { off: {}, def: {} },
  sit: { yard: 5, down: 1 },
  pick: { p: null, d: null },
  react: { m: 'auto', mix: [25, 34, 30, 11] },
  flaw: { s: 'real', a: 'real' },
  lvl: { s: 'even', a: 'even' },
  moves: true,
  qfl: 'real',
  offOut: {},
  defOut: oldSamples(Defaults.defenses)
});
/* Fremde / alte Dateien in ein gültiges Format bringen */
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const normPath = p => {
  const b = E.ballPath(p);
  return {
    steps: b.steps
      .filter(q => q && ['pitch', 'handoff', 'fake'].includes(q.k) && ['Q', 'C', 'X', 'Y', 'Z'].includes(q.to))
      .slice(0, 5)
      .map(q => ({ k: q.k, to: q.to, opt: q.k !== 'fake' && !!q.opt, t: E.clamp(num(q.t, 0.4), 0, 3) })),
    fin: ['pass', 'run', 'option', 'flow'].includes(b.fin) ? b.fin : 'pass'
  };
};
const normReact = r => {
  const d = [25, 34, 30, 11],
    M = r && Array.isArray(r.mix) && r.mix.length === 4 ? r.mix.map((v, i) => E.clamp(num(v, d[i]), 0, 100)) : d;
  return { m: r && ['mix', 'cover', 'one', 'two', 'no'].includes(r.m) ? r.m : 'auto', mix: M.some(v => v > 0) ? M : d };
};
const normSnap = v => (['X', 'Y', 'Z'].includes(v) ? v : null);
const normPaths = L =>
  (Array.isArray(L) ? L : [])
    .filter(b => b && typeof b === 'object')
    .slice(0, 8)
    .map((b, i) => ({
      name: String(b.name || 'Ballweg ' + (i + 2)).slice(0, 60),
      ...normPath({ steps: Array.isArray(b.steps) ? b.steps : [], fin: b.fin }),
      snapTo: normSnap(b.snapTo),
      first: ['Q', 'C', 'X', 'Y', 'Z'].includes(b.first) ? b.first : null
    }));
const NEW2 = ['p_swingpass', 'p_speedopt', 'p_rpo', 'p_throwback', 'p_sweepopt', 'p_reverse'];
/* Try nur mit der passenden Yardline: 5 yd für einen, 10 yd für zwei Punkte */
const normSit = s => {
  s = s || {};
  const o = { yard: E.clamp(num(s.yard, 5), 1, 49), down: E.clamp(num(s.down, 1), 1, 4) };
  if ((s.try === 1 && o.yard === 45) || (s.try === 2 && o.yard === 40)) o.try = s.try;
  return o;
};
const MIX = '_mix',
  normCalls = c => (c && typeof c === 'object' ? Object.fromEntries(E.LAGE.map(l => [l, E.clamp(Math.round(num(c[l], 1)), 0, 5)])) : null);
/* Regeln und Calls aus 2.4 einmalig in unveränderte Vorlagen übernehmen, selbst bearbeitete bleiben */
const newDv = d => {
  const n = d && Defaults.defenses.find(q => q.id === d.id && q.match);
  return n &&
    d.match === undefined &&
    d.banjo === undefined &&
    !d.calls &&
    Array.isArray(d.players) &&
    n.players.every(k => {
      const q = d.players.find(r => r && r.id === k.id);
      return (
        q &&
        q.x === k.x &&
        q.y === k.y &&
        q.job === k.job &&
        JSON.stringify(q.zone ? [q.zone.x, q.zone.y, q.zone.rx, q.zone.ry] : 0) ===
          JSON.stringify(k.zone ? [k.zone.x, k.zone.y, k.zone.rx, k.zone.ry] : 0)
      );
    })
    ? { ...d, match: n.match, banjo: n.banjo, calls: clone(n.calls) }
    : d;
};
const normPick = (k, P, D) => {
  k = k || {};
  return {
    p: P.some(q => q.id === k.p) ? k.p : null,
    d: k.d === MIX || D.some(q => q.id === k.d) ? k.d : null,
    call: typeof k.call === 'string' ? k.call : ''
  };
};
function normalize(s) {
  const f = fresh();
  if (!s || !Array.isArray(s.plays) || !Array.isArray(s.defenses)) return null;
  if (!(s.v >= 3))
    s = {
      ...s,
      defenses: s.defenses.concat(
        Defaults.defenses.filter(d => d.id.startsWith('v_') && !s.defenses.some(q => q && q.id === d.id)).map(clone)
      )
    }; // Defense-Vorlagen einmalig ergänzen, eigene bleiben unverändert
  const pt = w => w && { x: E.clamp(num(w.x, 12.5), 0, W), y: E.clamp(num(w.y, 0), -15, 60) };
  const img = i =>
    i && typeof i.src === 'string' && /^data:image\/(png|jpeg|webp|gif);/.test(i.src)
      ? { src: i.src, x: num(i.x, 0), y: num(i.y, 25), w: num(i.w, 25), h: num(i.h, 32), op: num(i.op, 0.5) }
      : null;
  const plays = s.plays
    .filter(p => p && Array.isArray(p.players) && ['Q', 'C', 'X', 'Y', 'Z'].every(i => p.players.some(q => q.id === i)))
    .map(p => ({
      id: String(p.id || uid('p')),
      name: String(p.name || 'Play'),
      tags: String(p.tags || ''),
      notes: String(p.notes || ''),
      ...normPath(p),
      snapTo: normSnap(p.snapTo),
      paths: normPaths(p.paths),
      image: img(p.image),
      players: ['Q', 'C', 'X', 'Y', 'Z'].map(i => {
        const q = p.players.find(k => k.id === i);
        return {
          id: i,
          label: i,
          ...pt(q),
          route: (q.route || []).map(pt).slice(0, 40),
          alts: (Array.isArray(q.alts) ? q.alts : [])
            .filter(a => a && Array.isArray(a.route) && a.route.length)
            .slice(0, 3)
            .map(a => ({
              k: E.clamp(Math.round(num(a.k, 0)), 0, (q.route || []).length),
              route: a.route.map(pt).filter(Boolean).slice(0, 40),
              end: a.end === 'sit' ? 'sit' : 'go',
              wait: E.clamp(num(a.wait, 0), 0, 3)
            })),
          read: num(q.read, 0),
          prio: ['first', 'last'].includes(q.prio) ? q.prio : null,
          hot: ['man', 'zone'].includes(q.hot) ? q.hot : null,
          end: q.end === 'sit' ? 'sit' : 'go',
          option: ['sitzone', 'choice'].includes(q.option) ? q.option : 'none',
          move: ['clean', 'jab', 'wiggle', 'split'].includes(q.move) ? q.move : 'auto',
          delay: num(q.delay, 0),
          ...(i === 'C' && q.stance === true ? { stance: true } : {}),
          ...(['back', 'deep', 'route'].includes(q.scr) ? { scr: q.scr } : {}),
          motion: pt(q.motion) || null,
          via: q.motion && Array.isArray(q.via) ? q.via.map(pt).filter(Boolean).slice(0, 6) : [],
          mset: !!q.mset,
          note: String(q.note || '')
        };
      })
    }));
  /* C2 Heavy und Light aus 2.0/2.1 hatten beide Tiefen auf einer Seite: unveränderte Vorlagen ersetzen, selbst bearbeitete bleiben */
  const oldC2 = [
      [6, 5.5],
      [19, 5.5],
      [6.3, 14],
      [18.7, 14]
    ],
    newC2 = d => {
      const n = d && /^v_c2[hl]$/.test(d.id) && Defaults.defenses.find(q => q.id === d.id),
        z = n && Array.isArray(d.players) && ['CL', 'SL', 'SR', 'CR'].map(i => (d.players.find(q => q && q.id === i) || {}).zone),
        b = z && d.players.find(q => q && q.id === 'B');
      return n && b && b.x === 12.5 && b.y === 7.3 && z.every((q, i) => q && q.x === oldC2[i][0] && q.y === oldC2[i][1])
        ? {
            ...d,
            notes: n.notes,
            players: d.players.map(q => {
              const k = n.players.find(r => r.id === q.id);
              return { ...q, x: k.x, y: k.y, ...(k.zone ? { zone: clone(k.zone) } : {}) };
            })
          }
        : d;
    };
  const defenses = s.defenses
    .map(newC2)
    .map(d => (s.dv ? d : newDv(d)))
    .filter(d => d && Array.isArray(d.players) && d.players.length === 5)
    .map(d => ({
      id: String(d.id || uid('d')),
      name: String(d.name || 'Defense'),
      notes: String(d.notes || ''),
      weight: Math.max(0, num(d.weight, 1)),
      man: ['run', 'pass'].includes(d.man) ? d.man : 'auto',
      los: ['cover', 'one', 'two', 'no'].includes(d.los) ? d.los : 'auto',
      blitz: ['qb', 'ball'].includes(d.blitz) ? d.blitz : 'auto',
      inMax: ['1', '2', '3', 'frei'].includes(String(d.inMax)) ? String(d.inMax) : '2',
      spy: d.spy === 'off' ? 'off' : 'auto',
      zshift: d.zshift !== false,
      ...(d.rot === 'heavy' || d.rot === 'light' ? { rot: d.rot } : {}),
      ...(d.shell ? { shell: true } : {}),
      ...(d.fakeB ? { fakeB: true } : {}),
      ...(d.dd ? { dd: true } : {}),
      ...(d.offMan ? { offMan: true } : {}),
      ...(d.match ? { match: true } : {}),
      ...(d.banjo ? { banjo: true } : {}),
      ...(normCalls(d.calls) ? { calls: normCalls(d.calls) } : {}),
      err: E.clamp(num(d.err, 1), 0, 3),
      image: img(d.image),
      players: d.players.map((q, i) => ({
        id: String(q.id || 'D' + i),
        label: String(q.label || q.id || 'D' + i).slice(0, 3),
        ...pt(q),
        job: ['man', 'zone', 'rush'].includes(q.job) ? q.job : 'zone',
        target: /^(#[1-4]|[CXYZ])$/.test(q.target) ? q.target : 'auto',
        lev: q.lev === 'out' ? 'out' : 'in',
        align: q.align !== false,
        temper: ['agg', 'dis', 'rnd'].includes(q.temper) ? q.temper : 'neu',
        inv: ['go', 'stay', 'spy'].includes(q.inv) ? q.inv : 'auto',
        ...(q.hand === false ? { hand: false } : {}),
        ...(['arm', 'strong', 'off'].includes(q.rside) ? { rside: q.rside } : {}),
        delay: num(q.delay, 0),
        zone: q.zone ? { ...pt(q.zone), rx: num(q.zone.rx, 5), ry: num(q.zone.ry, 5) } : null,
        note: String(q.note || '')
      }))
    }));
  defenses.forEach(d =>
    d.players.forEach(q => {
      if (q.job === 'zone' && !q.zone) q.zone = { x: q.x, y: q.y, rx: 5, ry: 5 };
    })
  );
  if (!plays.length || !defenses.length) return null;
  for (const L of [plays, defenses]) {
    const seen = new Set();
    L.forEach(p => {
      if (seen.has(p.id)) p.id = uid('i');
      seen.add(p.id);
    });
  }
  defenses.forEach(d => {
    const seen = new Set();
    d.players.forEach((q, i) => {
      if (seen.has(q.id)) q.id = 'D' + (i + 1) + '_' + i;
      seen.add(q.id);
    });
  });
  if (!(s.v >= 2)) Defaults.plays.filter(p => NEW2.includes(p.id) && !plays.some(q => q.id === p.id)).forEach(p => plays.push(clone(p))); // neue Beispiele einmalig ergänzen
  const team = { off: {}, def: {} };
  for (const k of ['off', 'def']) {
    const src = (s.team && s.team[k]) || {};
    for (const i in src) {
      team[k][i] = {};
      for (const r in E.DEFAULT_RATING) if (src[i] && Number.isFinite(+src[i][r])) team[k][i][r] = E.clamp(+src[i][r], 0, 100);
      for (const r in TIMES) if (src[i] && +src[i][r] > 0) team[k][i][r] = E.clamp(+src[i][r], TIMES[r][1], TIMES[r][2]);
      if (k === 'off' && i === 'Q' && src[i] && src[i].left === true) team[k][i].left = true;
    }
  }
  return Object.assign(f, {
    chg: num(s.chg, 0),
    exp: num(s.exp, 0),
    plays,
    defenses,
    team,
    sit: normSit(s.sit),
    pick: normPick(s.pick, plays, defenses),
    react: normReact(s.react),
    flaw: { s: s.flaw && s.flaw.s === 'perf' ? 'perf' : 'real', a: s.flaw && ['perf', 'both'].includes(s.flaw.a) ? s.flaw.a : 'real' },
    lvl: { s: s.lvl && LV[s.lvl.s] ? s.lvl.s : 'even', a: s.lvl && (LV[s.lvl.a] || s.lvl.a === 'all') ? s.lvl.a : 'even' },
    moves: s.moves !== false,
    qfl: s.qfl === 'perf' ? 'perf' : 'real',
    offOut: s.offOut || {},
    defOut: s.v >= 3 ? s.defOut || {} : { ...oldSamples(defenses), ...(s.defOut || {}) }
  });
}
let toastT;
function toast(m, act, fn) {
  const t = $('#toast');
  t.textContent = m;
  if (act) {
    const b = document.createElement('button');
    b.textContent = act;
    b.onclick = () => {
      t.hidden = true;
      fn();
    };
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), act ? 8000 : 3500);
}
function ask(html, okText, noText) {
  return new Promise(res => {
    const d = $('#dlg');
    d.innerHTML = `${html}<div class="btns" style="justify-content:flex-end"><button data-c>${noText || 'Abbrechen'}</button><button class="pri" data-o>${okText}</button></div>`;
    $('[data-c]', d).onclick = () => d.close('0');
    $('[data-o]', d).onclick = () => d.close('1');
    d.returnValue = '0';
    d.onclose = () => res(d.returnValue === '1');
    d.showModal();
  });
}
function download(name, text, type) {
  if (window.FlagApp) return window.FlagApp.save(name, type || 'text/plain', text);
  /* iPhone/iPad: Teilen-Menü (In Dateien sichern, WhatsApp, Mail) statt Download */
  if (IOS && navigator.canShare) {
    const f = new File([text], name, { type: type || 'text/plain' }),
      g = new File([text], name, { type: 'text/plain' }),
      s = [f, g].find(q => navigator.canShare({ files: [q] }));
    if (s) {
      navigator.share({ files: [s] }).catch(e => {
        if (e.name !== 'AbortError') save1(name, text, type);
      });
      return;
    }
  }
  save1(name, text, type);
}
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function save1(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
