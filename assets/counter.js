(function () {
  var API = 'https://manaara-counter.ocsioh.workers.dev';
  function set(id, v) { var n = document.getElementById(id); if (n) n.textContent = v; }
  function paint(d) {
    var el = document.getElementById('manaara-visits');
    if (!el) return;
    set('mv-total', d.views.toLocaleString('ml-IN'));
    set('mv-today', d.today.toLocaleString('ml-IN'));
    set('mv-people', d.visitors.toLocaleString('ml-IN'));
    var ow = document.getElementById('mv-online-wrap');
    if (ow) {
      if (d.online > 0) { set('mv-online', d.online); ow.hidden = false; }
      else { ow.hidden = true; }
    }
    el.hidden = false;
  }
  fetch(API + '/hit?p=' + encodeURIComponent(location.pathname), { mode: 'cors', credentials: 'omit', cache: 'no-store', keepalive: true })
    .then(function (r) { return r.json(); }).then(paint).catch(function () {});
  setInterval(function () {
    fetch(API + '/stats', { mode: 'cors', credentials: 'omit', cache: 'no-store' })
      .then(function (r) { return r.json(); }).then(paint).catch(function () {});
  }, 20000);
})();
