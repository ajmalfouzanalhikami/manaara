(function () {
  var p = document.querySelector('.progress');
  if (p) {
    var tick = function () {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      var y = h.scrollTop || document.body.scrollTop;
      p.style.width = (max > 0 ? (y / max) * 100 : 0) + '%';
    };
    addEventListener('scroll', tick, { passive: true });
    addEventListener('resize', tick);
    tick();
  }
  var c = document.querySelector('.copy-link');
  if (c && navigator.clipboard) {
    c.addEventListener('click', function () {
      navigator.clipboard.writeText(location.href).then(function () {
        var t = c.textContent;
        c.textContent = 'പകർത്തി';
        setTimeout(function () { c.textContent = t; }, 1600);
      });
    });
  }
  var box = document.getElementById('q'), out = document.getElementById('results');
  if (box && out) {
    var idx = null;
    var render = function (items) {
      if (!items.length) { out.innerHTML = '<li class="empty">ഒന്നും കണ്ടെത്തിയില്ല.</li>'; return; }
      out.innerHTML = items.map(function (i) {
        return '<li class="card"><a href="' + i.path + '"><span class="card-title">' + i.title +
          '</span><span class="card-desc">' + i.desc + '</span></a></li>';
      }).join('');
    };
    var run = function () {
      var v = box.value.trim().toLowerCase();
      if (!v) { out.innerHTML = ''; return; }
      var words = v.split(/\s+/);
      render(idx.filter(function (i) {
        var hay = (i.title + ' ' + i.desc + ' ' + i.sec + ' ' + (i.k || '') + ' ' + i.path).toLowerCase();
        return words.every(function (w) { return hay.indexOf(w) > -1; });
      }).slice(0, 24));
    };
    var start = function () {
      var m = location.search.match(/[?&]q=([^&]*)/);
      if (m) { box.value = decodeURIComponent(m[1].replace(/\+/g, ' ')); box.dispatchEvent(new Event('input')); }
    };
    box.addEventListener('input', function () {
      if (!idx) { fetch('/search-index.json').then(function (r) { return r.json(); }).then(function (d) { idx = d; run(); }); return; }
      run();
    });
    if (location.search) start();
  }
})();

/* quiz: answers explained, points kept on this device */
(function () {
  var get = function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  var set = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var TOTAL = 'manaara-points';
  document.querySelectorAll('.quiz').forEach(function (quiz) {
    var key = quiz.getAttribute('data-quiz');
    var easy = parseInt(quiz.getAttribute('data-easy'), 10) || 5;
    var hard = parseInt(quiz.getAttribute('data-hard'), 10) || 10;
    var doneKey = 'manaara-quiz-' + key;
    var ptsKey = doneKey + '-pts';
    var done = get(doneKey, {});
    var earned = get(ptsKey, 0);
    var scoreEl = quiz.querySelector('.qz-pts');
    if (scoreEl) scoreEl.textContent = earned;
    quiz.querySelectorAll('.qz').forEach(function (q, idx) {
      var right = parseInt(q.getAttribute('data-a'), 10);
      var pts = q.getAttribute('data-lvl') === 'hard' ? hard : easy;
      var details = q.querySelector('.qz-a');
      var labels = q.querySelectorAll('.qz-opts label');
      q.querySelectorAll('input[type=radio]').forEach(function (input) {
        input.addEventListener('change', function () {
          var chosen = parseInt(input.value, 10);
          labels.forEach(function (l, i) { l.classList.remove('is-right', 'is-wrong'); if (i === right) l.classList.add('is-right'); });
          if (chosen !== right) input.parentNode.classList.add('is-wrong');
          if (details) details.open = true;
          if (!done[idx]) {
            done[idx] = true; set(doneKey, done);
            if (chosen === right) {
              earned += pts; set(ptsKey, earned);
              set(TOTAL, (get(TOTAL, 0) || 0) + pts);
              if (scoreEl) scoreEl.textContent = earned;
            }
          }
        });
      });
    });
  });
})();

/* Arabic course: wrap Arabic runs, fold the answer block, mark the reader's place */
(function () {
  var art = document.querySelector('.art-body');
  if (!art) return;
  var AR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF][\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF\s\u064B-\u0652\u0670\u06D6-\u06ED]*/g;
  var walker = document.createTreeWalker(art, NodeFilter.SHOW_TEXT, null);
  var nodes = [], n;
  while ((n = walker.nextNode())) { if (AR.test(n.nodeValue)) nodes.push(n); AR.lastIndex = 0; }
  nodes.forEach(function (node) {
    if (node.parentNode.closest('code, pre, .ar')) return;
    var frag = document.createDocumentFragment(), text = node.nodeValue, last = 0, m;
    AR.lastIndex = 0;
    while ((m = AR.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      var span = document.createElement('span'); span.className = 'ar'; span.textContent = m[0].trim();
      frag.appendChild(span);
      if (m[0] !== m[0].trim()) frag.appendChild(document.createTextNode(' '));
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  });
  art.querySelectorAll('h2').forEach(function (h) {
    if (!/^ഉത്തരങ്ങൾ/.test(h.textContent.trim())) return;
    var box = document.createElement('details'); box.className = 'answers';
    var sum = document.createElement('summary'); sum.textContent = 'ഉത്തരങ്ങൾ കാണുക'; box.appendChild(sum);
    var sib = h.nextElementSibling; h.parentNode.removeChild(h);
    while (sib && sib.tagName !== 'H2') { var nx = sib.nextElementSibling; box.appendChild(sib); sib = nx; }
    art.appendChild(box);
  });
  var slug = location.pathname.replace(/\/$/, '').split('/').pop();
  if (slug) { try { localStorage.setItem('manaara-lesson', slug); } catch (e) {} }
  var here = null; try { here = localStorage.getItem('manaara-lesson'); } catch (e) {}
  if (here) { var link = document.querySelector('.lesson-list a[data-lesson="' + here + '"]'); if (link) link.classList.add('is-here'); }
})();

/* phone menu */
(function(){
  var btn = document.querySelector('.menu-btn'), drawer = document.getElementById('tree-drawer');
  if (!btn || !drawer) return;
  var head = btn.closest('.site-head');
  function set(open){ drawer.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    if (head) head.classList.toggle('menu-open', open); }
  btn.addEventListener('click', function(){ set(drawer.hidden); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && !drawer.hidden) set(false); });
})();

/* exercises: tap an option, see the result at once, keep a running score */
(function(){
  document.querySelectorAll('.ex').forEach(function(box){
    var board = { ok: box.querySelector('.ex-ok'), no: box.querySelector('.ex-no'), pts: box.querySelector('.ex-pts') };
    var right = 0, wrong = 0, points = 0;
    function paint(){
      if (board.ok) board.ok.textContent = right;
      if (board.no) board.no.textContent = wrong;
      if (board.pts) board.pts.textContent = points;
    }
    box.querySelectorAll('.ex-q').forEach(function(q){
      var correct = parseInt(q.dataset.a, 10), worth = parseInt(q.dataset.pts, 10) || 5;
      var btns = Array.prototype.slice.call(q.querySelectorAll('.ex-o'));
      var fb = q.querySelector('.ex-fb'), note = q.querySelector('.ex-e');
      btns.forEach(function(b){
        b.addEventListener('click', function(){
          if (q.dataset.done) return;
          q.dataset.done = '1';
          var picked = parseInt(b.dataset.i, 10);
          btns.forEach(function(x){ x.disabled = true; });
          var answerText = btns[correct] ? btns[correct].textContent : '';
          if (picked === correct) {
            b.classList.add('is-ok');
            right++; points += worth;
            fb.className = 'ex-fb ok';
            fb.textContent = 'ശരി. ' + worth + ' പോയിന്റ്.';
          } else {
            b.classList.add('is-no');
            if (btns[correct]) btns[correct].classList.add('is-ok');
            wrong++;
            fb.className = 'ex-fb no';
            fb.textContent = 'തെറ്റ്. ശരിയുത്തരം: ' + answerText;
          }
          if (note && note.textContent.trim()) note.hidden = false;
          paint();
        });
      });
    });
    paint();
  });
})();

/* kids exercise: one click, marked at once, points kept for the page */
(function () {
  document.querySelectorAll('.ex').forEach(function (ex) {
    var score = 0;
    var scoreEl = ex.querySelector('.ex-score');
    ex.querySelectorAll('.ex-q').forEach(function (q) {
      var right = parseInt(q.getAttribute('data-a'), 10);
      var pts = parseInt(q.getAttribute('data-pts'), 10) || 0;
      var fb = q.querySelector('.ex-fb');
      var opts = q.querySelectorAll('.ex-o');
      opts.forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (q.classList.contains('done')) return;
          q.classList.add('done');
          var i = parseInt(btn.getAttribute('data-i'), 10);
          var ok = i === right;
          opts.forEach(function (b) {
            b.disabled = true;
            if (parseInt(b.getAttribute('data-i'), 10) === right) b.classList.add('is-right');
          });
          if (!ok) btn.classList.add('is-wrong');
          if (fb) fb.textContent = ok ? 'ശരി.' : 'അല്ല. ശരിയുത്തരം പച്ചയിൽ കാണിച്ചിരിക്കുന്നു.';
          var e = q.querySelector('.ex-e');
          if (e) e.hidden = false;
          if (ok) score += pts;
          if (scoreEl) scoreEl.textContent = score;
        });
      });
    });
  });
})();
