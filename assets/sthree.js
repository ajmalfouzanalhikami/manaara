/* Manara women section interactive elements. All data localStorage only. */
(function () {
  'use strict';
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  /* ---------- 1. Daily dua / adhkar widget ---------- */
  var DUAS = [
    ['അല്ലാഹുവേ, എനിക്ക് ഉപകാരപ്രദമായ അറിവും, നല്ല ഉപജീവനവും, സ്വീകരിക്കപ്പെടുന്ന കർമ്മവും നൽകേണമേ.', 'ഇബ്നു മാജ 925'],
    ['അല്ലാഹുവേ, ഞാൻ നിന്നോട് ഇഹലോകത്തും പരലോകത്തും ക്ഷേമം ചോദിക്കുന്നു.', 'അബൂ ദാവൂദ് 5074'],
    ['എന്റെ റബ്ബേ, എനിക്ക് നിന്റെ പക്കൽ നിന്ന് നല്ല സന്താനത്തെ നൽകേണമേ.', 'ഖുർആൻ 3:38'],
    ['അല്ലാഹുവേ, എന്റെ ഹൃദയത്തെ നിന്റെ ദീനിൽ ഉറപ്പിച്ചു നിർത്തേണമേ.', 'തിർമിദി 3522'],
    ['അല്ലാഹുവേ, എനിക്ക് ക്ഷമയും നന്ദിയും നൽകേണമേ; എന്റെ കുടുംബത്തെ അനുഗ്രഹിക്കേണമേ.', 'ദുആ'],
    ['ലാ ഇലാഹ ഇല്ലാ അൻത, സുബ്ഹാനക, ഇന്നീ കുൻതു മിനള്ളാലിമീൻ.', 'തിർമിദി 3505'],
    ['അല്ലാഹുവേ, എന്റെ മാതാപിതാക്കൾക്ക് കരുണ ചെയ്യേണമേ, അവർ ചെറുപ്പത്തിൽ എന്നെ വളർത്തിയതുപോലെ.', 'ഖുർആൻ 17:24']
  ];
  var duaBox = document.getElementById('s-dua');
  if (duaBox) {
    var day = Math.floor(Date.now() / 86400000);
    var idx = day % DUAS.length;
    function showDua() {
      duaBox.querySelector('.s-dua-text').textContent = DUAS[idx][0];
      duaBox.querySelector('.s-dua-src').textContent = '(' + DUAS[idx][1] + ')';
    }
    showDua();
    duaBox.querySelector('.s-dua-next').addEventListener('click', function () { idx = (idx + 1) % DUAS.length; showDua(); });
    duaBox.querySelector('.s-dua-copy').addEventListener('click', function () {
      var t = DUAS[idx][0] + ' (' + DUAS[idx][1] + ') — മനാറ വനിതകൾക്ക്';
      if (navigator.clipboard) navigator.clipboard.writeText(t);
      this.textContent = 'പകർത്തി ✓'; var b = this; setTimeout(function () { b.textContent = 'പകർത്തുക'; }, 1500);
    });
    var wa = duaBox.querySelector('.s-dua-wa');
    wa.addEventListener('click', function () {
      window.open('https://wa.me/?text=' + encodeURIComponent(DUAS[idx][0] + ' (' + DUAS[idx][1] + ')'), '_blank', 'noopener');
    });
  }

  /* ---------- 2. Cycle + qada tracker (private, local only) ---------- */
  var tr = document.getElementById('s-tracker');
  if (tr) {
    var KEY = 'manaara-sthree-tracker';
    var data = LS.get(KEY, { starts: [], qadaFast: 0, doneFast: 0 });
    function hijri(d) {
      try { return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(d); }
      catch (e) { return ''; }
    }
    function render() {
      var today = new Date();
      var last = data.starts.length ? new Date(data.starts[data.starts.length - 1] + 'T00:00:00') : null;
      var cycle = '';
      if (data.starts.length >= 2) {
        var diffs = [];
        for (var i = 1; i < data.starts.length; i++) diffs.push((new Date(data.starts[i]) - new Date(data.starts[i - 1])) / 86400000);
        cycle = Math.round(diffs.reduce(function (a, b) { return a + b; }, 0) / diffs.length);
      }
      var next = last && cycle ? new Date(last.getTime() + cycle * 86400000) : null;
      tr.innerHTML =
        '<p class="s-tool-hijri">ഇന്ന് ഹിജ്‌റി: <strong>' + esc(hijri(today)) + '</strong></p>' +
        '<p class="s-tool-note">ഈ വിവരങ്ങൾ ഈ ഉപകരണത്തിൽ മാത്രം സൂക്ഷിക്കുന്നു. എങ്ങോട്ടും അയക്കുന്നില്ല.</p>' +
        '<label>ആർത്തവം തുടങ്ങിയ തീയതി <input type="date" id="s-tr-date"></label> ' +
        '<button type="button" class="s-btn" id="s-tr-add">ചേർക്കുക</button>' +
        (last ? '<p>അവസാനം തുടങ്ങിയത്: <strong>' + esc(data.starts[data.starts.length - 1]) + '</strong>' +
          (cycle ? ' · ശരാശരി cycle: <strong>' + cycle + ' ദിവസം</strong> · അടുത്തത് ഏകദേശം: <strong>' + next.toISOString().slice(0, 10) + '</strong>' : '') + '</p>' : '<p>ഇതുവരെ തീയതികൾ ചേർത്തിട്ടില്ല.</p>') +
        '<div class="s-qada"><h3>ഖളാ നോമ്പ്</h3>' +
        '<p>ബാക്കിയുള്ള ഖളാ: <strong>' + Math.max(0, data.qadaFast - data.doneFast) + '</strong> ദിവസം (ആകെ ' + data.qadaFast + ', വീട്ടിയത് ' + data.doneFast + ')</p>' +
        '<button type="button" class="s-btn" data-q="add">+1 ഖളാ ചേർക്കുക</button> ' +
        '<button type="button" class="s-btn" data-q="done">ഇന്ന് ഒന്ന് വീട്ടി ✓</button></div>' +
        '<p><button type="button" class="s-btn s-btn-danger" id="s-tr-clear">എല്ലാ വിവരങ്ങളും മായ്ക്കുക</button></p>';
      tr.querySelector('#s-tr-add').addEventListener('click', function () {
        var v = tr.querySelector('#s-tr-date').value;
        if (!v) return;
        if (data.starts.indexOf(v) < 0) { data.starts.push(v); data.starts.sort(); }
        LS.set(KEY, data); render();
      });
      tr.querySelectorAll('[data-q]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.q === 'add') data.qadaFast++;
          else if (data.doneFast < data.qadaFast) data.doneFast++;
          LS.set(KEY, data); render();
        });
      });
      tr.querySelector('#s-tr-clear').addEventListener('click', function () {
        if (confirm('എല്ലാ tracker വിവരങ്ങളും മായ്ക്കണോ?')) { data = { starts: [], qadaFast: 0, doneFast: 0 }; LS.set(KEY, data); render(); }
      });
    }
    render();
  }

  /* ---------- generic checklist with progress ---------- */
  function checklist(id, key, groups) {
    var box = document.getElementById(id);
    if (!box) return;
    var state = LS.get(key, {});
    var total = 0, done = 0;
    var html = '';
    groups.forEach(function (g) {
      html += '<h3>' + esc(g[0]) + '</h3><ul class="s-check">';
      g[1].forEach(function (item) {
        total++; if (state[item]) done++;
        html += '<li><label><input type="checkbox" data-item="' + esc(item) + '"' + (state[item] ? ' checked' : '') + '> ' + esc(item) + '</label></li>';
      });
      html += '</ul>';
    });
    box.innerHTML = '<p class="s-progress">പുരോഗതി: <strong>' + done + '/' + total + '</strong></p>' +
      '<div class="s-bar"><span style="width:' + (total ? Math.round(done * 100 / total) : 0) + '%"></span></div>' + html;
    box.querySelectorAll('input[type=checkbox]').forEach(function (c) {
      c.addEventListener('change', function () { state[c.dataset.item] = c.checked; LS.set(key, state); checklist(id, key, groups); });
    });
  }

  checklist('s-marriage', 'manaara-sthree-marriage', [
    ['വിവാഹത്തിന് മുമ്പ്', ['മഹ്‌ർ തുകയും സമയവും വ്യക്തമാക്കി', 'വലിയുടെ സമ്മതം', 'ഇരുവരുടെയും സമ്മതം ഉറപ്പാക്കി', 'ജോലി/പഠനം സംബന്ധിച്ച് സംസാരിച്ചു', 'താമസം എവിടെ എന്ന് തീരുമാനിച്ചു']],
    ['ദാമ്പത്യത്തിൽ', ['ദിവസവും സംസാരിക്കാൻ സമയം', 'ചെലവുകളുടെ പദ്ധതി', 'ബന്ധുക്കളോടുള്ള പെരുമാറ്റം', 'പിണക്കത്തിൽ മധ്യസ്ഥരെ നിശ്ചയിച്ചു', 'ഒരുമിച്ച് ദുആയും പഠനവും']],
    ['കുടുംബം', ['കുട്ടികളുടെ പഠന പദ്ധതി', 'മാതാപിതാക്കളെ സന്ദർശിക്കൽ', 'അയൽക്കാരോട് നല്ല ബന്ധം', 'സകാത്തും ദാനവും ക്രമമായി']]
  ]);

  /* ---------- reading paths ---------- */
  var rp = document.getElementById('s-paths');
  if (rp) {
    var PATHS = [
      ['അഖീദ പാത', [['സ്ത്രീയുടെ സ്ഥാനം', '../sthreeyude-sthanam/'], ['ഹിജാബ്', '../hijab/'], ['വസ്ത്രം എന്ത്', '../vasthram-enthu/']]],
      ['സ്ത്രീകളുടെ ഫിഖ്ഹ് പാത', [['ശുദ്ധി എന്ത്', '../shudhi-enthu/'], ['ആർത്തവം: അടിസ്ഥാനം', '../aarthavam/'], ['വുദൂ', '../wudu/'], ['സ്ത്രീയുടെ നമസ്കാരം', '../sthreeyude-namaskaram/'], ['ഖളാ നമസ്കാരവും നോമ്പും', '../qada-namaskaram-nombu/'], ['ഹജ്ജ്', '../hajj/']]],
      ['സീറത്ത് പാത', [['സഹാബിയ്യാത്ത്', '../sahabiyat-sthreekal/'], ['വനിതാരത്നങ്ങൾ', '../sahabiyat-profiles/'], ['ഹദീസ് പകർന്ന സ്ത്രീകൾ', '../hadith-pakarnna-sthreekal/']]]
    ];
    var state = LS.get('manaara-sthree-paths', {});
    rp.innerHTML = PATHS.map(function (p) {
      var done = p[1].filter(function (x) { return state[x[1]]; }).length;
      return '<section class="s-path"><h3>' + esc(p[0]) + ' <span class="s-path-n">' + done + '/' + p[1].length + '</span></h3>' +
        '<div class="s-bar"><span style="width:' + Math.round(done * 100 / p[1].length) + '%"></span></div><ul class="s-check">' +
        p[1].map(function (x) {
          return '<li><label><input type="checkbox" data-p="' + x[1] + '"' + (state[x[1]] ? ' checked' : '') + '></label> <a href="' + x[1] + '">' + esc(x[0]) + '</a></li>';
        }).join('') + '</ul></section>';
    }).join('');
    rp.querySelectorAll('input[type=checkbox]').forEach(function (c) {
      c.addEventListener('change', function () { state[c.dataset.p] = c.checked; LS.set('manaara-sthree-paths', state); location.reload(); });
    });
  }
})();
