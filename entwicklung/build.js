// node build.js -> baut die eine Datei "Flag-Lab-5v5.html"
const fs = require('fs'),
  r = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
let h =
  r(
    'index.html'
  ); /* Die Oberfläche liegt je Bereich in einer Datei. Zusammen laufen sie in einem gemeinsamen Gültigkeitsbereich, die Nummern geben die Reihenfolge vor. */
const parts = fs
  .readdirSync(__dirname + '/src/app')
  .filter(f => f.endsWith('.js'))
  .sort();
const app = ("(function () {\n'use strict';\n" + parts.map(f => r('app/' + f)).join('\n') + '})();\n').replace('<!--HELP-->', () =>
  r('help.html')
    .replace('<!--RULES-->', () => r('rules.html'))
    .replace(/`/g, '\\`')
);
for (const [k, v] of [
  ['/*CSS*/', r('font.css') + r('style.css')],
  ['/*ENGINE*/', r('konstanten.js') + r('engine.js')],
  ['/*PLAYS*/', r('plays.js')],
  ['/*APP*/', app],
  ['/*RECOG*/', r('recog.js')],
  ['/*PDFMAIN*/', r('../vendor/pdf.min.js')],
  ['/*PDFWORK*/', r('../vendor/pdf.worker.min.js')]
]) {
  if (/<\/script/i.test(v)) throw Error('script-Tag in ' + k);
  h = h.replace(k, () => v);
}
fs.writeFileSync(__dirname + '/Flag-Lab-5v5.html', h);
console.log('OK', h.length);
/* Web-App für GitHub Pages: dieselbe Datei plus Kopfzeilen, Offline-Speicher und Symbole */
const w = f => __dirname + '/web/' + f,
  o = __dirname + '/github-pages/';
fs.mkdirSync(o, { recursive: true });
/* pdf.js liegt hier als eigene Datei und wird erst beim ersten Import geladen */
const slim = h.replace(/<script type="text\/plain" id="pdf(main|work)">[\s\S]*?<\/script>/g, '');
for (const f of ['pdf.min.js', 'pdf.worker.min.js']) fs.copyFileSync(__dirname + '/vendor/' + f, o + f);
const web = slim.replace('</title>', () => '</title>' + fs.readFileSync(w('head.html'), 'utf8').trim()),
  k = web.lastIndexOf('</body>');
fs.writeFileSync(o + 'index.html', web.slice(0, k) + fs.readFileSync(w('foot.html'), 'utf8') + web.slice(k));
fs.writeFileSync(o + '.nojekyll', '');
for (const f of fs.readdirSync(w(''))) if (!/\.html$/.test(f)) fs.copyFileSync(w(f), o + f);
