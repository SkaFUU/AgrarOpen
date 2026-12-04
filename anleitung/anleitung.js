// Menü am Handy und Suche über alle Kapitel (Index in suche.js, alles im Browser, kein fremder Dienst)
(function () {
  var knopf = document.querySelector('.menueknopf'), kopf = document.querySelector('.kopf');
  function hoehe() { document.documentElement.style.setProperty('--kopf', kopf.offsetHeight + 'px'); }
  hoehe(); window.addEventListener('resize', hoehe);
  function zu() { document.body.classList.remove('offen'); knopf.setAttribute('aria-expanded', 'false'); }
  knopf.addEventListener('click', function () { var auf = document.body.classList.toggle('offen'); knopf.setAttribute('aria-expanded', auf ? 'true' : 'false'); hoehe(); });
  document.querySelectorAll('.menue a').forEach(function (a) { a.addEventListener('click', zu); });

  var feld = document.getElementById('suche'), liste = document.getElementById('treffer'), daten = window.ANLEITUNG_SUCHE || [], wahl = -1;
  function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss'); }
  var index = daten.map(function (d) { return { d:d, k:norm(d.k), h:norm(d.h), t:norm(d.t) }; });
  function e(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function auszug(d, woerter) {
    var t = d.t, n = norm(t), p = -1;
    for (var i = 0; i < woerter.length && p < 0; i++) p = n.indexOf(woerter[i]);
    var von = Math.max(0, p - 50), s = (von ? '… ' : '') + t.slice(von, von + 150) + (von + 150 < t.length ? ' …' : '');
    var h = e(s);
    woerter.forEach(function (w) { if (w.length < 2) return; var nh = norm(h), pos = nh.indexOf(w); if (pos >= 0) h = h.slice(0, pos) + '<mark>' + h.slice(pos, pos + w.length) + '</mark>' + h.slice(pos + w.length); });
    return h;
  }
  function suchen() {
    var q = norm(feld.value.trim()); wahl = -1;
    if (q.length < 2) { liste.hidden = true; liste.innerHTML = ''; return; }
    var woerter = q.split(/\s+/);
    var treffer = index.map(function (x) {
      var p = 0;
      for (var i = 0; i < woerter.length; i++) {
        var w = woerter[i], an = false;
        if (x.h.indexOf(w) >= 0) { p += 5; an = true; }
        if (x.k.indexOf(w) >= 0) { p += 3; an = true; }
        if (x.t.indexOf(w) >= 0) { p += 1; an = true; }
        if (!an) return null;
      }
      return { x:x, p:p };
    }).filter(Boolean).sort(function (a, b) { return b.p - a.p; }).slice(0, 12);
    liste.innerHTML = treffer.length ? treffer.map(function (r) { var d = r.x.d; return '<a href="' + d.u + '"><b>' + e(d.h || d.k) + '</b><small>' + e(d.k) + '</small><br>' + auszug(d, woerter) + '</a>'; }).join('') : '<p>Nichts gefunden. Anderes Wort probieren, z. B. „Einladung“, „Dünger“, „Update“.</p>';
    liste.hidden = false;
  }
  feld.addEventListener('input', suchen);
  feld.addEventListener('focus', function () { if (feld.value.trim().length >= 2) suchen(); });
  feld.addEventListener('keydown', function (ev) {
    var a = liste.querySelectorAll('a');
    if (ev.key === 'Escape') { liste.hidden = true; feld.blur(); return; }
    if (!a.length) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); wahl = (wahl + (ev.key === 'ArrowDown' ? 1 : a.length - 1)) % a.length; a.forEach(function (x, i) { x.classList.toggle('an', i === wahl); }); a[wahl].scrollIntoView({ block:'nearest' }); }
    if (ev.key === 'Enter') { ev.preventDefault(); location.href = a[Math.max(wahl, 0)].getAttribute('href'); liste.hidden = true; zu(); }
  });
  liste.addEventListener('click', function () { liste.hidden = true; zu(); });
  document.addEventListener('click', function (ev) { if (!ev.target.closest('.suche')) liste.hidden = true; });
})();
