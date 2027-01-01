/* Hilfen für die Tests: parallele Läufe auf allen Kernen */
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'),
  os = require('os');
exports.isMain = isMainThread;
/* map(datei, aufgaben): ruft exports.job(aufgabe) aus der Datei in mehreren Threads auf, Ergebnis in Reihenfolge */
if (!isMainThread && workerData && workerData.jobFile) {
  const f = require(workerData.jobFile).job;
  parentPort.on('message', ([i, j]) => parentPort.postMessage([i, f(j)]));
}
exports.map = (file, jobs) =>
  new Promise((ok, no) => {
    const out = [],
      q = jobs.map((j, i) => [i, j]);
    let left = q.length;
    for (let k = 0; k < Math.min(os.cpus().length, jobs.length); k++) {
      const w = new Worker(__filename, { workerData: { jobFile: file } }),
        next = () => (q.length ? w.postMessage(q.shift()) : w.terminate());
      w.on('message', ([i, r]) => {
        out[i] = r;
        if (!--left) ok(out);
        next();
      });
      w.on('error', no);
      next();
    }
  });
exports.mirror = o => {
  const W = 25,
    q = JSON.parse(JSON.stringify(o)),
    f = a => {
      if (a && a.x != null) a.x = W - a.x;
    };
  q.players.forEach(k => {
    f(k);
    f(k.motion);
    f(k.zone);
    (k.via || []).forEach(f);
    (k.route || []).forEach(f);
    (k.alts || []).forEach(a => a.route.forEach(f));
    if (/^#/.test(k.target)) k.target = '#' + (5 - +k.target[1]);
  });
  return q;
};
let fail = 0;
exports.ok = (n, v, i = '') => {
  console.log(v ? 'ok    ' : 'FEHLER', n, i);
  if (!v) {
    fail++;
    process.exitCode = 1;
  }
};
/* z-Wert zweier Quoten */
exports.z2 = (a, na, b, nb) => {
  const p = (a + b) / (na + nb);
  return (a / na - b / nb) / Math.sqrt(p * (1 - p) * (1 / na + 1 / nb) || 1);
};
