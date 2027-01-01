/* Erkennt Spieler und Routen in gezeichneten Plays (PDF-Seite oder Bild als Pixel). Liefert einen Vorschlag, keine Gewissheit. */
(function (root) {
  'use strict';
  const W = 25,
    hyp = Math.hypot,
    med = a => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);
  const cd = (d, i, c) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]);

  /* Hintergrundfarben: alles, was einen großen Teil der Fläche füllt */
  function backgrounds(im, minShare) {
    const { d, w, h } = im,
      H = new Map();
    let n = 0;
    for (let i = 0; i < w * h; i += 7) {
      const k = ((d[i * 4] >> 4) << 8) | ((d[i * 4 + 1] >> 4) << 4) | (d[i * 4 + 2] >> 4);
      const e = H.get(k) || [0, 0, 0, 0];
      e[0]++;
      e[1] += d[i * 4];
      e[2] += d[i * 4 + 1];
      e[3] += d[i * 4 + 2];
      H.set(k, e);
      n++;
    }
    const L = [...H.values()].sort((a, b) => b[0] - a[0]),
      out = [];
    for (const e of L) {
      if (out.length && e[0] / n < minShare) break;
      const c = [e[1] / e[0], e[2] / e[0], e[3] / e[0]];
      if (!out.some(o => Math.abs(o[0] - c[0]) + Math.abs(o[1] - c[1]) + Math.abs(o[2] - c[2]) < 40)) out.push(c);
      if (out.length > 3) break;
    }
    return out;
  }
  function inkMask(im, bgs) {
    const { d, w, h } = im,
      m = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      let k = 1;
      for (const b of bgs)
        if (cd(d, i * 4, b) < 66) {
          k = 0;
          break;
        }
      m[i] = k;
    }
    return m;
  }
  function crop(im, x, y, w, h) {
    x = Math.max(0, Math.round(x));
    y = Math.max(0, Math.round(y));
    w = Math.min(im.w - x, Math.round(w));
    h = Math.min(im.h - y, Math.round(h));
    const d = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) d.set(im.d.subarray(((y + r) * im.w + x) * 4, ((y + r) * im.w + x + w) * 4), r * w * 4);
    return { d, w, h };
  }
  /* Zusammenhängende Gebiete einer Maske (val) mit Bounding-Box */
  function comps(m, w, h, val) {
    const lab = new Int32Array(w * h),
      out = [],
      st = [];
    for (let s = 0; s < w * h; s++) {
      if (m[s] !== val || lab[s]) continue;
      const id = out.length + 1,
        c = { id, n: 0, x0: w, y0: h, x1: 0, y1: 0, edge: false };
      lab[s] = id;
      st.push(s);
      while (st.length) {
        const i = st.pop(),
          x = i % w,
          y = (i / w) | 0;
        c.n++;
        if (x < c.x0) c.x0 = x;
        if (x > c.x1) c.x1 = x;
        if (y < c.y0) c.y0 = y;
        if (y > c.y1) c.y1 = y;
        if (!x || !y || x === w - 1 || y === h - 1) c.edge = true;
        if (x && m[i - 1] === val && !lab[i - 1]) {
          lab[i - 1] = id;
          st.push(i - 1);
        }
        if (x < w - 1 && m[i + 1] === val && !lab[i + 1]) {
          lab[i + 1] = id;
          st.push(i + 1);
        }
        if (y && m[i - w] === val && !lab[i - w]) {
          lab[i - w] = id;
          st.push(i - w);
        }
        if (y < h - 1 && m[i + w] === val && !lab[i + w]) {
          lab[i + w] = id;
          st.push(i + w);
        }
      }
      c.w = c.x1 - c.x0 + 1;
      c.h = c.y1 - c.y0 + 1;
      out.push(c);
    }
    return { lab, list: out };
  }
  /* Abstand jedes gesetzten Pixels zum Rand (Chamfer) */
  function distT(m, w, h) {
    const D = new Float32Array(w * h),
      g = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : D[y * w + x]),
      q = Math.SQRT2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        D[i] = m[i] ? Math.min(g(x - 1, y) + 1, g(x, y - 1) + 1, g(x - 1, y - 1) + q, g(x + 1, y - 1) + q) : 0;
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (m[i]) D[i] = Math.min(D[i], g(x + 1, y) + 1, g(x, y + 1) + 1, g(x + 1, y + 1) + q, g(x - 1, y + 1) + q);
      }
    return D;
  }

  /* ---- Seite in einzelne Plays zerlegen ---- */
  function rects(im) {
    // gerahmte oder farbig hinterlegte Rechtecke
    const { w, h } = im,
      border = [];
    for (let x = 0; x < w; x += 3) border.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y += 3) border.push(y * w, y * w + w - 1);
    const f = {};
    let bk = null;
    for (const i of border) {
      const k = [0, 1, 2].map(c => im.d[i * 4 + c] >> 4).join();
      f[k] = f[k] || { n: 0, i };
      if (++f[k].n > (bk ? f[bk].n : 0)) bk = k;
    }
    const p = f[bk].i * 4,
      bg = [im.d[p], im.d[p + 1], im.d[p + 2]];
    const m = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) m[i] = cd(im.d, i * 4, bg) < 40 ? 0 : 1;
    const bgc = comps(m, w, h, 0),
      out = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const l = bgc.lab[i];
      out[i] = l && bgc.list[l - 1].edge ? 0 : 1;
    }
    return comps(out, w, h, 1)
      .list.filter(c => c.w > w * 0.14 && c.h > h * 0.09 && c.n > 0.86 * c.w * c.h)
      .sort((a, b) => (Math.abs(a.y0 - b.y0) > h * 0.04 ? a.y0 - b.y0 : a.x0 - b.x0))
      .map(c => ({ x: c.x0, y: c.y0, w: c.w, h: c.h }));
  }
  function split(im, grid) {
    const full = { x: 0, y: 0, w: im.w, h: im.h };
    if (grid) {
      const out = [];
      for (let r = 0; r < grid[1]; r++)
        for (let c = 0; c < grid[0]; c++)
          out.push({ x: (c * im.w) / grid[0], y: (r * im.h) / grid[1], w: im.w / grid[0], h: im.h / grid[1] });
      return out;
    }
    let R = rects(im);
    if (R.length === 1 && R[0].w > im.w * 0.55 && R[0].h > im.h * 0.55) {
      const q = R[0],
        i = Math.round(q.w * 0.012) + 2,
        sub = rects(crop(im, q.x + i, q.y + i, q.w - 2 * i, q.h - 2 * i)).map(s => ({ ...s, x: s.x + q.x + i, y: s.y + q.y + i }));
      if (sub.length > 1) R = sub;
    }
    if (R.length) {
      const A = med(R.map(q => q.w * q.h));
      R = R.filter(q => q.w * q.h > A * 0.4);
      return R;
    }
    /* ohne Rahmen: Raster suchen, in dem jede Zelle genau eine Fünfer-Formation enthält */
    const M = markers(prep(im), 0.008);
    if (M.length >= 9)
      for (const c of [4, 3, 2, 1]) {
        const out = [],
          cw = im.w / c;
        let ok = true;
        for (let k = 0; k < c && ok; k++) {
          const L = M.filter(q => ((q.x / cw) | 0) === k).sort((a, b) => a.y - b.y),
            G = [];
          for (const q of L) {
            const g = G[G.length - 1];
            if (g && q.y - g[g.length - 1].y < 0.23 * cw) g.push(q);
            else G.push([q]);
          }
          for (let i = G.length - 1; i >= 0; i--) if (G[i].length < 2) G.splice(i, 1);
          if ((k === 0 && !G.length) || G.some(g => g.length < 4 || g.length > 6 || g[g.length - 1].y - g[0].y > 0.4 * cw)) {
            ok = false;
            break;
          }
          let y0 = 0;
          for (const g of G) {
            const b = g[g.length - 1],
              y1 = Math.min(im.h, b.y + b.r * 4);
            out.push({ x: k * cw, y: y0, w: cw, h: y1 - y0 });
            y0 = y1;
          }
        }
        if (ok && out.length > 1)
          return out.sort((a, b) => (Math.abs(a.y + a.h - b.y - b.h) > im.h * 0.05 ? a.y + a.h - b.y - b.h : a.x - b.x));
      }
    return [full];
  }

  /* ---- Ein Play ---- */
  function prep(im) {
    const bgs = backgrounds(im, 0.07),
      ink = inkMask(im, bgs),
      { w, h, d } = im,
      rows = [];
    /* Feldlinien (über die ganze Breite bzw. Höhe) entfernen und merken */
    const strip = (n, len, at, ed) => {
      const hit = [];
      for (let a = 0; a < n; a++) {
        if (ed && a > ed * n && a < n - ed * n) continue;
        const buck = {};
        let tot = 0,
          lo = len,
          hi = 0;
        for (let b = 0; b < len; b++) {
          const i = at(a, b);
          if (!ink[i]) continue;
          const k = ((d[i * 4] >> 5) << 6) | ((d[i * 4 + 1] >> 5) << 3) | (d[i * 4 + 2] >> 5);
          buck[k] = (buck[k] || 0) + 1;
          tot++;
          if (b < lo) lo = b;
          if (b > hi) hi = b;
        }
        const top = Math.max(0, ...Object.values(buck));
        if (tot > len * 0.36 && hi - lo > len * 0.86 && top > tot * 0.45) {
          const key = +Object.keys(buck).find(k => buck[k] === top);
          let l2 = len,
            h2 = 0;
          for (let b = 0; b < len; b++) {
            const i = at(a, b),
              j = i * 4;
            if (ink[i] && (((d[j] >> 5) << 6) | ((d[j + 1] >> 5) << 3) | (d[j + 2] >> 5)) === key) {
              if (b < l2) l2 = b;
              h2 = b;
            }
          }
          if (h2 - l2 < len * 0.86) continue;
          const c = [0, 0, 0];
          let q = 0;
          for (let b = 0; b < len; b++) {
            const i = at(a, b) * 4;
            if (ink[at(a, b)] && (((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5)) === key) {
              c[0] += d[i];
              c[1] += d[i + 1];
              c[2] += d[i + 2];
              q++;
            }
          }
          hit.push({ a, c: c.map(v => v / q), s: tot / len });
        }
      }
      return hit;
    };
    const H = strip(h, w, (a, b) => a * w + b),
      V = strip(w, h, (a, b) => b * w + a, 0.05);
    const ink0 = ink.slice(),
      near = (list, n, len, at) => {
        const G = [];
        for (const q of list) {
          const g = G[G.length - 1];
          if (g && q.a - g.b <= 2) {
            g.b = q.a;
            g.L.push(q);
          } else G.push({ a: q.a, b: q.a, L: [q] });
        }
        const same = (g, i, tol) => g.L.some(q => cd(d, i * 4, q.c) < tol);
        for (const g of G) {
          const u = g.a - 4,
            v = g.b + 4;
          for (let b = 0; b < len; b++) {
            if (u >= 0 && v < n && ink0[at(u, b)] && ink0[at(v, b)]) continue; /* Route oder Spieler auf der Linie bleibt stehen */
            for (let a = Math.max(0, g.a - 1); a <= Math.min(n - 1, g.b + 1); a++) {
              const i = at(a, b);
              if (ink[i] && same(g, i, a < g.a || a > g.b ? 150 : 70)) ink[i] = 0;
            }
          }
        }
      };
    near(H, h, w, (a, b) => a * w + b);
    near(V, w, h, (a, b) => b * w + a);
    for (const q of H) {
      const l = rows[rows.length - 1];
      if (l && q.a - l.b <= 2) {
        l.b = q.a;
        l.s = Math.max(l.s, q.s);
      } else rows.push({ a: q.a, b: q.a, c: q.c, s: q.s });
    }
    return { im, ink, w, h, lines: rows.map(r => ({ y: (r.a + r.b) / 2, t: r.b - r.a + 1, c: r.c })) };
  }
  function markers(P, minR) {
    const { ink, w, h } = P,
      S = ink.slice(),
      mx = 0.13 * w,
      { lab, list } = comps(ink, w, h, 0);
    for (const c of list) {
      if (c.edge || c.w > mx || c.h > mx || c.w < 2) continue;
      for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (lab[y * w + x] === c.id) S[y * w + x] = 1;
      if (c.w > 0.012 * w && c.w / c.h > 0.72 && c.w / c.h < 1.38 && c.n > 0.42 * c.w * c.h) {
        const cx = (c.x0 + c.x1) / 2,
          cy = (c.y0 + c.y1) / 2;
        for (let y = c.y0; y <= c.y1; y++)
          for (let x = c.x0; x <= c.x1; x++) if ((((x - cx) / c.w) * 2) ** 2 + (((y - cy) / c.h) * 2) ** 2 <= 1) S[y * w + x] = 1;
      }
    }
    const D = distT(S, w, h),
      cand = [],
      rm = Math.max(3.5, minR * w);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const v = D[y * w + x];
        if (
          v >= rm &&
          v <= mx * 0.6 &&
          v >= D[y * w + x - 1] &&
          v >= D[y * w + x + 1] &&
          v >= D[(y - 1) * w + x] &&
          v >= D[(y + 1) * w + x]
        )
          cand.push({ x, y, r: v });
      }
    cand.sort((a, b) => b.r - a.r);
    const got = [];
    for (const c of cand) {
      if (got.some(g => hyp(g.x - c.x, g.y - c.y) < (g.r + c.r) * 0.95)) continue;
      let ot = 0;
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * 2 * Math.PI,
          x = Math.round(c.x + 1.55 * c.r * Math.cos(a)),
          y = Math.round(c.y + 1.55 * c.r * Math.sin(a));
        if (x >= 0 && y >= 0 && x < w && y < h && S[y * w + x]) ot++;
      }
      if (ot < 24) got.push(c);
    }
    /* Spieler sind untereinander etwa gleich groß */
    let best = [],
      bs = 0;
    for (const g of got) {
      const L = got.filter(o => o.r <= g.r * 1.12 && o.r >= g.r * 0.78),
        sc = Math.min(L.length, 10) * Math.sqrt(g.r);
      if (sc > bs) {
        bs = sc;
        best = L;
      }
    }
    return best;
  }
  function rdp(p, e) {
    if (p.length < 3) return p;
    const a = p[0],
      b = p[p.length - 1],
      l = hyp(b[0] - a[0], b[1] - a[1]) || 1e-6;
    let k = 0,
      m = 0;
    for (let i = 1; i < p.length - 1; i++) {
      const q =
        hyp(b[0] - a[0], b[1] - a[1]) < 0.5
          ? hyp(p[i][0] - a[0], p[i][1] - a[1])
          : Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / l;
      if (q > m) {
        m = q;
        k = i;
      }
    }
    return m > e
      ? rdp(p.slice(0, k + 1), e)
          .slice(0, -1)
          .concat(rdp(p.slice(k), e))
      : [a, b];
  }

  /* Folgt einer Linie: geradeaus bevorzugt, Ecken erlaubt, kleine Lücken (Strichelung, Feldlinien, Kreuzungen) werden übersprungen */
  function trace(P, m, M, me, ang, lw, col) {
    const { w, h, im } = P,
      d = im.d,
      ok = (x, y) => {
        x = Math.round(x);
        y = Math.round(y);
        if (x < 0 || y < 0 || x >= w || y >= h) return 0;
        const i = y * w + x;
        return m[i] && cd(d, i * 4, col) < 150 ? 1 : 0;
      };
    const on = (x, y) => ok(x, y) || ok(x + 1, y) || ok(x - 1, y) || ok(x, y + 1) || ok(x, y - 1);
    const L = Math.max(9, 3.6 * lw),
      cov = (x, y, a, len) => {
        let n = 0,
          k = 0;
        const c = Math.cos(a),
          s = Math.sin(a);
        for (let q = 1.5; q <= len; q += 1.5) {
          k++;
          n += on(x + c * q, y + s * q);
        }
        return n / k;
      };
    let x = me.x + Math.cos(ang) * me.r * 1.2,
      y = me.y + Math.sin(ang) * me.r * 1.2,
      a = ang;
    const pts = [[me.x, me.y]],
      gaps = [];
    let len = 0,
      seen = new Map();
    for (let n = 0; n < 6000; n++) {
      let bs = -1,
        ba = a,
        bc = 0;
      for (let k = -17; k <= 17; k++) {
        const q = a + (k * Math.PI) / 24,
          c = cov(x, y, q, L),
          dv = Math.abs(k) * 7.5;
        if (dv > 60 && c < 0.8) continue;
        const s = c - dv / 330;
        if (s > bs) {
          bs = s;
          ba = q;
          bc = c;
        }
      }
      if (bc >= 0.5) {
        a = ba;
        x += Math.cos(a) * 2;
        y += Math.sin(a) * 2;
        len += 2;
        /* auf die Linienmitte ziehen */ let sx = 0,
          sn = 0;
        for (let q = -lw; q <= lw; q += 1)
          if (ok(x - Math.sin(a) * q, y + Math.cos(a) * q)) {
            sx += q;
            sn++;
          }
        if (sn) {
          const o = Math.max(-1, Math.min(1, sx / sn)) * 0.7;
          x -= Math.sin(a) * o;
          y += Math.cos(a) * o;
        }
      } else {
        let f = null;
        const inM = M.find(q => q !== me && hyp(q.x - x, q.y - y) < q.r * 1.35 + 3 + L * 0.6),
          G = inM ? inM.r * 2.6 + L * 0.7 : Math.max(0.034 * w, 4 * lw);
        const back = pts[Math.max(0, pts.length - 5)],
          ha = pts.length > 5 ? Math.atan2(y - back[1], x - back[0]) : a;
        for (let g = 2; g <= G && !f; g += 1.5)
          for (const o of [0, 0.12, -0.12, 0.25, -0.25, 0.42, -0.42]) {
            const X = x + Math.cos(ha + o) * g,
              Y = y + Math.sin(ha + o) * g;
            if (ok(X, Y) && Math.max(cov(X, Y, ha + o, lw * 2), cov(X, Y, ha, lw * 2)) > 0.6) {
              f = [X, Y, g];
              break;
            }
          }
        if (!f) break;
        gaps.push({ i: pts.length, g: f[2], x: f[0], y: f[1], m: !!inM });
        x = f[0];
        y = f[1];
        a = ha;
        len += f[2];
      }
      const key = Math.round(x / 4) + ',' + Math.round(y / 4),
        was = seen.get(key);
      if (was != null && len - was > 12 * lw && ++seen.loop > 6) {
        pts.length = Math.max(2, pts.length - 7);
        break;
      }
      if (was == null) seen.set(key, len);
      seen.loop = seen.loop || 0;
      if (x < 1 || y < 1 || x > w - 2 || y > h - 2) break;
      pts.push([x, y, on(x, y)]);
    }
    const inAny = p => M.some(q => hyp(q.x - p[0], q.y - p[1]) < q.r * 1.4); /* Lücken der Strichelung */
    const dash = [];
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      if (!pts[i][2] && !inAny(pts[i])) run++;
      else {
        if (run * 2 >= Math.max(3, lw * 0.7)) dash.push(i);
        run = 0;
      }
      const g = gaps.find(q => q.i === i);
      if (g && !g.m && g.g > 3) dash.push(i);
    }
    return { pts, dash, len };
  }
  function analyze(im, texts) {
    const P = prep(im),
      { w, h, ink } = P,
      notes = [];
    let M = markers(P, 0.011);
    if (M.length < 3) return { players: [], notes: ['Keine Spieler erkannt'], conf: 0 };
    texts = texts || [];
    for (const q of M) {
      const t = texts.filter(
        t =>
          /\S/.test(t.s) && t.s.trim().length < 4 && Math.abs(t.x + t.w / 2 - q.x) < q.r * 1.1 && Math.abs(t.y + t.h / 2 - q.y) < q.r * 1.2
      )[0];
      q.t = t ? t.s.trim().toUpperCase() : '';
    }
    /* Anspiellinie: tiefste Reihe mit mehreren Spielern, darunter der QB */
    const R = med(M.map(q => q.r));
    let los = null,
      ls = -1;
    for (const q of M) {
      const row = M.filter(o => Math.abs(o.y - q.y) < R * 1.1),
        below = M.filter(o => o.y > q.y + R * 1.1 && o.y < q.y + 0.45 * h);
      if (row.length < 2 || below.length > 4) continue;
      const s = Math.min(row.length, 4) + (below.length ? 1.5 : 0) + (row.length + below.length === 5 ? 3 : 0) + (2 * q.y) / h;
      if (s > ls) {
        ls = s;
        los = med(row.map(o => o.y));
      }
    }
    if (los == null) los = Math.max(...M.map(q => q.y)) - R;
    let off = M.filter(q => q.y > los - R * 1.3),
      def = M.filter(q => !off.includes(q));
    if (off.length > 5) {
      off.sort((a, b) => (b.t ? 1 : 0) - (a.t ? 1 : 0) || Math.abs(a.x - w / 2) - Math.abs(b.x - w / 2));
      off = off.slice(0, 5);
      notes.push('Mehr als fünf Offense-Spieler gefunden');
    }
    /* Maßstab: Breite = 25 yd, Tiefe über gleichmäßige Yardlinien */
    const sx = w / W;
    let sy = sx,
      how = 'Feldbreite';
    const ly = P.lines.map(q => q.y),
      df = [];
    for (let i = 1; i < ly.length; i++) if (ly[i] - ly[i - 1] > 0.02 * h) df.push(ly[i] - ly[i - 1]);
    if (df.length >= 2) {
      const g = med(df);
      if (df.filter(q => Math.abs(q - g) < g * 0.08 + 1.5).length >= Math.max(2, df.length * 0.5)) {
        let b = null,
          e = 9;
        for (const k of [1, 5, 10]) {
          const q = Math.abs(Math.log(g / k / sx));
          if (q < e) {
            e = q;
            b = k;
          }
        }
        if (e < 0.75) {
          sy = g / b;
          how = 'Yardlinien';
        }
      }
    }
    /* Linienmaske ohne Spieler und Beschriftung */
    const m = ink.slice(),
      clr = (x0, y0, x1, y1, f) => {
        for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, y1); y++)
          for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(w - 1, x1); x++) if (!f || f(x, y)) m[y * w + x] = 0;
      };
    for (const q of M) clr(q.x - 2 * q.r, q.y - 2 * q.r, q.x + 2 * q.r, q.y + 2 * q.r, (x, y) => hyp(x - q.x, y - q.y) < q.r * 1.1 + 1);
    for (const t of texts) clr(t.x - 1, t.y - 1, t.x + t.w + 1, t.y + t.h + 1);
    const D = distT(m, w, h),
      dv = [];
    for (let i = 0; i < w * h; i += 3)
      if (D[i] > 0 && D[i] >= D[i - 1] && D[i] >= D[i + 1] && D[i] >= D[i - w] && D[i] >= D[i + w]) dv.push(D[i]);
    const lw = Math.max(2, Math.min(med(dv) * 2 - 0.5, R));
    const px = q => [im.d[q * 4], im.d[q * 4 + 1], im.d[q * 4 + 2]],
      follow = q => {
        const hits = [],
          NA = 120;
        for (let k = 0; k < NA; k++) {
          const a = (k / NA) * 2 * Math.PI;
          let n = 0,
            c = null;
          for (const f of [1.2, 1.35, 1.5, 1.7, 1.9]) {
            const x = Math.round(q.x + Math.cos(a) * q.r * f),
              y = Math.round(q.y + Math.sin(a) * q.r * f);
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const i = y * w + x;
            if (m[i]) {
              n++;
              if (!c || D[i] > c.v) c = { v: D[i], c: px(i) };
            }
          }
          hits.push(n >= 3 ? c : null);
        }
        const arcs = [];
        for (let k = 0; k < NA; k++)
          if (hits[k] && !hits[(k + NA - 1) % NA]) {
            let e = k,
              best = hits[k];
            while (hits[(e + 1) % NA] && e - k < NA) {
              e++;
              if (hits[e % NA].v > best.v) best = hits[e % NA];
            }
            arcs.push({ a: ((k + e) / 2 / NA) * 2 * Math.PI, c: best.c });
          }
        return arcs
          .map(a => Object.assign(trace(P, m, M, q, a.a, lw, a.c), { c: a.c }))
          .filter(t => t.len > 1.1 * sx)
          .sort((a, b) => b.len - a.len);
      };
    /* Spielerfarbe: häufigste Farbe im Symbol, die nicht Hintergrund, Schwarz oder Weiß ist */
    for (const q of M) {
      const H = {};
      for (let y = -q.r; y <= q.r; y++)
        for (let x = -q.r; x <= q.r; x++) {
          if (x * x + y * y > q.r * q.r) continue;
          const i = Math.round(q.y + y) * w + Math.round(q.x + x);
          if (i < 0 || i >= w * h || !ink[i]) continue;
          const c = px(i),
            k = c.map(v => v >> 5).join();
          (H[k] = H[k] || [0, c])[0]++;
        }
      const L = Object.values(H)
        .filter(e => Math.max(...e[1]) - Math.min(...e[1]) > 60)
        .sort((a, b) => b[0] - a[0]);
      q.c = L[0] && L[0][0] > q.r * 2 ? L[0][1] : null;
    }
    const df2 = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    /* Jede Linie gehört nur einem Spieler: Farbe entscheidet, sonst wer am Anfang der Linie steht */
    const C = new Map(M.map(q => [q, follow(q)])),
      nearP = (T, x, y) => {
        let k = 1e9,
          n = 0;
        T.pts.forEach((p, i) => {
          const e = hyp(p[0] - x, p[1] - y);
          if (e < k) {
            k = e;
            n = i;
          }
        });
        return [k, n];
      };
    const pick = q => {
      let L = C.get(q).filter(t => {
        const e = t.pts[t.pts.length - 1];
        if (M.some(o => o !== q && o.c && df2(o.c, t.c) < 90 && !(q.c && df2(q.c, t.c) < 90))) return false;
        if (q.c && df2(q.c, t.c) < 90) return true;
        if (M.some(o => o !== q && hyp(o.x - e[0], o.y - e[1]) < o.r * 1.9 && C.get(o).some(z => nearP(z, q.x, q.y)[0] < q.r * 1.3)))
          return false; // läuft rückwärts zum Start eines anderen
        return !M.some(
          o =>
            o !== q &&
            C.get(o).some(z => {
              const [k, n] = nearP(z, q.x, q.y);
              if (k > q.r * 1.3 || n < 3 || z.pts.length - n < 8) return false;
              const mid = t.pts[t.pts.length >> 1];
              return nearP(z, mid[0], mid[1])[0] < 2.5 * lw + 2;
            })
        );
      });
      return L.sort((a, b) => (q.c ? (df2(q.c, a.c) < 90 ? 0 : 1) - (df2(q.c, b.c) < 90 ? 0 : 1) : 0) || b.len - a.len)[0];
    };
    const X = v => +Math.max(0.3, Math.min(W - 0.3, v / sx)).toFixed(1),
      Y = v => +((los - v) / sy - 0.5).toFixed(1);
    const read = q => {
      const T = pick(q),
        o = { x: X(q.x), y: Y(q.y), t: q.t, route: [], motion: null, via: [], end: 'go', px: [q.x, q.y, q.r] };
      if (!T) return o;
      let p = T.pts;
      const g = T.dash;
      let cut = 0; /* gestrichelter Anfang hinter der LOS = Motion */
      if (g.length >= 3) {
        const last = g[g.length - 1],
          pre = p.slice(1, last);
        if (pre.every(k => Y(k[1]) < 0.6) && Math.abs(p[last][0] - q.x) > 1.8 * sx) cut = last;
      }
      if (cut) {
        let e = cut;
        while (
          e < p.length - 1 &&
          Math.abs(p[e + 1][1] - p[e][1]) < 0.6 * Math.abs(p[e + 1][0] - p[e][0]) &&
          hyp(p[e][0] - p[cut][0], p[e][1] - p[cut][1]) < 3 * lw
        )
          e++;
        const v = rdp(p.slice(0, e + 1), 0.45 * sx).slice(1);
        o.motion = { x: X(v[v.length - 1][0]), y: Math.min(-0.5, Y(v[v.length - 1][1])) };
        o.via = v.slice(0, -1).map(k => ({ x: X(k[0]), y: Math.min(-0.5, Y(k[1])) }));
        p = p.slice(e);
      }
      /* Ende: Pfeilspitze läuft spitz zu, Querbalken ist an der Spitze breit */
      const E = p[p.length - 1],
        B = p[Math.max(0, p.length - 1 - Math.ceil(2.5 * lw))],
        an = Math.atan2(E[1] - B[1], E[0] - B[0]);
      let wide = 0;
      for (let b = -1.5 * lw; b <= 1.5 * lw; b++) {
        let c = 0;
        for (let k = -5 * lw; k <= 5 * lw; k++) {
          const x = Math.round(E[0] + Math.cos(an) * b - Math.sin(an) * k),
            y = Math.round(E[1] + Math.sin(an) * b + Math.cos(an) * k);
          if (x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]) c++;
        }
        if (b >= -lw * 0.6) wide = Math.max(wide, c);
      }
      let r = rdp(p, Math.max(1.2 * lw, 0.38 * sx));
      while (r.length > 2) {
        const n = r.length,
          a = r[n - 3],
          b = r[n - 2],
          c = r[n - 1],
          l = hyp(c[0] - b[0], c[1] - b[1]),
          co = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (hyp(b[0] - a[0], b[1] - a[1]) * l || 1);
        if (l < Math.max(0.75 * sx, 4 * lw) && co < 0.4) {
          if (co > -0.35) o.bar = true;
          r.pop();
        } else break;
      }
      if (o.bar || (wide > 3.6 * lw && !o.arrow)) o.end = 'sit';
      o.wide = +(wide / lw).toFixed(1);
      o.route = r.slice(1).map(k => ({ x: X(k[0]), y: Y(k[1]) }));
      return o;
    };
    const O = off.map(read),
      F = def.map(read);
    if (O.length < 5) notes.push(`Nur ${O.length} von 5 Offense-Spielern erkannt`);
    return { players: O, defense: F, notes, scale: { sx, sy, how }, los, lw, conf: O.length === 5 ? 1 : O.length / 6 };
  }
  /* Fünf erkannte Punkte auf Q, C, X, Y, Z verteilen */
  function assign(O) {
    const out = {},
      L = O.slice(),
      take = (id, q) => {
        if (q) {
          out[id] = q;
          L.splice(L.indexOf(q), 1);
        }
      };
    for (const id of ['Q', 'C', 'X', 'Y', 'Z'])
      take(
        id,
        L.find(q => q.t === id || (id === 'Q' && q.t === 'QB'))
      );
    if (!out.Q && L.length) {
      const low = L.slice().sort((a, b) => a.y - b.y || Math.abs(a.x - 12.5) - Math.abs(b.x - 12.5));
      const mid = low
        .filter(q => q.y < -1.8 && Math.abs(q.x - 12.5) < 4.5)
        .sort((a, b) => a.route.length - b.route.length || Math.abs(a.x - 12.5) - Math.abs(b.x - 12.5));
      take('Q', mid[0] || low[0]);
    }
    if (!out.C && L.length) {
      const cx = out.Q ? out.Q.x : 12.5;
      take('C', L.slice().sort((a, b) => Math.abs(a.x - cx) + (a.y < -1.5 ? 6 : 0) - Math.abs(b.x - cx) - (b.y < -1.5 ? 6 : 0))[0]);
    }
    const rest = ['X', 'Y', 'Z'].filter(i => !out[i]);
    L.sort((a, b) => a.x - b.x)
      .slice(0, rest.length)
      .forEach((q, i) => (out[rest[i]] = q));
    return out;
  }

  /* ---------- Vektor-PDF (Playmaker X): Linien direkt aus den Zeichenbefehlen lesen ---------- */
  function prims(ops, O, view) {
    // -> gemalte Pfade in Pixeln der Ansicht, in Zeichenreihenfolge
    const mul = (a, b) => [
      a[0] * b[0] + a[2] * b[1],
      a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3],
      a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4],
      a[1] * b[4] + a[3] * b[5] + a[5]
    ];
    let m = view.slice(),
      st = { s: [0, 0, 0], f: [0, 0, 0] },
      path = null;
    const S = [],
      out = [],
      col = a => Array.from(a.length === 3 ? a : Object.values(a)).slice(0, 3),
      T = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const f = ops.fnArray[i],
        a = ops.argsArray[i];
      if (f === O.save) S.push([m, { ...st }]);
      else if (f === O.restore) {
        if (S.length) [m, st] = S.pop();
      } else if (f === O.transform) m = mul(m, a);
      else if (f === O.paintFormXObjectBegin) {
        S.push([m, { ...st }]);
        if (a && a[0]) m = mul(m, a[0]);
      } else if (f === O.paintFormXObjectEnd) {
        if (S.length) [m, st] = S.pop();
      } else if (f === O.setStrokeRGBColor) st.s = col(a);
      else if (f === O.setFillRGBColor) st.f = col(a);
      else if (f === O.constructPath) {
        path = [];
        let q = 0,
          sub = null;
        const v = a[1];
        for (const op of a[0]) {
          if (op === O.moveTo) {
            sub = { p: [T(v[q], v[q + 1])], z: false };
            path.push(sub);
            q += 2;
          } else if (op === O.lineTo) {
            if (sub) sub.p.push(T(v[q], v[q + 1]));
            q += 2;
          } else if (op === O.curveTo || op === O.curveTo2 || op === O.curveTo3) {
            const n = op === O.curveTo ? 6 : 4;
            if (sub) {
              const p0 = sub.p[sub.p.length - 1],
                P = [];
              for (let k = 0; k < n; k += 2) P.push(T(v[q + k], v[q + k + 1]));
              const [c1, c2, e] = op === O.curveTo ? P : op === O.curveTo2 ? [p0, P[0], P[1]] : [P[0], P[1], P[1]];
              for (let k = 1; k <= 12; k++) {
                const t = k / 12,
                  u = 1 - t;
                sub.p.push([0, 1].map(j => u * u * u * p0[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * e[j]));
              }
            }
            q += n;
          } else if (op === O.rectangle) {
            const [x, y, w, h] = [v[q], v[q + 1], v[q + 2], v[q + 3]];
            path.push({ p: [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)], z: true, r: true });
            sub = null;
            q += 4;
          } else if (op === O.closePath) {
            if (sub) sub.z = true;
          }
        }
      } else if (path && [O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke].includes(f)) {
        const k = f === O.stroke || f === O.closeStroke ? 's' : 'f';
        const P = path.flatMap(q => q.p);
        if (P.length) {
          let x0 = 1e9,
            y0 = 1e9,
            x1 = -1e9,
            y1 = -1e9;
          for (const [x, y] of P) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
          out.push({ k, c: k === 's' ? st.s : st.f, sub: path, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        }
        if (f !== O.stroke && f !== O.fill) path = null;
      } else if (f === O.endPath) path = null;
    }
    return out;
  }
  const same = (a, b, t) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < (t || 40);
  /* Felder finden: jedes Feld beginnt mit waagrechten Rasterlinien gleicher Breite */
  function vector(P, texts) {
    const flat = q => q.k === 's' && q.sub.length === 1 && q.sub[0].p.length === 2 && q.h < 0.5,
      G = [];
    let g = null,
      lastRects = [];
    const big = P.filter(q => q.sub.length === 1 && q.sub[0].r && q.w > 60 && q.h > 0.3 * q.w);
    P.forEach((q, i) => {
      if (q.sub.length === 1 && q.sub[0].r && q.w > 60) lastRects.push(q);
      if (flat(q) && big.some(b => Math.abs(b.w - q.w) < 0.05 * q.w && Math.abs(b.x - q.x) < 0.05 * q.w)) {
        if (!g || Math.abs(g.x - q.x) > 2 || Math.abs(g.w - q.w) > 2 || g.own) {
          const R = lastRects.filter(r => Math.abs(r.w - q.w) < 0.05 * q.w && Math.abs(r.x - q.x) < 0.05 * q.w);
          const box = R.filter(r => r.h > 0.3 * q.w).pop();
          lastRects = [];
          g = {
            x: q.x,
            w: q.w,
            lines: [],
            a: i,
            box,
            head: box && R.filter(r => r !== box && r.h < 0.3 * box.h && Math.abs(r.y - box.y) < 0.1 * box.h).pop(),
            own: false
          };
          G.push(g);
        }
        g.lines.push(q);
      } else if (g && q.w < 0.95 * g.w) {
        g.own = true;
        g.b = i;
      }
    });
    /* Kennzeichen des Playmaker-X-Exports: Die LOS liegt als dunklere Linie auf einer Rasterlinie. Alles andere liest die Bilderkennung. */
    const twice = q => {
      const los = q.lines.reduce((a, b) => (b.c[0] + b.c[1] + b.c[2] < a.c[0] + a.c[1] + a.c[2] ? b : a));
      return q.lines.some(b => b !== los && Math.abs(b.y - los.y) < 0.6);
    };
    return G.filter(q => q.lines.length >= 3 && q.box && q.b && twice(q))
      .map(q => field(q, P.slice(q.a, q.b + 1), texts))
      .filter(Boolean);
  }
  function field(G, L, texts) {
    const box = { x: G.box.x, y: G.head ? G.head.y + G.head.h : G.box.y, w: G.box.w, h: 0 };
    box.h = G.box.y + G.box.h - box.y;
    const ys = [...new Set(G.lines.map(q => Math.round(q.y * 2) / 2))].sort((a, b) => a - b),
      gap = med(ys.slice(1).map((y, i) => y - ys[i])),
      los = G.lines.slice().sort((a, b) => a.c[0] + a.c[1] + a.c[2] - b.c[0] - b.c[1] - b.c[2])[0].y,
      sx = G.w / W,
      sy = gap / 5;
    if (!(gap > 5)) return null;
    const inB = t => t.x + t.w / 2 > box.x && t.x + t.w / 2 < box.x + box.w && t.y + t.h / 2 > G.box.y && t.y + t.h / 2 < G.box.y + G.box.h,
      T = texts.filter(inB),
      mid = q => [q.x + q.w / 2, q.y + q.h / 2];
    /* Spieler: geschlossene runde oder eckige Form mit Kürzel darin */
    const M = [];
    for (const q of L)
      if (
        q.k === 's' &&
        q.sub.length === 1 &&
        q.w > 0.03 * G.w &&
        q.w < 0.12 * G.w &&
        Math.abs(q.w - q.h) < 0.12 * q.w &&
        (q.sub[0].z || q.sub[0].p.length > 30)
      ) {
        const e = q.sub[0].p,
          [cx, cy] = mid(q),
          closed = q.sub[0].z || hyp(e[0][0] - e[e.length - 1][0], e[0][1] - e[e.length - 1][1]) < 2;
        const round = e.length < 5 || e.every(p => Math.abs(hyp(p[0] - cx, p[1] - cy) / (q.w / 2) - 1) < 0.45);
        const l = T.find(
          t =>
            t.s.trim().length <= 3 &&
            t.x + t.w / 2 > q.x &&
            t.x + t.w / 2 < q.x + q.w &&
            t.y + t.h * 0.55 > q.y &&
            t.y + t.h * 0.55 < q.y + q.h &&
            !t.used
        );
        if (closed && round && (l || q.sub[0].r) && !M.some(m => hyp(m.x - cx, m.y - cy) < 2)) {
          if (l) l.used = 1;
          M.push({ x: cx, y: cy, r: q.w / 2, c: q.c, t: l ? l.s.trim().toUpperCase() : '', src: q });
        }
      }
    if (M.length < 3) return null;
    const r = med(M.map(m => m.r)),
      src = new Set(M.map(m => m.src));
    /* Pfeilspitzen, durchgezogene und gestrichelte Stücke, Bälle */
    const tips = [],
      seg = [],
      balls = [];
    const key = q => q.sub[0].p.map(p => p.map(v => Math.round(v)).join()).join(';'),
      black = new Set(L.filter(q => q.k === 'f' && q.sub.length === 1).map(key));
    for (const q of L) {
      if (src.has(q) || G.lines.includes(q)) continue;
      const brown = q.c[0] > q.c[1] * 1.6 && q.c[0] < 200 && q.c[1] > q.c[2] + 30 && !M.some(m => same(m.c, q.c));
      if (brown) {
        if (q.k === 'f' && q.sub.length === 1 && q.w > 0.7 * r && q.w < 3.5 * r && q.h < 3.5 * r && q.h > 0.7 * r) {
          const [x, y] = mid(q);
          if (!balls.some(b => hyp(b.x - x, b.y - y) < r)) balls.push({ x, y });
          continue;
        }
      }
      if (q.k === 's')
        for (const u of q.sub) {
          const p = u.p;
          if (q.sub.length === 1 && p.length === 3 && black.has(key(q)) && q.w < 1.6 * r && q.h < 1.6 * r) {
            tips.push({ x: p[1][0], y: p[1][1], c: q.c });
            continue;
          }
          if (u.z || p.length < 2) continue;
          if (!M.some(m => same(m.c, q.c)) && !brown) continue;
          if (p.reduce((s, a, i) => (i ? s + hyp(a[0] - p[i - 1][0], a[1] - p[i - 1][1]) : 0), 0) < 0.12 * r) continue;
          seg.push({ p: p.slice(), c: q.c, d: false, brown });
        }
      else if (q.k === 'f' && (brown || M.some(m => same(m.c, q.c)))) {
        const c = q.sub.map(u => {
          let a = 1e9,
            b = 1e9,
            e = -1e9,
            f = -1e9;
          for (const [x, y] of u.p) {
            a = Math.min(a, x);
            e = Math.max(e, x);
            b = Math.min(b, y);
            f = Math.max(f, y);
          }
          return [(a + e) / 2, (b + f) / 2, Math.max(e - a, f - b)];
        });
        if (c.some(k => k[2] > 1.4 * r)) continue;
        seg.push({ p: c.map(k => [k[0], k[1]]), c: q.c, d: true, brown });
      }
    }
    /* Einzelne Striche derselben Linie zusammenfassen */
    const D = [],
      near = (a, b, t) => hyp(a[0] - b[0], a[1] - b[1]) < t;
    for (const s of seg) {
      const l = D[D.length - 1];
      if (l && !s.brown && s.d && l.d && same(l.c, s.c, 6) && near(l.p[l.p.length - 1], s.p[0], 1.25 * r)) l.p.push(...s.p);
      else D.push(s);
    }
    D.forEach(s => {
      if (s.d)
        for (const e of [0, 1]) {
          const E = e ? s.p[s.p.length - 1] : s.p[0],
            t = tips.find(q => same(q.c, s.c) && near([q.x, q.y], E, 0.9 * r));
          if (t) e ? s.p.push([t.x, t.y]) : s.p.unshift([t.x, t.y]);
        }
    });
    const X = v => +Math.max(0.3, Math.min(W - 0.3, (v - G.x) / sx)).toFixed(1),
      Yd = v => (los - v) / sy,
      yd = p => ({ x: (p[0] - G.x) / sx, y: Yd(p[1]) });
    const take = (from, tol, col, L0, dir) => {
      let b = null,
        k = 1e9;
      for (const s of L0) {
        if (!same(s.c, col)) continue;
        for (const e of [0, 1]) {
          const q = e ? s.p[s.p.length - 1] : s.p[0],
            d = hyp(q[0] - from[0], q[1] - from[1]) + (s.d ? 0.35 * r : 0) + (e ? 0.05 * r : 0);
          if (d < tol + (s.d ? 0.35 * r : 0) && d < k) {
            k = d;
            b = { s, p: e ? s.p.slice().reverse() : s.p.slice() };
          }
        }
      }
      if (b) L0.splice(L0.indexOf(b.s), 1);
      return b;
    };
    const simp = (p, e) => {
      const o = rdp(
        p.map(q => [(q[0] - G.x) / sx, Yd(q[1])]),
        e
      );
      return o.map(q => ({ x: q[0], y: q[1] }));
    };
    /* Gezackte Linie (Stagger Release): begradigen, die Zacken kosten Zeit statt Weg */
    const zag = p => {
      const Q = rdp(
        p.map(q => [(q[0] - G.x) / sx, Yd(q[1])]),
        0.12
      );
      let b = null,
        i = 1;
      while (i < Q.length - 1) {
        let j = i,
          sg = 0,
          turns = 0;
        while (j < Q.length - 1) {
          const a = Q[j - 1],
            c = Q[j],
            d = Q[j + 1],
            l1 = hyp(c[0] - a[0], c[1] - a[1]),
            l2 = hyp(d[0] - c[0], d[1] - c[1]),
            cr = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / (l1 * l2 || 1);
          if (Math.abs(cr) < 0.35 || (sg && Math.sign(cr) === sg) || (j > i && l1 > 1.4) || l2 > 1.6) break;
          sg = Math.sign(cr);
          turns++;
          j++;
        }
        if (turns >= 4 && (!b || turns > b.n)) b = { i, j, n: turns };
        i = Math.max(i + 1, j);
      }
      if (!b) return { p, wait: 0 };
      const back = q => [q[0] * sx + G.x, los - q[1] * sy];
      return {
        p: Q.slice(0, b.i)
          .concat(Q.slice(b.j - (b.j === Q.length - 1 ? 0 : 0)))
          .map(back),
        wait: Math.min(0.8, Math.max(0.3, Math.round(b.n * 0.8) / 10))
      };
    };
    const ending = R => {
      let sit = false;
      for (let n = 0; n < 3 && R.length > 2; n++) {
        const [a, b, c] = R.slice(-3),
          l = hyp(c.x - b.x, c.y - b.y),
          l0 = hyp(b.x - a.x, b.y - a.y),
          co = ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / (l * l0 || 1);
        if (co < -0.2 && l < 3.2 && !(l0 < l && R.length > 3)) {
          sit = true;
          if (l < 1.1) {
            R.pop();
            continue;
          }
        }
        break;
      }
      return sit ? 'sit' : 'go';
    };
    const fix = q => ({
      x: +Math.max(0.3, Math.min(W - 0.3, q.x)).toFixed(1),
      y: +(q.y >= 1 ? q.y : q.y <= 0 ? q.y - 0.5 : 1.5 * q.y - 0.5).toFixed(1)
    });
    const pool = D.filter(s => !s.brown),
      players = M.map(m => {
        const o = { x: X(m.x), y: +(Yd(m.y) - 0.5).toFixed(1), t: m.t, route: [], motion: null, via: [], alts: [], end: 'go', raw: m };
        if (Yd(m.y) < -0.5) o.y = +Yd(m.y).toFixed(1);
        return o;
      });
    for (const o of players) {
      const m = o.raw,
        c = m.c;
      let at = [m.x, m.y],
        n = 0,
        pts = [at],
        first = true;
      const parts = [];
      for (;;) {
        const solid = pool.filter(s => !s.d);
        let b = take(at, first ? 1.35 * r : parts[parts.length - 1].d ? 1.3 * r : 0.45 * r, c, solid);
        if (!b) {
          const mo = parts.length === 0 || (parts.every(p => p.d) && !parts.some(p => p.p.some(q => Yd(q[1]) > 0.8)));
          if (mo || (o.t === 'Q' && parts.every(p => p.d)))
            b = take(
              at,
              1.6 * r,
              c,
              pool.filter(s => s.d)
            );
        }
        if (!b || n++ > 60) break;
        pool.splice(pool.indexOf(b.s), 1);
        parts.push({ d: b.s.d, p: b.p });
        at = b.p[b.p.length - 1];
        first = false;
      }
      let mv = 0;
      while (mv < parts.length && parts[mv].d) mv++;
      const all = parts.length && mv === parts.length; // nur gestrichelt: das ist die Route
      if (mv && !all && o.t !== 'Q') {
        const v = simp([[m.x, m.y], ...parts.slice(0, mv).flatMap(p => p.p)], 0.5)
          .slice(1)
          .map(fix);
        o.motion = { x: v[v.length - 1].x, y: Math.min(-0.5, v[v.length - 1].y) };
        o.via = v.slice(0, -1).map(q => ({ x: q.x, y: Math.min(-0.5, q.y) }));
        parts.splice(0, mv);
        pts = [parts[0].p[0]];
      }
      o.dashed = !!all;
      if (parts.length) {
        const z = zag(pts.concat(...parts.map(p => p.p)));
        o.wait = z.wait;
        const R = simp(z.p, 0.4);
        o.end = ending(R);
        if (R[R.length - 1].y < -1.5) o.end = 'sit';
        /* Endpunkt im Backfield: dort auf den Ball warten */ o.R = R;
      } else o.R = [yd([m.x, m.y])];
    }
    /* Übrige gestrichelte Stücke sind Optionen: an der passenden Stelle der Route anhängen */
    for (const o of players) {
      const m = o.raw;
      const seat = p => {
        const q = yd(p),
          R = o.R;
        let b = [hyp((q.x - R[0].x) * sx, (q.y - R[0].y) * sy) * 0.98, 0, 0];
        for (let i = 1; i < R.length; i++) {
          const dx = R[i].x - R[i - 1].x,
            dy = R[i].y - R[i - 1].y,
            u = Math.max(0, Math.min(1, ((q.x - R[i - 1].x) * dx + (q.y - R[i - 1].y) * dy) / (dx * dx + dy * dy || 1))),
            d = hyp((q.x - R[i - 1].x - dx * u) * sx, (q.y - R[i - 1].y - dy * u) * sy);
          if (d < b[0] - 0.5) b = [d, i, u];
        }
        return b;
      };
      for (let n = 0; n < 6; n++) {
        let B = null;
        for (const s of pool) {
          if (!same(s.c, m.c)) continue;
          for (const e of [0, 1]) {
            const p = e ? s.p[s.p.length - 1] : s.p[0],
              z = seat(p),
              tol = z[1] ? 1.2 * r : 2.2 * r;
            if (z[0] < tol && (!B || z[0] + e * 0.4 * r < B.z[0])) B = { s, z, p: e ? s.p.slice().reverse() : s.p.slice() };
          }
        }
        if (!B) break;
        pool.splice(pool.indexOf(B.s), 1);
        let at = B.p[B.p.length - 1];
        for (;;) {
          const c = take(
            at,
            1.1 * r,
            m.c,
            pool.filter(s => s.d === B.s.d)
          );
          if (!c) break;
          pool.splice(pool.indexOf(c.s), 1);
          B.p.push(...c.p);
          at = c.p[c.p.length - 1];
        }
        let [, i, u] = B.z;
        const R = o.R,
          A = i ? { x: R[i - 1].x + (R[i].x - R[i - 1].x) * u, y: R[i - 1].y + (R[i].y - R[i - 1].y) * u } : R[0];
        const zz = zag(B.p),
          q = simp(zz.p, 0.4),
          alt = [A, ...(hyp(q[0].x - A.x, q[0].y - A.y) < 1 ? q.slice(1) : q)],
          end = ending(alt);
        if (alt.reduce((s, k, j) => (j ? s + hyp(k.x - alt[j - 1].x, k.y - alt[j - 1].y) : 0), 0) < 1.3) continue;
        if (i) {
          const l = hyp(R[i].x - R[i - 1].x, R[i].y - R[i - 1].y);
          if (u * l < 0.8) i--;
          else if ((1 - u) * l >= 0.8) {
            R.splice(i, 0, A);
            o.alts.forEach(z => {
              if (z.k >= i) z.k++;
            });
          }
        }
        if (R.length > 1 || i === 0) o.alts.push({ k: i, route: alt.slice(1).map(fix), end, wait: zz.wait });
      }
    }
    const notes = [];
    for (const o of players) {
      o.route = o.R.slice(1).map(fix);
      if (!o.route.length && o.alts.length) {
        const a = o.alts.shift();
        o.route = a.route;
        o.end = a.end;
        o.alts = o.alts.filter(z => z.k === 0);
      }
      o.alts = o.alts.slice(0, 3);
    }
    const isDef = o => o.y > 0.8,
      off = players.filter(o => !isDef(o)),
      F = players.filter(isDef);
    /* Ball-Symbole ergeben den Ballweg */
    let steps = [];
    const Qp = off.find(o => o.t === 'Q' || o.t === 'QB') || null;
    const link = D.filter(s => s.brown && s.p.length > 2).map(s =>
      [s.p[0], s.p[s.p.length - 1]].map(e => {
        let n = balls.findIndex(b => hyp(b.x - e[0], b.y - e[1]) < 2.2 * r);
        if (n < 0) {
          n = balls.length;
          balls.push({ x: e[0], y: e[1] });
        }
        return n;
      })
    );
    if (link.length && Qp) {
      const adj = balls.map((a, i) =>
        balls.map((b, j) => i !== j && link.some(l => (l[0] === i && l[1] === j) || (l[0] === j && l[1] === i)))
      );
      const qz = Qp.R[Qp.R.length - 1],
        qe = b =>
          hyp(b.x - Qp.raw.x, b.y - Qp.raw.y) + (Qp.R.length > 1 && hyp(b.x - qz.x * sx - G.x, b.y - los + qz.y * sy) < 2.2 * r ? 1e4 : 0),
        ends = balls
          .map((b, i) => i)
          .filter(i => adj[i].filter(Boolean).length === 1)
          .sort((a, b) => qe(balls[a]) - qe(balls[b]));
      if (ends.length) {
        const seq = [ends[0]];
        for (;;) {
          const nx = adj[seq[seq.length - 1]].findIndex((v, j) => v && !seq.includes(j));
          if (nx < 0) break;
          seq.push(nx);
        }
        const who = (b, no) => {
          let w = null,
            k = 1e9;
          for (const o of off) {
            if (o === no) continue;
            const L = [
              [o.raw.x, o.raw.y],
              ...(o.motion ? [...o.via, o.motion] : []).concat(o.R).map(q => [q.x * sx + G.x, los - q.y * sy])
            ];
            for (let i = 0; i < L.length; i++) {
              let d = hyp(b.x - L[i][0], b.y - L[i][1]);
              if (i) {
                const a = L[i - 1],
                  dx = L[i][0] - a[0],
                  dy = L[i][1] - a[1],
                  u = Math.max(0, Math.min(1, ((b.x - a[0]) * dx + (b.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
                d = Math.min(d, hyp(b.x - a[0] - dx * u, b.y - a[1] - dy * u));
              }
              if (d < k) {
                k = d;
                w = o;
              }
            }
          }
          return w;
        };
        let h = Qp;
        seq.forEach((b, i) => {
          const w = i ? who(balls[b], h) : who(balls[b]);
          if (w && w !== h) {
            steps.push({ k: i ? 'pitch' : 'handoff', to: w });
            h = w;
          }
        });
      }
    }
    let lane = null;
    const back = off.filter(
      o => o !== Qp && o.y > -1.5 && !o.motion && o.route.length && o.route.every(q => q.y < -0.4) && o.route[o.route.length - 1].y < -3
    );
    if (!steps.length && Qp && back.length === 1 && Qp.route.some(q => q.y > 0)) {
      steps = [{ k: 'pitch', to: back[0] }];
      notes.push('Ballweg vermutet: Rückwärtspass auf ' + back[0].t);
    } else if (steps.length)
      notes.push('Ballweg erkannt: ' + steps.map(q => (q.k === 'pitch' ? 'Pitch ' : 'Handoff ') + q.to.t).join(', '));
    else if (Qp && Qp.route.some(q => q.y > 0)) {
      const m = off.filter(o => o !== Qp && !o.motion && o.y < -1.5 && Math.abs(o.x - Qp.x) < 4)[0];
      if (m) {
        lane = m;
        notes.push(`Zwei im Backfield: Calls für QB und ${m.t} angelegt`);
      } else notes.push('QB läuft über die Linie, Ballweg ergänzen');
    }
    if (!steps.length && Qp) {
      const c = off.find(o => o.motion && Math.abs(o.motion.x - Qp.x) < 3.5 && o.route.length);
      if (c) notes.push(`${c.t} kreuzt den QB: Handoff oder Fake im Ballweg ergänzen`);
    }
    if (off.length < 5 && !F.length) notes.push(`Nur ${off.length} von 5 Spielern erkannt`);
    const na = off.filter(o => o.alts.length).length;
    if (na) notes.push(`${na} mit gecallter Option`);
    const zw = off.filter(o => o.wait).map(o => o.t);
    if (zw.length) notes.push('Stagger Release: ' + zw.join(', '));
    const lost = pool.filter(s =>
      s.d ? s.p.length > 2 : hyp(s.p[0][0] - s.p[s.p.length - 1][0], s.p[0][1] - s.p[s.p.length - 1][1]) > 1.5 * r
    ).length;
    if (lost) notes.push(`${lost} Linie(n) nicht zugeordnet`);
    const rest = T.filter(t => !t.used),
      head = rest.filter(t => t.y + t.h / 2 < box.y),
      body = rest.filter(t => t.y + t.h / 2 >= box.y);
    return {
      box,
      name: head
        .sort((a, b) => a.x - b.x)
        .map(t => t.s)
        .join(' ')
        .trim(),
      body,
      rec: {
        players: off,
        lane,
        defense: F,
        notes,
        steps: steps.map(q => ({ k: q.k, to: q.to })),
        scale: { sx, sy, how: 'Vektor' },
        los: los - box.y,
        x0: G.x - box.x,
        off: 0,
        lw: 2,
        conf: 1,
        vec: true
      }
    };
  }
  const API = { split, rects, crop, analyze, assign, prims, vector };
  if (typeof module !== 'undefined') module.exports = API;
  root.Recog = API;
})(typeof self !== 'undefined' ? self : globalThis);
