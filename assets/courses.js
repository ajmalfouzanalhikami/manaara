/* Courses progress + certificate; Hijri date; community ask form */
(function () {
  /* Hijri date (Umm al-Qura) */
  document.querySelectorAll('.hijri-today').forEach(function (el) {
    try {
      el.textContent = new Intl.DateTimeFormat('ml-IN-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    } catch (e) { el.textContent = ''; }
  });

  /* course progress */
  var KEY = 'manaara-course-progress';
  function get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  document.querySelectorAll('.course-card').forEach(function (card) {
    var id = card.getAttribute('data-course');
    var boxes = card.querySelectorAll('.course-check');
    var bar = card.querySelector('.nr-progress i');
    var meta = card.querySelector('.course-meta');
    var paint = function () {
      var done = get()[id] || [];
      var n = 0;
      boxes.forEach(function (b) {
        b.checked = done.indexOf(b.value) > -1;
        if (b.checked) n++;
        b.closest('li').classList.toggle('course-done', b.checked);
      });
      if (bar) bar.style.width = (boxes.length ? n / boxes.length * 100 : 0) + '%';
      if (meta) meta.textContent = n + ' / ' + boxes.length + ' പാഠങ്ങൾ കഴിഞ്ഞു' + (n === boxes.length && n ? ' — മുഴുവൻ കഴിഞ്ഞു, അൽഹംദുലില്ലാഹ്!' : '');
      var cert = card.querySelector('.cert-box');
      if (cert) cert.hidden = !(n === boxes.length && n);
    };
    boxes.forEach(function (b) {
      b.addEventListener('change', function () {
        var all = get(); var done = all[id] || [];
        if (b.checked && done.indexOf(b.value) < 0) done.push(b.value);
        if (!b.checked) done = done.filter(function (x) { return x !== b.value; });
        all[id] = done; set(all); paint();
      });
    });
    var printBtn = card.querySelector('.cert-print');
    if (printBtn) printBtn.addEventListener('click', function () {
      var name = (card.querySelector('.cert-name').value || '').trim() || 'വിദ്യാർത്ഥി';
      card.querySelector('.cert-who').textContent = name;
      card.querySelector('.cert-date').textContent = new Date().toLocaleDateString('ml-IN');
      window.print();
    });
    paint();
  });

  /* community ask form: WhatsApp / email, no backend */
  var form = document.getElementById('ask-form');
  if (form) {
    var build = function () {
      var name = form.querySelector('#ask-name').value.trim();
      var topic = form.querySelector('#ask-topic').value;
      var q = form.querySelector('#ask-q').value.trim();
      return 'മനാറ — ചോദ്യം\nവിഷയം: ' + topic + '\n' + (name ? 'പേര്: ' + name + '\n' : '') + 'ചോദ്യം: ' + q;
    };
    form.querySelector('#ask-wa').addEventListener('click', function () {
      if (!form.querySelector('#ask-q').value.trim()) { alert('ചോദ്യം എഴുതുക'); return; }
      window.open('https://wa.me/918592889845?text=' + encodeURIComponent(build()), '_blank', 'noopener');
    });
    form.querySelector('#ask-mail').addEventListener('click', function () {
      if (!form.querySelector('#ask-q').value.trim()) { alert('ചോദ്യം എഴുതുക'); return; }
      location.href = 'mailto:?subject=' + encodeURIComponent('മനാറ — ചോദ്യം') + '&body=' + encodeURIComponent(build());
    });
  }
  /* course detail view ?course=<id> */
  var wanted = new URLSearchParams(location.search).get('course');
  if (wanted) {
    var found = false;
    document.querySelectorAll('.course-card').forEach(function (card) {
      var show = card.getAttribute('data-course') === wanted;
      card.hidden = !show; if (show) found = true;
    });
    var back = document.querySelector('.course-back');
    if (back && found) back.hidden = false;
  }
})();
