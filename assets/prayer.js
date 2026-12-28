/* Prayer times widget (Aladhan API, no key) */
(function () {
  var box = document.getElementById('prayer-widget');
  if (!box) return;
  var names = { Fajr: 'ഫജ്ർ', Sunrise: 'സൂര്യോദയം', Dhuhr: 'ളുഹ്ർ', Asr: 'അസർ', Maghrib: 'മഗ്‌രിബ്', Isha: 'ഇശാ' };
  var order = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  var places = {
    kerala: { label: 'കേരളം (കോഴിക്കോട്)', city: 'Kozhikode', country: 'India', method: 3 },
    makkah: { label: 'മക്ക', city: 'Makkah', country: 'Saudi Arabia', method: 4 },
    madinah: { label: 'മദീന', city: 'Madinah', country: 'Saudi Arabia', method: 4 },
    riyadh: { label: 'റിയാദ്', city: 'Riyadh', country: 'Saudi Arabia', method: 4 }
  };
  var sel = box.querySelector('#prayer-place');
  var list = box.querySelector('.prayer-list');
  var nextEl = box.querySelector('.prayer-next');
  var timer = null;
  function fmt(t) {
    var p = t.split(':'); var h = +p[0], m = p[1];
    var ap = h >= 12 ? 'PM' : 'AM'; var h12 = h % 12 || 12;
    return h12 + ':' + m + ' ' + ap;
  }
  function render(timings, label) {
    var now = new Date();
    var rows = '', nextName = null, nextAt = null;
    order.forEach(function (k) {
      var t = (timings[k] || '').slice(0, 5);
      if (!t) return;
      var p = t.split(':'); var at = new Date(now); at.setHours(+p[0], +p[1], 0, 0);
      var isNext = false;
      if (!nextAt && at > now && k !== 'Sunrise') { nextAt = at; nextName = k; isNext = true; }
      rows += '<li class="prayer-item' + (isNext ? ' is-next' : '') + '"><span>' + names[k] + '</span><strong>' + fmt(t) + '</strong></li>';
    });
    list.innerHTML = rows;
    if (!nextAt) { /* after Isha: tomorrow Fajr */
      var f = (timings.Fajr || '05:00').slice(0, 5).split(':');
      nextAt = new Date(now); nextAt.setDate(nextAt.getDate() + 1); nextAt.setHours(+f[0], +f[1], 0, 0);
      nextName = 'Fajr';
    }
    clearInterval(timer);
    var tick = function () {
      var diff = nextAt - new Date();
      if (diff < 0) { load(); return; }
      var h = Math.floor(diff / 3600000), m = Math.floor(diff % 3600000 / 60000), s = Math.floor(diff % 60000 / 1000);
      nextEl.textContent = 'അടുത്തത്: ' + names[nextName] + ' — ' + (h ? h + ' മണിക്കൂർ ' : '') + m + ' മിനിറ്റ് ' + s + ' സെക്കൻഡ് (' + label + ')';
    };
    tick(); timer = setInterval(tick, 1000);
  }
  function fail() {
    list.innerHTML = '';
    nextEl.textContent = 'നമസ്കാര സമയം ഇപ്പോൾ കിട്ടിയില്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കുക.';
  }
  function load() {
    var key = sel.value;
    try { localStorage.setItem('manaara-prayer-place', key); } catch (e) {}
    if (key === 'geo') {
      if (!navigator.geolocation) { fail(); return; }
      nextEl.textContent = 'സ്ഥലം കണ്ടെത്തുന്നു…';
      navigator.geolocation.getCurrentPosition(function (pos) {
        var url = 'https://api.aladhan.com/v1/timings?latitude=' + pos.coords.latitude + '&longitude=' + pos.coords.longitude + '&method=3';
        fetch(url).then(function (r) { return r.json(); }).then(function (d) { render(d.data.timings, 'നിങ്ങളുടെ സ്ഥലം'); }).catch(fail);
      }, fail, { timeout: 8000 });
      return;
    }
    var pl = places[key] || places.kerala;
    nextEl.textContent = 'സമയം എടുക്കുന്നു…';
    var url = 'https://api.aladhan.com/v1/timingsByCity?city=' + encodeURIComponent(pl.city) + '&country=' + encodeURIComponent(pl.country) + '&method=' + pl.method;
    fetch(url).then(function (r) { return r.json(); }).then(function (d) { render(d.data.timings, pl.label); }).catch(fail);
  }
  try { var saved = localStorage.getItem('manaara-prayer-place'); if (saved) sel.value = saved; } catch (e) {}
  sel.addEventListener('change', load);
  load();
})();
