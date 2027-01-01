/* ---------- Bausteine: Segment-Buttons und Auswahl-Sheet ----------
   Das <select> bleibt unsichtbar die Datenquelle. Wenige kurze Optionen werden Segmente, lange Listen öffnen ein Sheet. */
const pickText = s => (s.selectedOptions[0] ? s.selectedOptions[0].textContent : '');
function choose(s, v) {
  if (s.value === v) return;
  s.value = v;
  s.dispatchEvent(new Event('change', { bubbles: true }));
}
function pickSheet(s) {
  const d = $('#pick'),
    O = [...s.options],
    l = s.closest('label'),
    t = s.dataset.t || s.getAttribute('aria-label') || s.title || (l ? l.firstChild.textContent.trim() : '') || 'Auswahl';
  d.innerHTML = `<div class="grab"></div><div class="shh"><h2>${esc(t)}</h2><button data-x>Schließen</button></div>${O.length > 12 ? '<input type="search" placeholder="Suchen" aria-label="Suchen">' : ''}<div class="opts" role="listbox">${O.map((o, i) => `<button role="option" data-i="${i}" aria-selected="${o.selected}" class="${o.selected ? 'on' : ''}">${esc(o.textContent)}</button>`).join('')}</div>`;
  $('[data-x]', d).onclick = () => d.close();
  d.onclick = e => {
    if (e.target === d) d.close();
  };
  const B = $$('[data-i]', d);
  B.forEach(
    b =>
      (b.onclick = () => {
        d.close();
        choose(s, O[+b.dataset.i].value);
      })
  );
  const q = $('input', d);
  if (q)
    q.oninput = () => {
      const w = q.value.trim().toLowerCase();
      B.forEach(b => (b.hidden = !b.textContent.toLowerCase().includes(w)));
    };
  d.showModal();
  if (coarse && document.activeElement) document.activeElement.blur();
  const c = $('.on', d);
  if (c) c.scrollIntoView({ block: 'center' });
}
function dress(s, noSeg) {
  const O = [...s.options],
    seg =
      !noSeg &&
      (O.length <= 4 || 'seg' in s.dataset) &&
      O.length > 1 &&
      O.reduce((n, o) => n + o.textContent.length + 3, 0) <= (s.closest('.row') ? 20 : 44) &&
      !s.classList.contains('nosg'),
    b = document.createElement(seg ? 'div' : 'button');
  s.classList.add('src');
  s.tabIndex = -1;
  s.setAttribute('aria-hidden', 'true');
  const name = s.getAttribute('aria-label') || s.title || (s.closest('label') ? s.closest('label').firstChild.textContent.trim() : '');
  b._s = s;
  if (seg) {
    b.className = 'seg';
    b.setAttribute('role', 'radiogroup');
    b.setAttribute('aria-label', name);
    O.forEach(o => {
      const k = document.createElement('button');
      k.type = 'button';
      k.textContent = o.textContent;
      k.setAttribute('role', 'radio');
      k.onclick = () => choose(s, o.value);
      b.append(k);
    });
  } else {
    b.type = 'button';
    b.className = 'pickb';
    b.append(document.createElement('span'));
    b.setAttribute('aria-haspopup', 'dialog');
    b.onclick = () => pickSheet(s);
  }
  b.sync = () => {
    if (seg)
      [...b.children].forEach((k, i) => {
        const on = O[i].selected;
        k.classList.toggle('on', on);
        k.setAttribute('aria-checked', on);
        k.disabled = s.disabled;
      });
    else {
      const t = pickText(s);
      if (b.textContent !== t) b.firstChild.textContent = t;
      b.disabled = s.disabled;
      b.setAttribute('aria-label', (name ? name + ': ' : '') + t);
    }
  };
  b.sync();
  s.addEventListener('change', () => s._b.sync());
  s.after(b);
  s._b = b;
  if (seg && b.offsetWidth && [...b.children].some(k => k.scrollWidth > k.clientWidth + 1)) {
    b.remove();
    dress(s, true);
  }
} // passt nicht: lieber Auswahl-Sheet als abgeschnittene Wörter
const dressAll = () => $$('select').forEach(s => ('raw' in s.dataset ? 0 : s._b ? s._b.sync() : dress(s)));
new MutationObserver(L => {
  if (
    L.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.tagName === 'SELECT' || (n.querySelector && n.querySelector('select')))))
  )
    dressAll();
}).observe(document.body, { childList: true, subtree: true });
