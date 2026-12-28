/* നമസ്കാര സമയം — കേരളത്തിലെ ജില്ലകൾക്ക്, ബ്രൗസറിൽ തന്നെ കണക്കാക്കുന്നു.
   No network, no third-party script. Standard astronomical formulae.
   Method: Fajr 18°, Isha 18° (Indian subcontinent convention),
   Asr shadow factor 1 (Shafi'i), sunrise/sunset at 0.833° below the horizon. */
(function () {
  'use strict';

  var CITIES = [
    { k: 'tvm', ml: 'തിരുവനന്തപുരം', d: 'തിരുവനന്തപുരം', lat: 8.5241, lng: 76.9366 },
    { k: 'klm', ml: 'കൊല്ലം', d: 'കൊല്ലം', lat: 8.8932, lng: 76.6141 },
    { k: 'pta', ml: 'പത്തനംതിട്ട', d: 'പത്തനംതിട്ട', lat: 9.2648, lng: 76.7870 },
    { k: 'alp', ml: 'ആലപ്പുഴ', d: 'ആലപ്പുഴ', lat: 9.4981, lng: 76.3388 },
    { k: 'ktm', ml: 'കോട്ടയം', d: 'കോട്ടയം', lat: 9.5916, lng: 76.5222 },
    { k: 'idk', ml: 'ഇടുക്കി', d: 'ഇടുക്കി (പൈനാവ്)', lat: 9.7500, lng: 76.9700 },
    { k: 'ekm', ml: 'എറണാകുളം (കൊച്ചി)', d: 'എറണാകുളം', lat: 9.9312, lng: 76.2673 },
    { k: 'tcr', ml: 'തൃശൂർ', d: 'തൃശൂർ', lat: 10.5276, lng: 76.2144 },
    { k: 'pkd', ml: 'പാലക്കാട്', d: 'പാലക്കാട്', lat: 10.7867, lng: 76.6548 },
    { k: 'mlp', ml: 'മലപ്പുറം', d: 'മലപ്പുറം', lat: 11.0510, lng: 76.0711 },
    { k: 'clt', ml: 'കോഴിക്കോട്', d: 'കോഴിക്കോട്', lat: 11.2588, lng: 75.7804 },
    { k: 'wyd', ml: 'വയനാട് (കൽപ്പറ്റ)', d: 'വയനാട്', lat: 11.6086, lng: 76.0830 },
    { k: 'knr', ml: 'കണ്ണൂർ', d: 'കണ്ണൂർ', lat: 11.8745, lng: 75.3704 },
    { k: 'ksd', ml: 'കാസർകോട്', d: 'കാസർകോട്', lat: 12.5000, lng: 74.9900 }
  ];

  var TZ = 5.5; /* Asia/Kolkata, no daylight saving */

  function deg(x) { return x * Math.PI / 180; }
  function rad(x) { return x * 180 / Math.PI; }
  function sin(x) { return Math.sin(deg(x)); }
  function cos(x) { return Math.cos(deg(x)); }
  function tan(x) { return Math.tan(deg(x)); }
  function acot(x) { return rad(Math.atan(1 / x)); }
  function fix(a, b) { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; }
  function fixAngle(a) { return fix(a, 360); }

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }

  /* sun position: declination and equation of time, in degrees/minutes */
  function sun(jd) {
    var D = jd - 2451545.0;
    var g = fixAngle(357.529 + 0.98560028 * D);
    var q = fixAngle(280.459 + 0.98564736 * D);
    var L = fixAngle(q + 1.915 * sin(g) + 0.020 * sin(2 * g));
    var e = 23.439 - 0.00000036 * D;
    var RA = rad(Math.atan2(cos(e) * sin(L), cos(L))) / 15;
    RA = fix(RA, 24);
    var decl = rad(Math.asin(sin(e) * sin(L)));
    var eqt = q / 15 - RA;
    if (eqt > 12) eqt -= 24;
    if (eqt < -12) eqt += 24;
    return { decl: decl, eqt: eqt };
  }

  /* time when the sun is at `angle` below the horizon, before/after noon */
  function tAngle(angle, lat, decl, before) {
    var c = (-sin(angle) - sin(lat) * sin(decl)) / (cos(lat) * cos(decl));
    if (c > 1 || c < -1) return null;
    var t = rad(Math.acos(c)) / 15;
    return before ? -t : t;
  }

  function asrAngle(lat, decl) {
    return -acot(1 + tan(Math.abs(lat - decl)));
  }

  function hours(d) {
    var h = Math.floor(d), m = Math.round((d - h) * 60);
    if (m === 60) { m = 0; h += 1; }
    return { h: h % 24, m: m };
  }

  function timesFor(city, date) {
    var jd = julian(date.getFullYear(), date.getMonth() + 1, date.getDate()) - TZ / 24;
    var s = sun(jd);
    var noon = 12 + TZ - city.lng / 15 - s.eqt;
    noon = fix(noon, 24);
    var fajr = noon + tAngle(18, city.lat, s.decl, true);
    var rise = noon + tAngle(0.833, city.lat, s.decl, true);
    var set = noon + tAngle(0.833, city.lat, s.decl, false);
    var asr = noon + tAngle(asrAngle(city.lat, s.decl), city.lat, s.decl, false);
    var isha = noon + tAngle(18, city.lat, s.decl, false);
    return {
      fajr: hours(fajr), sunrise: hours(rise), dhuhr: hours(noon + 1 / 60),
      asr: hours(asr), maghrib: hours(set), isha: hours(isha)
    };
  }

  function two(n) { return n < 10 ? '0' + n : '' + n; }
  function label(t) {
    var h = t.h % 12; if (h === 0) h = 12;
    return h + ':' + two(t.m) + ' ' + (t.h >= 12 ? 'PM' : 'AM');
  }
  function mins(t) { return t.h * 60 + t.m; }

  var ORDER = [
    ['fajr', 'ഫജ്ർ'], ['sunrise', 'സൂര്യോദയം'], ['dhuhr', 'ളുഹ്ർ'],
    ['asr', 'അസർ'], ['maghrib', 'മഗ്‌രിബ്'], ['isha', 'ഇശ']
  ];

  function nearest(lat, lng) {
    var best = CITIES[0], bd = 1e9;
    for (var i = 0; i < CITIES.length; i++) {
      var c = CITIES[i];
      var dx = (c.lat - lat) * 111, dy = (c.lng - lng) * 111 * Math.cos(deg(lat));
      var d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function render(box) {
    var sel = box.querySelector('[data-prayer-city]');
    var list = box.querySelector('[data-prayer-list]');
    var next = box.querySelector('[data-prayer-next]');
    var geoBtn = box.querySelector('[data-prayer-geo]');
    var city = CITIES[0];
    try {
      var saved = localStorage.getItem('manaara-city');
      for (var i = 0; i < CITIES.length; i++) if (CITIES[i].k === saved) city = CITIES[i];
    } catch (e) {}
    if (sel) {
      sel.innerHTML = CITIES.map(function (c) {
        return '<option value="' + c.k + '">' + c.ml + '</option>';
      }).join('');
      sel.value = city.k;
      sel.addEventListener('change', function () {
        for (var i = 0; i < CITIES.length; i++) if (CITIES[i].k === sel.value) city = CITIES[i];
        try { localStorage.setItem('manaara-city', city.k); } catch (e) {}
        paint();
      });
    }
    if (geoBtn && navigator.geolocation) {
      geoBtn.hidden = false;
      geoBtn.addEventListener('click', function () {
        geoBtn.disabled = true;
        navigator.geolocation.getCurrentPosition(function (p) {
          city = nearest(p.coords.latitude, p.coords.longitude);
          if (sel) sel.value = city.k;
          try { localStorage.setItem('manaara-city', city.k); } catch (e) {}
          paint();
          geoBtn.disabled = false;
        }, function () { geoBtn.disabled = false; }, { timeout: 8000 });
      });
    }

    function paint() {
      var now = new Date();
      var t = timesFor(city, now);
      if (list) {
        list.innerHTML = ORDER.map(function (o) {
          return '<li><span class="p-n">' + o[1] + '</span><span class="p-t">' + label(t[o[0]]) + '</span></li>';
        }).join('');
      }
      if (next) {
        var nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
        var upcoming = null;
        for (var i = 0; i < ORDER.length; i++) {
          if (ORDER[i][0] === 'sunrise') continue;
          if (mins(t[ORDER[i][0]]) > nowMin) { upcoming = ORDER[i]; break; }
        }
        if (!upcoming) upcoming = ['fajr', 'ഫജ്ർ'];
        var target = mins(t[upcoming[0]]);
        if (target <= nowMin) target += 24 * 60;
        var left = Math.round(target - nowMin);
        var hh = Math.floor(left / 60), mm = left % 60;
        next.textContent = 'അടുത്തത് ' + upcoming[1] + ' · ' + label(t[upcoming[0]]) +
          ' · ഇനി ' + (hh ? hh + ' മണിക്കൂർ ' : '') + mm + ' മിനിറ്റ്';
      }
    }
    paint();
    setInterval(paint, 30000);
  }

  function fillTable() {
    var tb = document.querySelector('[data-prayer-table]');
    if (!tb) return;
    var today = new Date();
    tb.innerHTML = CITIES.map(function (c) {
      var t = timesFor(c, today);
      return '<tr><th scope="row">' + c.d + '</th><td>' + label(t.fajr) + '</td><td>' + label(t.sunrise) +
        '</td><td>' + label(t.dhuhr) + '</td><td>' + label(t.asr) + '</td><td>' + label(t.maghrib) +
        '</td><td>' + label(t.isha) + '</td></tr>';
    }).join('');
  }

  function wireMap() {
    var nodes = document.querySelectorAll('.kl-d');
    if (!nodes.length) return;
    var sel = document.querySelector('[data-prayer-city]');
    function pick(k) {
      for (var i = 0; i < CITIES.length; i++) {
        if (CITIES[i].k === k) {
          try { localStorage.setItem('manaara-city', k); } catch (e) {}
          if (sel) { sel.value = k; sel.dispatchEvent(new Event('change')); }
          nodes.forEach(function (n) { n.setAttribute('aria-pressed', n.getAttribute('data-city') === k ? 'true' : 'false'); });
        }
      }
    }
    nodes.forEach(function (n) {
      n.addEventListener('click', function () { pick(n.getAttribute('data-city')); });
      n.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(n.getAttribute('data-city')); }
      });
    });
  }

  function boot() {
    fillTable();
    wireMap();
    var boxes = document.querySelectorAll('[data-prayer]');
    for (var i = 0; i < boxes.length; i++) render(boxes[i]);
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { timesFor: timesFor, CITIES: CITIES, label: label };
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.ManaaraPrayer = { timesFor: timesFor, CITIES: CITIES, label: label };
  }
})();
