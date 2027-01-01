/* ---------- Spielfeld ---------- */
/* Skizze für das dunkle Feld: Helligkeit umkehren, Farbton behalten. Weißes Papier wird schwarz und verschwindet beim Aufhellen. */
const nights = new WeakMap();
function night(im) {
  let c = nights.get(im);
  if (c) return c;
  c = document.createElement('canvas');
  const s = Math.min(1, 1400 / im.naturalWidth);
  c.width = Math.max(1, Math.round(im.naturalWidth * s));
  c.height = Math.max(1, Math.round(im.naturalHeight * s));
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(im, 0, 0, c.width, c.height);
  const D = g.getImageData(0, 0, c.width, c.height),
    d = D.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = 255 - Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    d[i] += k;
    d[i + 1] += k;
    d[i + 2] += k;
  }
  g.putImageData(D, 0, 0);
  nights.set(im, c);
  return c;
}
class Field {
  constructor(cv) {
    this.c = cv;
    this.g = cv.getContext('2d');
    this.y0 = -9;
    this.y1 = 27;
    this.S = E.situation(st.sit);
  }
  get T() {
    return C;
  }
  fit() {
    const r = this.c.getBoundingClientRect(),
      d = window.devicePixelRatio || 1;
    const w = Math.max(50, r.width),
      h = Math.max(50, r.height);
    if (this.c.width !== Math.round(w * d) || this.c.height !== Math.round(h * d)) {
      this.c.width = Math.round(w * d);
      this.c.height = Math.round(h * d);
    }
    this.g.setTransform(d, 0, 0, d, 0, 0);
    this.w = w;
    this.h = h;
    this.k = this.full ? Math.min(w / (W + 0.6), h / (this.y1 - this.y0)) : Math.min((w - 20) / (W + 2.4), (h - 12) / (this.y1 - this.y0));
    this.ox = w / 2 - (W / 2) * this.k;
    this.oy = h / 2 + ((this.y1 + this.y0) / 2) * this.k;
  }
  X(x) {
    return this.ox + x * this.k;
  }
  Y(y) {
    return this.oy - y * this.k;
  }
  inv(ev) {
    const r = this.c.getBoundingClientRect();
    return { x: (ev.clientX - r.left - this.ox) / this.k, y: (this.oy - (ev.clientY - r.top)) / this.k };
  }
  grid(img) {
    const T = this.T,
      g = this.g,
      S = this.S,
      X = x => this.X(x),
      Y = y => this.Y(y);
    g.clearRect(0, 0, this.w, this.h);
    if (this.full) {
      g.fillStyle = T.out;
      g.fillRect(0, 0, this.w, this.h);
    }
    g.fillStyle = T.turf;
    g.fillRect(X(0), Y(S.back), W * this.k, (S.back - S.own + 10) * this.k);
    g.fillStyle = T.turf2;
    for (let a = 0; a < 50; a += 10) g.fillRect(X(0), Y(a + 5 - S.yard), W * this.k, 5 * this.k);
    g.fillStyle = T.end;
    g.fillRect(X(0), Y(S.back), W * this.k, 10 * this.k);
    g.fillRect(X(0), Y(S.own), W * this.k, 10 * this.k);
    const abs = v => v - S.yard;
    g.fillStyle = T.norun;
    g.fillRect(X(0), Y(abs(5)), W * this.k, 5 * this.k);
    g.fillRect(X(0), Y(abs(50)), W * this.k, 5 * this.k);
    if (img && img.src) {
      const im = image(img.src, () => this.redraw && this.redraw());
      if (im.complete && im.naturalWidth) {
        const dk = theme() === 'dark';
        g.globalAlpha = dk ? Math.min(1, img.op * 1.25) : img.op;
        if (dk) g.globalCompositeOperation = 'screen';
        g.drawImage(dk ? night(im) : im, X(img.x), Y(img.y), img.w * this.k, img.h * this.k);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.strokeStyle = T.yd;
    g.lineWidth = 1;
    g.fillStyle = T.txt;
    g.font = '600 13px ' + CF;
    g.textAlign = 'left';
    for (let a = 0; a <= 50; a += 5) {
      g.beginPath();
      g.moveTo(X(0), Y(abs(a)));
      g.lineTo(X(W), Y(abs(a)));
      g.stroke();
    }
    for (let y = 5; y < 40; y += 5) {
      g.fillText('+' + y, X(0.15), Y(y) - 3);
      g.strokeStyle = T.hash;
      g.beginPath();
      g.moveTo(X(0), Y(y));
      g.lineTo(X(1.2), Y(y));
      g.moveTo(X(W - 1.2), Y(y));
      g.lineTo(X(W), Y(y));
      g.stroke();
    }
    g.strokeStyle = T.edge;
    g.lineWidth = 1.5;
    g.strokeRect(X(0), Y(S.back), W * this.k, 70 * this.k);
    this.lb = [];
    const mark = (t, y) => this.lb.push([X(W - 0.2) - g.measureText(t).width, y - 12, X(W), y + 3]);
    const line = (a, t) => {
      mark(t, Y(abs(a)) - 4);
      g.lineWidth = 2;
      g.strokeStyle = T.edge;
      g.beginPath();
      g.moveTo(X(0), Y(abs(a)));
      g.lineTo(X(W), Y(abs(a)));
      g.stroke();
      g.fillStyle = T.txt;
      g.textAlign = 'right';
      g.fillText(t, X(W - 0.2), Y(abs(a)) - 4);
    };
    line(25, 'Mittellinie');
    line(50, 'Goalline');
    line(0, 'eigene Goalline');
    g.strokeStyle = T.los;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(X(0), Y(0));
    g.lineTo(X(W), Y(0));
    g.stroke();
    g.setLineDash([5, 5]);
    g.strokeStyle = T.rl;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(X(0), Y(7));
    g.lineTo(X(W), Y(7));
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = T.rl;
    g.textAlign = 'right';
    mark('Rush 7 yd', Y(7) - 4);
    g.fillText('Rush 7 yd', X(W - 0.2), Y(7) - 4);
  }
  /* Text so setzen, dass er keinen anderen überdeckt */
  put(t, x, y, al) {
    const g = this.g,
      w = g.measureText(t).width,
      x0 = al === 'right' ? x - w : x,
      L = (this.lb = this.lb || []),
      hit = y => L.some(b => x0 < b[2] && x0 + w > b[0] && y - 12 < b[3] && y + 3 > b[1]);
    for (const dy of [0, 24, -16, 40, -32])
      if (!hit(y + dy)) {
        y += dy;
        break;
      }
    L.push([x0, y - 12, x0 + w, y + 3]);
    g.textAlign = al;
    g.fillText(t, x, y);
  }
  path(pts, col, o) {
    o = o || {};
    if (pts.length < 2) return;
    const g = this.g;
    g.strokeStyle = g.fillStyle = col;
    g.globalAlpha = o.a || 1;
    g.lineWidth = o.w || 2.5;
    g.lineJoin = 'round';
    g.setLineDash(o.dash || []);
    g.beginPath();
    pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](this.X(p.x), this.Y(p.y)));
    if (this.glow) {
      const al = g.globalAlpha,
        w = g.lineWidth;
      for (const [m, k] of this.T === TH.light
        ? [[3, 0.8]]
        : calm()
          ? []
          : [
              [11, 0.13],
              [6, 0.24]
            ]) {
        if (this.T === TH.light) g.strokeStyle = '#fff';
        g.globalAlpha = al * k;
        g.lineWidth = w + m;
        g.stroke();
      }
      g.strokeStyle = col;
      g.globalAlpha = al;
      g.lineWidth = w;
    }
    g.stroke();
    g.setLineDash([]);
    const b = pts[pts.length - 1],
      a = pts[pts.length - 2],
      x = this.X(b.x),
      y = this.Y(b.y),
      t = Math.atan2(y - this.Y(a.y), x - this.X(a.x));
    g.beginPath();
    if (o.end === 'sit') {
      g.moveTo(x + 7 * Math.sin(t), y - 7 * Math.cos(t));
      g.lineTo(x - 7 * Math.sin(t), y + 7 * Math.cos(t));
      g.lineWidth = 4;
      g.stroke();
    } else if (o.end !== 'none') {
      g.moveTo(x + 9 * Math.cos(t), y + 9 * Math.sin(t));
      g.lineTo(x + 6 * Math.cos(t + 2.3), y + 6 * Math.sin(t + 2.3));
      g.lineTo(x + 6 * Math.cos(t - 2.3), y + 6 * Math.sin(t - 2.3));
      g.fill();
    }
    g.globalAlpha = 1;
  }
  man(p, col, label, o) {
    o = o || {};
    const T = this.T,
      g = this.g,
      x = this.X(p.x),
      y = this.Y(p.y),
      r = Math.max(9, this.k * 0.62);
    g.lineWidth = 2;
    g.fillStyle = o.def ? T.defBg : col;
    g.strokeStyle = o.def ? col : T.on;
    g.beginPath();
    if (o.def) g.roundRect ? g.roundRect(x - r, y - r, 2 * r, 2 * r, 3) : g.rect(x - r, y - r, 2 * r, 2 * r);
    else g.arc(x, y, r, 0, 7);
    g.fill();
    g.stroke();
    if (o.sel) {
      g.strokeStyle = T.sel;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, y, r + (o.def ? 7 : 4), 0, 7);
      g.stroke();
    }
    g.fillStyle = o.def ? col : T.on;
    g.font = `700 ${Math.round(r * (label.length > 1 ? 1.15 : 1.4))}px ${CF}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x, y + 0.5);
    g.textBaseline = 'alphabetic';
  }
  zone(z, on) {
    const g = this.g;
    g.fillStyle = g.strokeStyle = this.T.def;
    g.globalAlpha = on ? 0.26 : 0.12;
    g.beginPath();
    g.ellipse(this.X(z.x), this.Y(z.y), z.rx * this.k, z.ry * this.k, 0, 0, 7);
    g.fill();
    g.globalAlpha = on ? 0.9 : 0.4;
    g.lineWidth = 1;
    g.stroke();
    g.globalAlpha = 1;
  }
  play(p, o) {
    o = o || {};
    const T = this.T,
      col = T.col;
    for (const q of p.players) {
      const s = q.motion || q,
        c = col[q.id];
      if (q.motion) this.path([q, ...(q.via || []), q.motion], c, { dash: [4, 4], w: 2, end: q.mset ? 'sit' : 'none', a: o.a });
      (q.alts || []).forEach((a, i, L) => {
        this.path([a.k ? q.route[a.k - 1] || s : s, ...a.route], c, { dash: [3, 5], end: a.end, a: o.a, w: 2 });
        if (L.length > 1 && a.route.length) {
          const e = a.route[a.route.length - 1],
            g = this.g;
          g.font = '600 13px ' + CF;
          g.fillStyle = c;
          g.textAlign = 'center';
          g.fillText(i + 1, this.X(e.x) + 11, this.Y(e.y) + 4);
        }
      });
      if (q.route.length) this.path([s, ...q.route], c, { end: q.end, a: o.a, w: o.sel === q.id ? 3.5 : 2.5 });
      if (q.option !== 'none' && q.route.length && o.tx !== false) {
        const e = q.route[q.route.length - 1],
          g = this.g;
        g.fillStyle = c;
        g.font = '600 13px ' + CF;
        const rt = e.x > 18;
        this.put(q.option === 'choice' ? 'Choice' : 'Zone: setzen', this.X(e.x) + (rt ? -9 : 9), this.Y(e.y) - 8, rt ? 'right' : 'left');
      }
    }
    if (!o.noMen)
      for (const q of p.players) {
        this.man(q, col[q.id], q.id, { sel: o.sel === q.id });
        if (q.read) {
          const g = this.g,
            r = Math.max(9, this.k * 0.62),
            x = this.X(q.x) + (q.x > W - 2 ? -1 : 1) * (r * 0.75 + 5),
            y = this.Y(q.y) + r * 0.75 + 4;
          g.fillStyle = T.defBg;
          g.strokeStyle = T.los;
          g.lineWidth = 1.2;
          g.beginPath();
          g.arc(x, y, 7.5, 0, 7);
          g.fill();
          g.stroke();
          g.fillStyle = T.los;
          g.font = '700 12px ' + CF;
          g.textAlign = 'center';
          g.fillText(q.read, x, y + 3.5);
          if (q.hot) {
            const hx = x + (q.x > W - 2 ? -13 : 13);
            g.fillStyle = T.rush;
            g.beginPath();
            g.arc(hx, y, 7, 0, 7);
            g.fill();
            g.fillStyle = T.on;
            g.fillText(q.hot === 'man' ? 'M' : 'Z', hx, y + 3.5);
          }
        }
        const k = p.steps
          .map((s, i) => (s.to === q.id ? `${i + 1} ${KN[s.k]}${s.opt ? '?' : ''}` : ''))
          .filter(Boolean)
          .join(', ');
        if (k) {
          const g = this.g;
          g.font = '600 13px ' + CF;
          g.textAlign = 'center';
          const x = this.X(q.x),
            y = this.Y(q.y) + Math.max(9, this.k * 0.62) + 14,
            wd = g.measureText(k).width + 8;
          g.fillStyle = T.tag;
          g.fillRect(x - wd / 2, y - 10, wd, 15);
          g.fillStyle = T.tagT;
          g.fillText(k, x, y + 1);
        }
      }
  }
  defense(d, o) {
    o = o || {};
    const T = this.T,
      DC = T.def;
    for (const q of d.players) if (q.job === 'zone') this.zone(q.zone, o.sel === q.id);
    if (!o.noMen)
      for (const q of d.players) {
        if (q.job === 'zone') this.path([q, q.zone], DC, { a: 0.5, w: 1.5, dash: [3, 3], end: 'none' });
        if (q.job === 'rush') this.path([q, { x: q.x + (12.5 - q.x) * 0.45, y: q.y - 4.5 }], T.rush, { w: 2 });
        this.man(q, q.job === 'rush' ? T.rush : DC, q.label, { def: true, sel: o.sel === q.id });
        if (q.job === 'man') {
          const g = this.g;
          g.fillStyle = DC;
          g.font = '600 13px ' + CF;
          g.textAlign = 'center';
          g.fillText('Man' + (q.target !== 'auto' ? ' ' + q.target : ''), this.X(q.x), this.Y(q.y) - Math.max(9, this.k * 0.62) - 5);
        }
      }
  }
}
const imgs = {};
function image(src, cb) {
  let i = imgs[src];
  if (!i) {
    i = imgs[src] = new Image();
    i.onload = cb;
    i.src = src;
  }
  return i;
}
const cur = k => {
  const L = k === 'off' ? st.plays : st.defenses;
  return L.find(p => p.id === sel[k]) || ((sel[k] = L[0].id), L[0]);
};

/* Lupe beim Ziehen mit dem Finger: zeigt die Stelle unter dem Daumen versetzt und vergrößert */
function loupe(F, x, y, fx, fy) {
  const g = F.g,
    c = F.c,
    d = c.width / F.w,
    R = 58,
    z = 1.9,
    q = R / z;
  let cx = fx,
    cy = fy - 118;
  if (cy < R + 4) {
    cy = Math.max(R + 4, Math.min(fy, F.h - R - 4));
    cx = fx + (fx > F.w / 2 ? -118 : 118);
  }
  cx = Math.max(R + 4, Math.min(F.w - R - 4, cx));
  const t = loupe.c || (loupe.c = document.createElement('canvas')),
    n = Math.round(2 * R * d);
  t.width = t.height = n;
  const h = t.getContext('2d');
  h.fillStyle = F.T.bg;
  h.fillRect(0, 0, n, n);
  h.drawImage(c, (x - q) * d, (y - q) * d, 2 * q * d, 2 * q * d, 0, 0, n, n);
  g.save();
  g.beginPath();
  g.arc(cx, cy, R, 0, 7);
  g.clip();
  g.drawImage(t, cx - R, cy - R, 2 * R, 2 * R);
  g.strokeStyle = F.T.los;
  g.lineWidth = 1;
  g.beginPath();
  for (const [a, b] of [
    [-15, -5],
    [5, 15]
  ]) {
    g.moveTo(cx + a, cy);
    g.lineTo(cx + b, cy);
    g.moveTo(cx, cy + a);
    g.lineTo(cx, cy + b);
  }
  g.stroke();
  g.restore();
  g.strokeStyle = F.T.sel;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, R, 0, 7);
  g.stroke();
}
