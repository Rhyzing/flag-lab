/* ---------- Routenbaum ---------- */
const TREE = {
  'Hitch 5': [[0, 5.8], [0.4, 5], 's'],
  'Curl 10': [[0, 10.5], [0.8, 9], 's'],
  'Comeback 12': [[0, 12.5], [-1.5, 11], 's'],
  Slant: [
    [0, 3],
    [7, 8.5]
  ],
  'Quick Out 5': [
    [0, 5],
    [-6, 5]
  ],
  'Out 10': [
    [0, 10],
    [-6, 10]
  ],
  'In / Dig 10': [
    [0, 10],
    [12, 10]
  ],
  'Drag / Shallow': [
    [2, 2.5],
    [16, 3.5]
  ],
  Flat: [
    [-2.5, 1.5],
    [-6, 2.5]
  ],
  Post: [
    [0, 9],
    [6, 20]
  ],
  Corner: [
    [0, 8],
    [-6, 15.5]
  ],
  Go: [[0, 24]],
  Wheel: [
    [-4, 2],
    [-5, 6],
    [-5, 22]
  ],
  'Post-Corner': [
    [0, 7],
    [2, 10],
    [-5, 18]
  ],
  Sluggo: [
    [0, 3],
    [2, 5],
    [1, 24]
  ],
  Whip: [
    [3, 4],
    [-4, 4.5]
  ],
  Seam: [
    [0, 6],
    [1, 24]
  ]
};
function setTree(q, n) {
  const s = q.motion || q,
    d = s.x < W / 2 ? 1 : -1,
    t = TREE[n];
  q.end = t[t.length - 1] === 's' ? 'sit' : 'go';
  q.option = 'none';
  q.route = t.filter(a => a !== 's').map(a => ({ x: E.clamp(s.x + a[0] * d, 0.7, W - 0.7), y: a[1] }));
}
function rdp(p, e) {
  if (p.length < 3) return p;
  const a = p[0],
    b = p[p.length - 1],
    l = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6;
  let k = 0,
    m = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = l < 0.01 ? Math.hypot(p[i].x - a.x, p[i].y - a.y) : Math.abs((b.x - a.x) * (a.y - p[i].y) - (a.x - p[i].x) * (b.y - a.y)) / l;
    if (d > m) {
      m = d;
      k = i;
    }
  }
  return m > e
    ? rdp(p.slice(0, k + 1), e)
        .slice(0, -1)
        .concat(rdp(p.slice(k), e))
    : [a, b];
}
