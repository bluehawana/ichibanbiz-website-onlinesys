// The calendars page: show how many times the calendars have been downloaded, and count each download.
(function () {
  var el = document.getElementById('kal-count'); if (!el) return;
  var total = 0;
  function en() { return document.documentElement.lang === 'en'; }
  function show() { if (!total) return; el.hidden = false; el.textContent = en() ? '\uD83C\uDF81 Downloaded ' + total + ' times so far \u2014 thank you!' : '\uD83C\uDF81 Nedladdad ' + total + ' g\u00e5nger hittills \u2014 tack!'; }
  fetch('/api/kalender/downloads').then(function (r) { return r.json(); }).then(function (d) { total = d.total || 0; show(); }).catch(function () {});
  document.querySelectorAll('a.kal[download]').forEach(function (a) {
    a.addEventListener('click', function () {
      fetch('/api/kalender/downloads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: a.getAttribute('href') }), keepalive: true })
        .then(function (r) { return r.json(); }).then(function (d) { if (d.total) { total = d.total; show(); } }).catch(function () {});
    });
  });
  if (window.I18N && window.I18N.onChange) window.I18N.onChange(show);
})();
