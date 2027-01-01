const E = Engine,
  W = E.W,
  $ = (s, r) => (r || document).querySelector(s),
  $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const VERSION = '2.10.1',
  phone = () => innerWidth <= 760,
  coarse = matchMedia('(pointer:coarse)').matches,
  HIT = coarse ? 1.6 : 1; // größere Trefferfläche für Finger
const main = $('#main'),
  clone = o => JSON.parse(JSON.stringify(o)),
  uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s =>
  String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (v, d = 1) =>
    Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '–' /* Seltenes erscheint nie als „0 %“, fast Sicheres nie als „100 %“ */,
  pc = v => (!Number.isFinite(v) ? '–' : v > 0 && v < 0.005 ? '<1 %' : v < 1 && v >= 0.995 ? '>99 %' : Math.round(v * 100) + ' %'),
  pm = v => '±' + Math.max(1, Math.round(v * 100));
/* Farben der Oberfläche auf dem Canvas: dunkel als Standard, hell für draußen bei Sonne */
const TH = {
  dark: {
    col: { Q: '#ffffff', X: '#4da3ff', Y: '#ff8a33', Z: '#2ee56b', C: '#ff6fb5' },
    on: '#0a100d',
    def: '#b9a2ff',
    rush: '#ff6262',
    defBg: '#141b18',
    ring: '#ffffff',
    sel: '#ffd400',
    turf: '#17301f',
    turf2: '#1a3623',
    end: '#0f4a30',
    norun: '#3a3a1c',
    yd: '#ffffff2e',
    hash: '#ffffff3d',
    txt: '#a9c2b2',
    edge: '#ffffff80',
    los: '#ffffff',
    rl: '#b9a2ff',
    bg: '#0c1310',
    ball: '#b5581c',
    tag: '#ffd400',
    tagT: '#141400',
    eye: '#ffd400',
    mid: '#26332c',
    out: '#0a120d',
    run: '#ffd400',
    trail: '#ffe97a',
    pos: '#2f86f0',
    neg: '#e5484d',
    inc: '#c9d6ce',
    ghost: '#c9d6ce',
    thumb: '#17301f'
  },
  light: {
    col: { Q: '#111713', X: '#0b5fd0', Y: '#c23f00', Z: '#00731a', C: '#c4157a' },
    on: '#ffffff',
    def: '#5a35d6',
    rush: '#c1121f',
    defBg: '#ffffff',
    ring: '#ffffff',
    sel: '#0d1310',
    turf: '#eef3ea',
    turf2: '#e4ecdf',
    end: '#cfe0cd',
    norun: '#f7e9bd',
    yd: '#a3afa0',
    hash: '#8b9888',
    txt: '#4a554e',
    edge: '#3b463f',
    los: '#0d1310',
    rl: '#5a35d6',
    bg: '#ffffff',
    ball: '#7a3b10',
    tag: '#0d1310',
    tagT: '#ffffff',
    eye: '#0d1310',
    mid: '#efefef',
    out: '#d5ddd2',
    run: '#c23f00',
    trail: '#7a3b10',
    pos: '#257de0',
    neg: '#ec4647',
    inc: '#555555',
    ghost: '#4d5449',
    thumb: '#eef3ea'
  }
};
const theme = () => (document.documentElement.dataset.th === 'light' ? 'light' : 'dark'),
  CF = "'Barlow C', system-ui";
const COL = {};
let DCOL = '',
  C = TH.dark;
const useTheme = () => {
  C = TH[theme()];
  Object.assign(COL, C.col);
  DCOL = C.def;
};
useTheme();
let st = null,
  tab = 'off',
  tool = 'draw',
  sel = { off: null, def: null },
  selP = 'X',
  selW = -1,
  selD = null,
  undo = [],
  calib = null;
let ana = { res: null, metric: 'succ', cell: null, running: false, n: 200, fav: true, stale: false },
  stopSim = null;
