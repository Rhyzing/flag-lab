/* ---------- PDF / Bilder einlesen ---------- */
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name),
  wait = () => new Promise(r => setTimeout(r, 0));
let pdfLib;
function loadPdf() {
  return (pdfLib =
    pdfLib ||
    new Promise((ok, no) => {
      const u = (id, f) =>
          $('#' + id)
            ? URL.createObjectURL(new Blob([$('#' + id).textContent], { type: 'text/javascript' }))
            : new URL(f, location.href).href,
        s = document.createElement('script');
      s.src = u('pdfmain', 'pdf.min.js');
      s.onload = () => {
        const L = window.pdfjsLib;
        if (!L) {
          pdfLib = null;
          return no(Error('PDF-Modul'));
        }
        const w = u('pdfwork', 'pdf.worker.min.js');
        L.GlobalWorkerOptions.workerSrc = w;
        L.port = () => {
          try {
            return new L.PDFWorker({ port: new Worker(w) });
          } catch (e) {
            return null;
          }
        };
        ok(L);
      };
      s.onerror = () => {
        pdfLib = null;
        s.remove();
        no(Error('PDF-Modul nicht erreichbar. Beim ersten Mal ist eine Internetverbindung nötig.'));
      };
      document.head.appendChild(s);
    }));
}
function cnv(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  return { c, g };
}
const pixels = c => {
  const q = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  return { d: q.data, w: c.width, h: c.height };
};
async function pagesOf(file, cb) {
  const out = [],
    nm = file.name.replace(/\.[^.]+$/, '');
  if (!isPdf(file)) {
    const im = new Image(),
      u = URL.createObjectURL(file);
    await new Promise((ok, no) => {
      im.onload = ok;
      im.onerror = no;
      im.src = u;
    });
    const s = Math.min(2, 2400 / Math.max(im.width, im.height)),
      { c, g } = cnv(im.width * s, im.height * s);
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u);
    return [{ c, texts: [], nm }];
  }
  const L = await loadPdf(),
    wk = L.port(),
    doc = await L.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, ...(wk ? { worker: wk } : {}) }).promise;
  if (doc.numPages > 40) toast('Es werden die ersten 40 Seiten gelesen.');
  for (let n = 1; n <= Math.min(40, doc.numPages); n++) {
    cb(`${file.name}: Seite ${n} von ${doc.numPages}`);
    const p = await doc.getPage(n),
      v0 = p.getViewport({ scale: 1 }),
      v = p.getViewport({ scale: 2600 / Math.max(v0.width, v0.height) }),
      { c, g } = cnv(v.width, v.height);
    await p.render({ canvasContext: g, viewport: v }).promise;
    const T = (await p.getTextContent()).items
      .filter(t => t.str && t.str.trim())
      .map(t => {
        const m = L.Util.transform(v.transform, t.transform),
          h = Math.hypot(m[2], m[3]) || 10;
        return { s: t.str, x: m[4], y: m[5] - h * 0.85, w: t.width * v.scale, h: h * 1.05 };
      });
    let vec = [];
    try {
      vec = Recog.vector(Recog.prims(await p.getOperatorList(), L.OPS, v.transform), T);
    } catch (e) {
      console.warn(e);
    }
    T.forEach(t => delete t.used);
    out.push({ c, texts: T, vec, nm: doc.numPages > 1 ? `${nm} S. ${n}` : nm });
  }
  doc.destroy();
  if (wk) wk.destroy();
  return out;
}
function lines(T) {
  const o = [];
  for (const t of T.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
    const l = o.find(q => Math.abs(q.y - t.y) < t.h * 0.5 && t.x - q.x - q.w < t.h * 1.6 && t.x > q.x);
    if (l) {
      l.s += (t.x - l.x - l.w > t.h * 0.15 ? ' ' : '') + t.s;
      l.w = t.x + t.w - l.x;
    } else o.push({ ...t });
  }
  return o.map(q => ({ ...q, s: q.s.replace(/\s+/g, ' ').trim() }));
}
function readPanel(pg, q, n, many) {
  const s = Math.min(1.6, 1000 / q.w),
    { c, g } = cnv(q.w * s, q.h * s);
  g.imageSmoothingQuality = 'high';
  g.drawImage(pg.c, q.x, q.y, q.w, q.h, 0, 0, c.width, c.height);
  /* Liegt das Feld als eigene Fläche in einer Karte, nur das Feld auswerten */
  let box = { x: 0, y: 0, w: c.width, h: c.height },
    im = pixels(c);
  for (let i = 0; i < 2; i++) {
    const pad = Math.round(box.w * 0.012) + 2,
      sub = Recog.crop(im, box.x + pad, box.y + pad, box.w - 2 * pad, box.h - 2 * pad),
      r = Recog.rects(sub).filter(z => z.w > box.w * 0.7 && z.h > box.h * 0.5)[0];
    if (!r) break;
    box = { x: box.x + pad + r.x, y: box.y + pad + r.y, w: r.w, h: r.h };
  }
  const T = pg.texts.map(t => ({ s: t.s, x: (t.x - q.x) * s - box.x, y: (t.y - q.y) * s - box.y, w: t.w * s, h: t.h * s })),
    rec = Recog.analyze(Recog.crop(im, box.x, box.y, box.w, box.h), T);
  const L = lines(T).filter(t => t.s.length > 2 && /[a-zäöüß]{2}|\d/i.test(t.s) && t.x + t.w > -box.x && t.x < box.w + 10),
    top = L.filter(t => t.y > -box.y - 0.12 * q.w * s && t.y < box.h * 0.12 && !/^\+?\d+$/.test(t.s)).sort((a, b) => b.h - a.h)[0],
    notes = L.filter(t => t !== top && t.s.length > 14 && t.y > 0 && t.y < box.h + 0.35 * q.w * s)
      .map(t => t.s)
      .join('\n');
  const { c: f, g: fg } = cnv(box.w, box.h);
  fg.drawImage(c, -box.x, -box.y);
  return { rec, c: f, name: (top && top.s.slice(0, 60)) || pg.nm + (many ? ` – ${n + 1}` : ''), notes, on: rec.players.length >= 4 };
}
/* Feld aus Vektordaten: Skizze nur noch als Hintergrund ausschneiden */
function readVec(pg, f) {
  const b = f.box,
    s = Math.min(1, 520 / f.rec.scale.sx / W),
    { c, g } = cnv(W * f.rec.scale.sx * s, b.h * s);
  g.imageSmoothingQuality = 'high';
  g.drawImage(pg.c, b.x + f.rec.x0, b.y, W * f.rec.scale.sx, b.h, 0, 0, c.width, c.height);
  const z = f.rec.scale;
  return {
    rec: { ...f.rec, los: f.rec.los * s, scale: { sx: z.sx * s, sy: z.sy * s, how: z.how } },
    c,
    name: /^\d+$/.test(f.name) ? 'Play ' + f.name : f.name || pg.nm,
    notes: lines(f.body)
      .map(t => t.s)
      .join('\n'),
    on: true
  };
}
/* Erkanntes -> Play bzw. Defense. dy = Korrektur der Tiefe */
function toPlay(it, dy) {
  const r = it.rec,
    A = Recog.assign(r.players),
    D = { Q: [12.5, -5], C: [12.5, -0.5], X: [3, -0.5], Y: [19, -0.5], Z: [22.5, -0.5] },
    y = v => +(v < 0 ? E.clamp(v, -9, -0.5) : E.clamp(v * dy, 0, 45)).toFixed(1),
    yr = v => +(v <= 0 ? E.clamp(v, -9, 0) : E.clamp(v * dy, 0, 45)).toFixed(1);
  const p = {
    id: uid('p'),
    name: it.name,
    tags: 'eingelesen, ' + ((r.notes || []).some(n => /Ballweg/.test(n)) ? 'Ballweg prüfen' : 'prüfen'),
    notes: it.notes,
    steps: (r.steps || []).map(q => ({
      k: q.k,
      to: Object.keys(A).find(i => A[i] === q.to) || 'Y',
      opt: false,
      t: q.k === 'handoff' ? 0.2 : 0.4
    })),
    fin: (r.steps || []).length > 1 ? 'flow' : 'pass',
    snapTo: null,
    paths: [],
    image: null,
    players: ['Q', 'C', 'X', 'Y', 'Z'].map(i => {
      const q = A[i];
      return {
        id: i,
        label: i,
        x: q ? q.x : D[i][0],
        y: q ? y(q.y) : D[i][1],
        route: q ? q.route.map(w => ({ x: w.x, y: yr(w.y) })) : [],
        read: 0,
        end: i === 'Q' && !(q && q.route.length) ? 'sit' : q ? q.end : 'go',
        option: 'none',
        delay: (q && q.wait) || 0,
        alts: q ? (q.alts || []).map(a => ({ ...a, route: a.route.map(w => ({ x: w.x, y: yr(w.y) })) })) : [],
        motion: q && i !== 'Q' ? q.motion : null,
        via: q ? q.via : [],
        mset: false,
        note: q && q.wait ? 'Stagger Release' : ''
      };
    })
  };
  const deep = q => Math.max(-9, ...q.route.map(w => w.y));
  const rk = q => (!q.route.length ? 90 : q.route[q.route.length - 1].y < -0.5 ? 60 : deep(q));
  p.players
    .filter(q => q.id !== 'Q')
    .sort((a, b) => rk(a) - rk(b))
    .forEach((q, i) => (q.read = i + 1));
  const N0 = i => p.players.find(q => q.id === i);
  if (N0('Q').route.some(w => w.y > 0)) {
    N0('Q').end = 'go';
    if (p.steps.length || r.lane) {
      const qd = deep(N0('Q')),
        o = p.players.filter(q => q.id !== 'Q' && q.read > 0 && rk(q) <= qd).length + 1;
      p.players.forEach(q => {
        if (q.id !== 'Q' && q.read >= o) q.read++;
      });
      N0('Q').read = o;
    }
  }
  if (r.lane) twoBack(p);
  parseReads(p, it.notes);
  parsePath(p, it.notes);
  return p;
}
function toDef(it, dy) {
  const r = it.rec,
    all = r.defense && r.defense.length >= 4 ? r.defense : r.players.concat(r.defense || []),
    lift = r.defense && r.defense.length >= 4 ? 0 : 5.5,
    L = all.slice(0, 5).sort((a, b) => a.x - b.x),
    d = { ...clone(Defaults.defenses[2]), id: uid('d'), name: it.name, notes: it.notes || 'Eingelesen, Aufgaben prüfen', image: null };
  const base = d.players;
  d.man = 'auto';
  const N = ['D1', 'D2', 'D3', 'D4', 'D5'];
  d.players = N.map((n, i) => {
    const q = L[i],
      x = q ? q.x : base[i].x,
      y = +(q ? Math.max(1, (q.y + lift) * dy) : base[i].y).toFixed(1),
      e = q && q.route.length ? q.route[q.route.length - 1] : null,
      ey = e ? (e.y + lift) * dy : y,
      rush = !!e && ey < 2 && y > 5;
    return {
      id: n,
      label: q && q.t && q.t.length < 4 ? q.t : n,
      x,
      y: rush ? Math.max(7, y) : y,
      job: rush ? 'rush' : 'zone',
      target: 'auto',
      lev: 'in',
      align: true,
      delay: 0,
      zone: { x: e ? e.x : x, y: +Math.max(3, ey).toFixed(1), rx: 5, ry: 5 },
      note: ''
    };
  });
  return d;
}
async function scan(files, k) {
  const d = $('#dlg'),
    off = k === 'off';
  d.returnValue = '0';
  d.classList.add('wide');
  let stop = false;
  const show = h => (d.innerHTML = h);
  show('<h2>Wird eingelesen …</h2><p id="sp0" class="mut">&nbsp;</p>');
  d.onclose = () => {
    stop = true;
    if (d.classList.contains('wide') && !d.open) d.innerHTML = '';
    /* Vorschaubilder freigeben */ d.classList.remove('wide');
    d.onclose = null;
  };
  d.showModal();
  let pages = [];
  try {
    for (const f of files)
      pages.push(
        ...(await pagesOf(f, m => {
          const e = $('#sp0');
          if (e) e.textContent = m;
        }))
      );
  } catch (e) {
    d.close();
    return toast(
      e && e.name === 'PasswordException'
        ? 'Die PDF ist mit einem Passwort geschützt.'
        : /^PDF-Modul/.test(e && e.message)
          ? e.message
          : 'Die Datei konnte nicht gelesen werden.'
    );
  }
  let grid = '',
    dy = 1,
    items = [];
  const run = async () => {
    items = [];
    for (const pg of pages) {
      if (stop) return;
      const e = $('#sp0');
      if (e) e.textContent = `${pg.nm} wird ausgewertet`;
      await wait();
      if (
        !grid &&
        pg.vec &&
        pg.vec.length &&
        pg.vec.every(f => f.rec.players.length >= 4) &&
        pg.vec.some(f => f.rec.players.filter(q => q.route.length).length >= 3)
      ) {
        for (const f of pg.vec) items.push(readVec(pg, f));
        continue;
      }
      const g = grid ? grid.split('x').map(Number) : null,
        R = Recog.split(pixels(pg.c), g);
      for (let i = 0; i < R.length; i++) {
        items.push(readPanel(pg, R[i], i, R.length > 1));
        await wait();
        if (stop) return;
      }
    }
    const nms = new Set(items.map(i => i.name));
    items.forEach(
      i =>
        (i.notes = i.notes
          .split('\n')
          .filter(l => !nms.has(l))
          .join('\n'))
    );
    if (!off) items.forEach(i => (i.on = i.rec.players.length + (i.rec.defense || []).length >= 4));
    draw();
  };
  const draw = () => {
    show(`<h2>${items.length} ${off ? (items.length === 1 ? 'Play' : 'Plays') : items.length === 1 ? 'Defense' : 'Defenses'} gefunden</h2><p class="mut">Das ist ein Vorschlag. Farbige Linien zeigen, was erkannt wurde. Korrigieren kannst du nach dem Übernehmen im Editor, die Skizze liegt dort als Hintergrund.</p>
    <div class="bar" style="border:0;padding:4px 0"><label style="margin:0">Plays pro Seite <select id="sg">${[
      ['', 'automatisch'],
      ['1x1', '1'],
      ['2x1', '2 nebeneinander'],
      ['1x2', '2 untereinander'],
      ['2x2', '4 (2 × 2)'],
      ['3x2', '6 (3 × 2)'],
      ['2x3', '6 (2 × 3)'],
      ['4x2', '8 (4 × 2)'],
      ['2x4', '8 (2 × 4)'],
      ['3x3', '9 (3 × 3)'],
      ['4x3', '12 (4 × 3)'],
      ['3x4', '12 (3 × 4)']
    ]
      .map(a => opt(a[0], a[1], grid))
      .join(
        ''
      )}</select></label><label style="margin:0">Tiefe anpassen <input type="range" id="sy" min=".5" max="2" step=".05" value="${dy}" style="width:120px"></label><span id="syT" class="mut"></span></div>
    <div class="cards">${items.map((it, i) => `<div class="card"><canvas data-i="${i}"></canvas><label style="display:flex;gap:6px;margin:6px 0 0"><input type="checkbox" data-on="${i}" ${it.on ? 'checked' : ''} aria-label="übernehmen"><input type="text" data-nm="${i}" value="${esc(it.name)}" aria-label="Name"></label><p class="mut" data-inf="${i}" style="margin:4px 0 0"></p></div>`).join('')}</div>
    <div class="btns" style="justify-content:flex-end"><button data-c>Abbrechen</button><button class="pri" data-o></button></div>`);
    const cnt = () => {
      const n = items.filter(i => i.on).length;
      $('[data-o]', d).textContent = `${n} übernehmen`;
      $('[data-o]', d).disabled = !n;
    };
    cnt();
    const paint = () => {
      $('#syT').textContent = Math.round(dy * 100) + ' %';
      items.forEach((it, i) => {
        const c = $(`[data-i="${i}"]`, d),
          r = it.rec,
          W0 = 520,
          s = W0 / it.c.width;
        c.width = W0;
        c.height = Math.round(it.c.height * s);
        const g = c.getContext('2d');
        g.globalAlpha = 0.45;
        g.drawImage(it.c, 0, 0, c.width, c.height);
        g.globalAlpha = 1;
        const inf = $(`[data-inf="${i}"]`, d);
        if (!r.scale) {
          inf.textContent = r.notes.join(', ');
          return;
        }
        const X = x => x * r.scale.sx * s,
          Y = y => (r.los - (y + (r.off == null ? 0.5 : r.off)) * r.scale.sy) * s,
          A = Recog.assign(r.players),
          all = off ? Object.entries(A) : r.players.concat(r.defense).map(q => ['?', q]);
        g.lineJoin = 'round';
        for (const [id, q] of all) {
          const col = off ? TH.light.col[id] : TH.light.def;
          g.strokeStyle = g.fillStyle = col;
          g.lineWidth = 3;
          let st0 = [q];
          if (q.motion) {
            g.setLineDash([5, 5]);
            g.beginPath();
            [q, ...q.via, q.motion].forEach((w, n) => g[n ? 'lineTo' : 'moveTo'](X(w.x), Y(w.y)));
            g.stroke();
            g.setLineDash([]);
            st0 = [q.motion];
          }
          (q.alts || []).forEach(a => {
            g.setLineDash([3, 5]);
            g.beginPath();
            [a.k ? q.route[a.k - 1] || q : st0[0], ...a.route].forEach((w, n) => g[n ? 'lineTo' : 'moveTo'](X(w.x), Y(w.y)));
            g.stroke();
            g.setLineDash([]);
          });
          g.beginPath();
          st0.concat(q.route).forEach((w, n) => g[n ? 'lineTo' : 'moveTo'](X(w.x), Y(w.y)));
          g.stroke();
          q.route.forEach(w => {
            g.beginPath();
            g.arc(X(w.x), Y(w.y), 4, 0, 7);
            g.fill();
          });
          g.beginPath();
          g.arc(X(q.x), Y(q.y), 11, 0, 7);
          g.fill();
          g.fillStyle = '#fff';
          g.font = '600 13px system-ui';
          g.textAlign = 'center';
          g.fillText(id, X(q.x), Y(q.y) + 5);
        }
        const dp = Math.max(0, ...r.players.flatMap(q => [q, ...(q.alts || [])].flatMap(a => a.route.map(w => w.y)))) * dy,
          no = r.players.filter(q => !q.route.length && !q.motion).length;
        inf.textContent = off
          ? [
              `${r.players.length} Spieler`,
              `tiefster Punkt ${nf(dp, 0)} yd`,
              no > 1 ? `${no} ohne Route` : '',
              r.defense.length ? `${r.defense.length} Verteidiger nicht übernommen` : '',
              ...r.notes
            ]
              .filter(Boolean)
              .join(', ')
          : `${Math.min(5, all.length)} Verteidiger`;
      });
    };
    paint();
    $('#sg').onchange = e => {
      grid = e.target.value;
      show('<h2>Wird eingelesen …</h2><p id="sp0" class="mut">&nbsp;</p>');
      run();
    };
    $('#sy').oninput = e => {
      dy = +e.target.value;
      paint();
    };
    $$('[data-on]', d).forEach(
      e =>
        (e.onchange = () => {
          items[+e.dataset.on].on = e.checked;
          cnt();
        })
    );
    $$('[data-nm]', d).forEach(e => (e.oninput = () => (items[+e.dataset.nm].name = e.value)));
    $('[data-c]', d).onclick = () => d.close();
    $('[data-o]', d).onclick = () => {
      const L = off ? st.plays : st.defenses,
        neu = items
          .filter(i => i.on && i.rec.scale)
          .map(it => {
            const o = (off ? toPlay : toDef)(it, dy),
              z = it.rec.scale,
              { c, g } = cnv(Math.min(900, it.c.width), (Math.min(900, it.c.width) * it.c.height) / it.c.width);
            g.drawImage(it.c, 0, 0, c.width, c.height);
            const lift = off || it.rec.defense.length >= 4 ? 0 : 5.5;
            o.image = {
              src: c.toDataURL('image/jpeg', 0.8),
              x: 0,
              y: (it.rec.los / z.sy - (it.rec.off == null ? 0.5 : it.rec.off) + lift) * dy,
              w: W,
              h: (it.c.height / z.sy) * dy,
              op: 0.35
            };
            return o;
          });
      if (!neu.length) return;
      L.push(...neu);
      sel[k] = neu[0].id;
      selW = -1;
      tool = 'draw';
      editing = false;
      calib = null;
      save();
      d.close();
      go(k);
      const lo = $('.list .on');
      if (lo && !phone()) lo.scrollIntoView({ block: 'center' });
      toast(`${neu.length} übernommen. Bitte Routen${off ? ' und Reads' : ' und Aufgaben'} prüfen.`);
    };
  };
  await run();
}
