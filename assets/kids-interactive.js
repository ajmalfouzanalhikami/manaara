/* Manara kids interactive layer 2026-12-28: mascot, flashcards, progress path,
   matching game, daily dua, stickers. No sound. Reduced-motion safe. */
(function () {
  'use strict';
  if (location.pathname.indexOf('/kids/') !== 0) return;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var STARS = 'manaara-kids-stars', STICK = 'manaara-kids-stickers';
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  /* ---------- mascot: crescent guide ---------- */
  var mascot, bubble;
  function buildMascot() {
    mascot = el('div', 'k-mascot');
    mascot.innerHTML =
      '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M68 12 A42 42 0 1 0 68 88 A33 33 0 1 1 68 12 Z" fill="#f2c14e" stroke="#c58a2b" stroke-width="3"/>' +
      '<circle cx="38" cy="44" r="4" fill="#26221a"/><circle cx="38" cy="60" r="4" fill="#26221a" opacity="0"/>' +
      '<path d="M30 58 Q38 66 47 58" fill="none" stroke="#26221a" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="28" cy="53" r="5" fill="#f6a5a5" opacity=".7"/>' +
      '<path d="M78 22 l2.5 6 6.5.5 -5 4.2 1.6 6.3 -5.6-3.6 -5.6 3.6 1.6-6.3 -5-4.2 6.5-.5 Z" fill="#1f6b5e"/></svg>';
    bubble = el('div', 'k-mascot-bubble');
    bubble.setAttribute('role', 'status');
    mascot.appendChild(bubble);
    mascot.setAttribute('aria-label', 'മനാറ കൂട്ടുകാരൻ');
    document.body.appendChild(mascot);
    mascot.addEventListener('click', function () {
      say(['അസ്സലാമു അലൈക്കും!', 'ഇന്ന് എന്ത് പഠിക്കാം?', 'നീ നന്നായി ചെയ്യുന്നുണ്ട്!', 'ഒരു ദുആ ചൊല്ലാമോ?'][Math.floor(Math.random() * 4)]);
      bounce();
    });
  }
  var sayTimer;
  function say(msg) {
    if (!bubble) return;
    bubble.textContent = msg; bubble.classList.add('show');
    clearTimeout(sayTimer); sayTimer = setTimeout(function () { bubble.classList.remove('show'); }, 3400);
  }
  function bounce() { if (!mascot || reduced) return; mascot.classList.remove('bounce'); void mascot.offsetWidth; mascot.classList.add('bounce'); }
  function wiggle() { if (!mascot || reduced) return; mascot.classList.remove('wiggle'); void mascot.offsetWidth; mascot.classList.add('wiggle'); }

  /* ---------- confetti stars ---------- */
  function confetti() {
    if (reduced) return;
    var c = el('canvas', 'k-confetti'); document.body.appendChild(c);
    c.width = innerWidth; c.height = innerHeight;
    var x = c.getContext('2d'), cols = ['#f2c14e', '#1f6b5e', '#c58a2b', '#e07a5f', '#5b8e7d'], ps = [];
    for (var i = 0; i < 90; i++) ps.push({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .4, s: 5 + Math.random() * 8, v: 2 + Math.random() * 3, r: Math.random() * 6.3, col: cols[i % cols.length] });
    var t0 = performance.now();
    (function frame(t) {
      x.clearRect(0, 0, c.width, c.height);
      ps.forEach(function (p) {
        p.y += p.v; p.r += .05; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.col;
        x.beginPath(); for (var j = 0; j < 5; j++) { var a = j * 1.2566 - 1.57, a2 = a + .628; x.lineTo(Math.cos(a) * p.s, Math.sin(a) * p.s); x.lineTo(Math.cos(a2) * p.s * .45, Math.sin(a2) * p.s * .45); }
        x.closePath(); x.fill(); x.restore();
      });
      if (t - t0 < 2600) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

  /* ---------- stickers ---------- */
  var STICKERS = {
    star: ['നക്ഷത്രം', '<path d="M50 8 l12 27 29 3 -22 20 6 29 -25-15 -25 15 6-29 -22-20 29-3 Z" fill="#f2c14e" stroke="#c58a2b" stroke-width="3"/>'],
    moon: ['ചന്ദ്രൻ', '<path d="M68 12 A42 42 0 1 0 68 88 A33 33 0 1 1 68 12 Z" fill="#f2c14e" stroke="#c58a2b" stroke-width="3"/>'],
    mosque: ['പള്ളി', '<path d="M22 88 V52 Q50 22 78 52 V88 Z" fill="#1f6b5e"/><path d="M50 24 V12" stroke="#c58a2b" stroke-width="4"/><circle cx="50" cy="9" r="5" fill="#f2c14e"/><path d="M42 88 V66 Q50 56 58 66 V88 Z" fill="#fff8ec"/>'],
    book: ['പുസ്തകം', '<path d="M50 26 Q34 14 16 18 V82 Q34 78 50 88 Q66 78 84 82 V18 Q66 14 50 26 Z" fill="#fffdf7" stroke="#1f6b5e" stroke-width="4"/><path d="M50 26 V88" stroke="#1f6b5e" stroke-width="3"/>'],
    heart: ['ഹൃദയം', '<path d="M50 86 Q14 58 20 32 Q25 12 44 20 Q50 23 50 30 Q50 23 56 20 Q75 12 80 32 Q86 58 50 86 Z" fill="#e07a5f"/>'],
    kaaba: ['കഅ്ബ', '<rect x="24" y="30" width="52" height="52" fill="#26221a"/><rect x="24" y="42" width="52" height="10" fill="#f2c14e"/><rect x="58" y="60" width="12" height="22" fill="#f2c14e"/>'],
    palm: ['ഈന്തപ്പന', '<path d="M50 90 Q46 58 50 36" stroke="#8a5a2b" stroke-width="6" fill="none"/><path d="M50 36 Q30 18 14 28 M50 36 Q50 14 36 8 M50 36 Q70 18 86 28 M50 36 Q50 14 64 8" stroke="#1f6b5e" stroke-width="5" fill="none" stroke-linecap="round"/>'],
    lamp: ['വിളക്ക്', '<path d="M50 10 v10 M34 34 Q50 20 66 34 L60 66 Q50 76 40 66 Z" fill="#f2c14e" stroke="#c58a2b" stroke-width="3"/><circle cx="50" cy="50" r="8" fill="#fff8ec"/>']
  };
  function awardSticker(id) {
    var have = get(STICK, []);
    if (have.indexOf(id) >= 0 || !STICKERS[id]) return false;
    have.push(id); set(STICK, have);
    say('പുതിയ സ്റ്റിക്കർ കിട്ടി: ' + STICKERS[id][0] + '!');
    return true;
  }
  function renderStickers(anchor) {
    var have = get(STICK, []);
    var box = el('section', 'k-stickers');
    box.innerHTML = '<h2>എന്റെ സ്റ്റിക്കറുകൾ</h2>';
    var row = el('div', 'k-sticker-row');
    Object.keys(STICKERS).forEach(function (id) {
      var got = have.indexOf(id) >= 0;
      var s = el('figure', 'k-sticker' + (got ? ' got' : ''),
        '<svg viewBox="0 0 100 100" aria-hidden="true">' + STICKERS[id][1] + '</svg><figcaption>' + (got ? STICKERS[id][0] : '???') + '</figcaption>');
      row.appendChild(s);
    });
    box.appendChild(row);
    if (!have.length) box.appendChild(el('p', 'k-sticker-hint', 'Quiz-ഉം കളികളും ജയിച്ചാൽ സ്റ്റിക്കറുകൾ കിട്ടും!'));
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
  }

  /* ---------- daily dua: rotate + tap to copy ---------- */
  var DUAS = [
    'അല്ലാഹുവേ, എനിക്ക് നല്ല അറിവ് തരണേ',
    'അല്ലാഹുവേ, എന്റെ ഉമ്മയെയും ഉപ്പയെയും കാക്കണേ',
    'അല്ലാഹുവേ, എനിക്ക് നല്ല സ്വഭാവം തരണേ',
    'അല്ലാഹുവേ, എന്റെ ഹൃദയം നിന്റെ ദീനിൽ ഉറപ്പിക്കണേ',
    'അല്ലാഹുവേ, ഇഹത്തിലും പരത്തിലും നന്മ തരണേ',
    'അല്ലാഹുവേ, എനിക്ക് ഖുർആൻ പഠിക്കാൻ സഹായിക്കണേ',
    'അല്ലാഹുവേ, എന്റെ പാപങ്ങൾ പൊറുക്കണേ'
  ];
  function dailyDua(hero) {
    var day = Math.floor(Date.now() / 864e5) % DUAS.length;
    var b = el('button', 'k-dua-bubble');
    b.type = 'button';
    b.innerHTML = '<span class="k-dua-label">ഇന്നത്തെ ദുആ</span>“' + DUAS[day] + '”<span class="k-dua-hint">തൊട്ടാൽ copy ആകും</span>';
    b.addEventListener('click', function () {
      var done = function () { say('ദുആ copy ചെയ്തു!'); bounce(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(DUAS[day]).then(done, done);
      else done();
    });
    hero.appendChild(b);
  }

  /* ---------- progress path map on kids home ---------- */
  function progressPath(grid) {
    var stars = get(STARS, {});
    var cards = grid.querySelectorAll('.k-card a');
    if (!cards.length) return;
    var wrap = el('section', 'k-path');
    wrap.innerHTML = '<h2>എന്റെ യാത്ര</h2>';
    var track = el('ol', 'k-path-track');
    cards.forEach(function (a, i) {
      var slug = (a.getAttribute('href') || '').replace(/\//g, '');
      var title = (a.querySelector('.k-card-title') || a).textContent.trim();
      var done = (stars[slug] || 0) > 0;
      var li = el('li', 'k-step' + (done ? ' done' : ''));
      li.innerHTML = '<a href="' + a.getAttribute('href') + '"><span class="k-step-dot">' + (done ? '★' : (i + 1)) + '</span><span class="k-step-title">' + title + '</span></a>';
      track.appendChild(li);
    });
    wrap.appendChild(track);
    grid.parentNode.insertBefore(wrap, grid);
  }

  /* ---------- flashcards from lesson headings / bold terms ---------- */
  function flashcards(article) {
    var terms = [], seen = {};
    article.querySelectorAll('h2, h3, strong, b').forEach(function (n) {
      var t = n.textContent.trim().replace(/\s+/g, ' ');
      if (t.length < 3 || t.length > 42 || seen[t]) return;
      var p = n.closest('p, li, section, div');
      var desc = '';
      if (n.tagName === 'H2' || n.tagName === 'H3') {
        var sib = n.nextElementSibling;
        while (sib && !desc) { if (sib.tagName === 'P') desc = sib.textContent.trim(); sib = sib.nextElementSibling; }
      } else if (p) desc = p.textContent.trim();
      desc = desc.replace(/\s+/g, ' ');
      if (desc.length > 160) desc = desc.slice(0, 157) + '…';
      if (!desc || desc === t) return;
      seen[t] = 1; terms.push([t, desc]);
    });
    terms = terms.slice(0, 6);
    if (terms.length < 2) return;
    var sec = el('section', 'k-flash');
    sec.innerHTML = '<h2>വാക്ക് കാർഡുകൾ</h2><p class="k-flash-hint">കാർഡിൽ തൊടൂ — മറുവശം കാണാം!</p>';
    var row = el('div', 'k-flash-row');
    terms.forEach(function (pair) {
      var card = el('button', 'k-flash-card');
      card.type = 'button'; card.setAttribute('aria-pressed', 'false');
      card.innerHTML = '<span class="k-flash-inner"><span class="k-flash-front">' + pair[0] + '</span><span class="k-flash-back">' + pair[1] + '</span></span>';
      card.addEventListener('click', function () {
        var on = card.classList.toggle('flipped');
        card.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) bounce();
      });
      row.appendChild(card);
    });
    sec.appendChild(row);
    var pager = article.querySelector('.k-pager');
    if (pager) article.insertBefore(sec, pager); else article.appendChild(sec);
  }

  /* ---------- quiz reactions + sticker/confetti ---------- */
  function watchQuiz() {
    var box = document.querySelector('.ex[data-ex]');
    if (!box) return;
    var slug = box.getAttribute('data-ex');
    var lastOk = 0, lastNo = 0, celebrated = false;
    var praise = ['മാഷാ അല്ലാഹ്! ശരിയാണ്!', 'കൊള്ളാം! നന്നായി!', 'അതെ! അതുതന്നെ!'];
    function check() {
      var ok = parseInt((box.querySelector('.ex-ok') || {}).textContent, 10) || 0;
      var no = parseInt((box.querySelector('.ex-no') || {}).textContent, 10) || 0;
      var total = box.querySelectorAll('.ex-q').length || 1;
      if (ok > lastOk) { say(praise[Math.floor(Math.random() * praise.length)]); bounce(); }
      if (no > lastNo) { say('സാരമില്ല, ഒന്നുകൂടി ശ്രമിക്കൂ!'); wiggle(); }
      lastOk = ok; lastNo = no;
      if (!celebrated && ok >= total) {
        celebrated = true; confetti();
        say('എല്ലാം ശരിയായി! അൽഹംദുലില്ലാഹ്!');
        var ids = Object.keys(STICKERS);
        awardSticker(ids[Math.abs(slug.split('').reduce(function (s, ch) { return s + ch.charCodeAt(0); }, 0)) % ids.length]);
      }
    }
    var board = box.querySelector('.ex-board');
    if (board && window.MutationObserver) new MutationObserver(check).observe(board, { childList: true, subtree: true, characterData: true });
  }

  /* ---------- matching game: Arabic letter <-> Malayalam sound ---------- */
  function matchingGame(host) {
    var PAIRS = [['ب', 'ബ'], ['ت', 'ത'], ['س', 'സ'], ['م', 'മ'], ['ن', 'ന'], ['ر', 'റ'], ['ل', 'ല'], ['ك', 'ക']];
    var sec = el('section', 'game-box k-match');
    sec.innerHTML = '<h2>ചേർക്കൽ കളി</h2><p class="k-match-hint">അറബി അക്ഷരം അതിന്റെ ശബ്ദത്തിലേക്ക് വലിച്ചിടൂ, അല്ലെങ്കിൽ രണ്ടിലും തൊടൂ.</p><p class="k-match-status" role="status"></p>';
    var board = el('div', 'k-match-board');
    var left = el('div', 'k-match-col'), right = el('div', 'k-match-col');
    var picked = null, matched = 0;
    function shuffle(a) { return a.slice().sort(function () { return Math.random() - .5; }); }
    function win() {
      sec.querySelector('.k-match-status').textContent = 'എല്ലാം ചേർത്തു! മാഷാ അല്ലാഹ്!';
      confetti(); say('ചേർക്കൽ കളി ജയിച്ചു!');
      awardSticker('lamp');
    }
    function tryMatch(letterBtn, soundBtn) {
      if (letterBtn.dataset.key === soundBtn.dataset.key) {
        [letterBtn, soundBtn].forEach(function (b) { b.classList.add('matched'); b.disabled = true; });
        say('ശരിയാണ്!'); bounce();
        if (++matched === PAIRS.length) win();
      } else { say('അത് ചേരുന്നില്ല, വീണ്ടും നോക്കൂ!'); wiggle(); soundBtn.classList.add('shake'); setTimeout(function () { soundBtn.classList.remove('shake'); }, 450); }
      if (picked) picked.classList.remove('picked'); picked = null;
    }
    shuffle(PAIRS).forEach(function (p) {
      var b = el('button', 'k-match-letter', p[0]); b.type = 'button'; b.dataset.key = p[0]; b.draggable = true;
      b.setAttribute('aria-label', 'അറബി അക്ഷരം ' + p[0]);
      b.addEventListener('click', function () {
        if (b.disabled) return;
        if (picked) picked.classList.remove('picked');
        picked = b; b.classList.add('picked');
      });
      b.addEventListener('dragstart', function (e) { picked = b; if (e.dataTransfer) e.dataTransfer.setData('text/plain', p[0]); });
      left.appendChild(b);
    });
    shuffle(PAIRS).forEach(function (p) {
      var b = el('button', 'k-match-sound', p[1]); b.type = 'button'; b.dataset.key = p[0];
      b.addEventListener('click', function () { if (!b.disabled && picked) tryMatch(picked, b); else if (!picked) say('ആദ്യം ഒരു അറബി അക്ഷരം തൊടൂ'); });
      b.addEventListener('dragover', function (e) { e.preventDefault(); b.classList.add('over'); });
      b.addEventListener('dragleave', function () { b.classList.remove('over'); });
      b.addEventListener('drop', function (e) { e.preventDefault(); b.classList.remove('over'); if (picked && !b.disabled) tryMatch(picked, b); });
      right.appendChild(b);
    });
    board.appendChild(left); board.appendChild(right); sec.appendChild(board);
    var again = el('button', 'btn', 'വീണ്ടും കളിക്കാം'); again.type = 'button';
    again.addEventListener('click', function () { sec.remove(); matchingGame(host); });
    sec.appendChild(again);
    host.appendChild(sec);
  }


  /* ---------- alphabet explorer /kids/letters/ ---------- */
  var LETTERS = [
    ['ا','അലിഫ്','അ','أسد','അസദ് = സിംഹം'],['ب','ബാഅ്','ബ','باب','ബാബ് = വാതിൽ'],
    ['ت','താഅ്','ത','تمر','തമ്ർ = ഈത്തപ്പഴം'],['ث','സാഅ്','സ','ثعلب','സഅ്‌ലബ് = കുറുക്കൻ'],
    ['ج','ജീം','ജ','جمل','ജമൽ = ഒട്ടകം'],['ح','ഹാഅ്','ഹ','حصان','ഹിസാൻ = കുതിര'],
    ['خ','ഖാഅ്','ഖ','خبز','ഖുബ്സ് = റൊട്ടി'],['د','ദാൽ','ദ','دار','ദാർ = വീട്'],
    ['ذ','ദാൽ','ദ','ذئب','ദിഅ്ബ് = ചെന്നായ'],['ر','റാഅ്','റ','رجل','റജുൽ = മനുഷ്യൻ'],
    ['ز','സായി','സ','زهرة','സഹ്റ = പൂവ്'],['س','സീൻ','സ','سمك','സമക് = മീൻ'],
    ['ش','ശീൻ','ശ','شمس','ശംസ് = സൂര്യൻ'],['ص','സ്വാദ്','സ്വ','صقر','സ്വഖ്ർ = പരുന്ത്'],
    ['ض','ദ്വാദ്','ദ്വ','ضوء','ദ്വൗഅ് = വെളിച്ചം'],['ط','ത്വാഅ്','ത്വ','طائر','ത്വാഇർ = പക്ഷി'],
    ['ظ','ളാഅ്','ള','ظبي','ളബ്‌യ് = മാൻ'],['ع','ഐൻ','അ','عين','ഐൻ = കണ്ണ്'],
    ['غ','ഗൈൻ','ഗ','غيمة','ഗൈമ = മേഘം'],['ف','ഫാഅ്','ഫ','فيل','ഫീൽ = ആന'],
    ['ق','ഖാഫ്','ഖ','قمر','ഖമർ = ചന്ദ്രൻ'],['ك','കാഫ്','ക','كتاب','കിതാബ് = പുസ്തകം'],
    ['ل','ലാം','ല','ليل','ലൈൽ = രാത്രി'],['م','മീം','മ','ماء','മാഅ് = വെള്ളം'],
    ['ن','നൂൻ','ന','نجم','നജ്മ് = നക്ഷത്രം'],['ه','ഹാഅ്','ഹ','هلال','ഹിലാൽ = ചന്ദ്രക്കല'],
    ['و','വാവ്','വ','وردة','വർദ = റോസാപ്പൂവ്'],['ي','യാഅ്','യ','يد','യദ് = കൈ']
  ];
  function lettersExplorer(host) {
    var grid = el('div', 'k-letters-grid');
    var panel = el('section', 'k-letter-panel');
    panel.innerHTML = '<div class="k-letter-big" aria-hidden="true">ا</div><h2 class="k-letter-name">അലിഫ്</h2>' +
      '<p class="k-letter-sound">ശബ്ദം: <strong>അ</strong></p><p class="k-letter-word" dir="rtl" lang="ar">أسد</p>' +
      '<p class="k-letter-meaning">അസദ് = സിംഹം</p>' +
      '<h3>അക്ഷരം വരച്ചു നോക്കൂ</h3><canvas class="k-trace" width="320" height="320" aria-label="അക്ഷരം വരയ്ക്കാനുള്ള സ്ഥലം"></canvas>' +
      '<div class="k-letter-btns"><button type="button" class="btn" id="k-trace-clear">മായ്ക്കുക</button></div>';
    host.appendChild(grid); host.appendChild(panel);
    var big = panel.querySelector('.k-letter-big'), canvas = panel.querySelector('.k-trace');
    var ctx = canvas.getContext('2d');
    function drawGuide() {
      ctx.clearRect(0, 0, 320, 320);
      ctx.font = '200px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(31,107,94,.14)'; ctx.fillText(big.textContent, 160, 170);
      ctx.strokeStyle = '#1f6b5e'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    }
    drawGuide();
    var drawing = false;
    function pos(e) { var r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * 320 / r.width, (e.clientY - r.top) * 320 / r.height]; }
    canvas.addEventListener('pointerdown', function (e) { drawing = true; canvas.setPointerCapture(e.pointerId); var p = pos(e); ctx.beginPath(); ctx.moveTo(p[0], p[1]); });
    canvas.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pos(e); ctx.lineTo(p[0], p[1]); ctx.stroke(); });
    ['pointerup', 'pointercancel'].forEach(function (t) { canvas.addEventListener(t, function () { drawing = false; }); });
    panel.querySelector('#k-trace-clear').addEventListener('click', drawGuide);
    LETTERS.forEach(function (L, i) {
      var b = el('button', 'k-letter-btn' + (i === 0 ? ' picked' : ''), '<span lang="ar">' + L[0] + '</span><small>' + L[1] + '</small>');
      b.type = 'button'; b.setAttribute('aria-label', L[1]);
      b.addEventListener('click', function () {
        grid.querySelectorAll('.picked').forEach(function (x) { x.classList.remove('picked'); });
        b.classList.add('picked');
        big.textContent = L[0];
        panel.querySelector('.k-letter-name').textContent = L[1];
        panel.querySelector('.k-letter-sound').innerHTML = 'ശബ്ദം: <strong>' + L[2] + '</strong>';
        panel.querySelector('.k-letter-word').textContent = L[3];
        panel.querySelector('.k-letter-meaning').textContent = L[4];
        drawGuide(); bounce(); say(L[1] + '! ' + L[4]);
        var seen = get('manaara-kids-letters', []); if (seen.indexOf(L[0]) < 0) { seen.push(L[0]); set('manaara-kids-letters', seen); if (seen.length === 28) { confetti(); awardSticker('book'); say('28 അക്ഷരങ്ങളും പഠിച്ചു! മാഷാ അല്ലാഹ്!'); } }
      });
      grid.appendChild(b);
    });
  }

  /* ---------- numbers counting game ---------- */
  function numbersGame(host) {
    var AR = ['١','٢','٣','٤','٥','٦','٧','٨','٩','١٠'];
    var sec = el('section', 'game-box k-numbers');
    sec.innerHTML = '<h2>അക്കങ്ങൾ എണ്ണാം</h2><p>എത്ര നക്ഷത്രങ്ങൾ ഉണ്ട്? ശരിയായ അറബി അക്കം തൊടൂ.</p><p class="k-num-status" role="status"></p>';
    var stage = el('div', 'k-num-stage'), opts = el('div', 'k-num-opts');
    sec.appendChild(stage); sec.appendChild(opts); host.appendChild(sec);
    var score = 0, round = 0;
    function shuffle(a) { return a.slice().sort(function () { return Math.random() - .5; }); }
    function next() {
      if (round >= 5) {
        sec.querySelector('.k-num-status').textContent = 'കളി കഴിഞ്ഞു! ' + score + '/5 ശരി. മാഷാ അല്ലാഹ്!';
        stage.innerHTML = ''; opts.innerHTML = '';
        if (score >= 4) { confetti(); awardSticker('star'); }
        var again = el('button', 'btn', 'വീണ്ടും കളിക്കാം'); again.type = 'button';
        again.addEventListener('click', function () { sec.remove(); numbersGame(host); });
        sec.appendChild(again); return;
      }
      round++;
      var n = 1 + Math.floor(Math.random() * 10);
      var moon = Math.random() < .5;
      stage.innerHTML = '';
      for (var i = 0; i < n; i++) stage.appendChild(el('span', 'k-num-obj', moon
        ? '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M70 10 A42 42 0 1 0 70 90 A34 34 0 1 1 70 10Z" fill="#f2c14e" stroke="#c58a2b" stroke-width="3"/></svg>'
        : '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 8 l12 27 29 3 -22 20 6 29 -25-15 -25 15 6-29 -22-20 29-3Z" fill="#f2c14e" stroke="#c58a2b" stroke-width="3"/></svg>'));
      var choices = shuffle([n, n === 10 ? 9 : n + 1, n === 1 ? 2 : n - 1]);
      opts.innerHTML = '';
      choices.forEach(function (c) {
        var b = el('button', 'k-num-btn', '<span lang="ar">' + AR[c - 1] + '</span>'); b.type = 'button';
        b.setAttribute('aria-label', 'അക്കം ' + c);
        b.addEventListener('click', function () {
          if (c === n) { score++; b.classList.add('right'); say('ശരിയാണ്! ' + AR[n - 1]); bounce(); }
          else { b.classList.add('wrong'); say('അല്ല, ' + n + ' എണ്ണം ഉണ്ടായിരുന്നു'); wiggle(); }
          opts.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
          sec.querySelector('.k-num-status').textContent = 'ചോദ്യം ' + round + '/5 · ശരി ' + score;
          setTimeout(next, reduced ? 300 : 1100);
        });
        opts.appendChild(b);
      });
    }
    next();
  }

  /* ---------- tile puzzle 3x3 ---------- */
  function puzzleGame(host) {
    var sec = el('section', 'game-box k-puzzle');
    sec.innerHTML = '<h2>ചിത്രപ്പസിൽ</h2><p>രണ്ട് കഷണങ്ങൾ തൊട്ട് മാറ്റി പള്ളിയുടെ ചിത്രം ശരിയാക്കൂ.</p><p class="k-puzzle-status" role="status"></p>';
    var board = el('div', 'k-puzzle-board');
    var scene = '<svg viewBox="0 0 300 300" aria-hidden="true"><rect width="300" height="300" fill="#bfe3f0"/><circle cx="252" cy="46" r="26" fill="#f2c14e"/><path d="M40 300 V170 Q150 70 260 170 V300Z" fill="#fff8ec" stroke="#1f6b5e" stroke-width="6"/><path d="M150 84 V44" stroke="#1f6b5e" stroke-width="6"/><circle cx="150" cy="36" r="10" fill="#f2c14e"/><path d="M118 300 V216 Q150 188 182 216 V300Z" fill="#1f6b5e"/><rect x="18" y="128" width="24" height="172" fill="#fff8ec" stroke="#1f6b5e" stroke-width="5"/><rect x="258" y="128" width="24" height="172" fill="#fff8ec" stroke="#1f6b5e" stroke-width="5"/><path d="M12 128 Q30 92 48 128Z" fill="#1f6b5e"/><path d="M252 128 Q270 92 288 128Z" fill="#1f6b5e"/><rect y="286" width="300" height="14" fill="#7fbf9a"/></svg>';
    var order = [0,1,2,3,4,5,6,7,8];
    do { order.sort(function () { return Math.random() - .5; }); } while (order.every(function (v, i) { return v === i; }));
    var picked = null;
    function render() {
      board.innerHTML = '';
      order.forEach(function (tile, idx) {
        var b = el('button', 'k-puzzle-tile' + (picked === idx ? ' picked' : '')); b.type = 'button';
        b.setAttribute('aria-label', 'കഷണം ' + (idx + 1));
        var inner = el('span', 'k-puzzle-inner', scene);
        inner.style.transform = 'translate(' + (-(tile % 3) * 100) + '%,' + (-Math.floor(tile / 3) * 100) + '%)';
        b.appendChild(inner);
        b.addEventListener('click', function () {
          if (picked === null) { picked = idx; render(); return; }
          if (picked === idx) { picked = null; render(); return; }
          var t = order[picked]; order[picked] = order[idx]; order[idx] = t; picked = null; render();
          if (order.every(function (v, i) { return v === i; })) {
            sec.querySelector('.k-puzzle-status').textContent = 'ചിത്രം ശരിയായി! മാഷാ അല്ലാഹ്!';
            confetti(); awardSticker('mosque'); say('പസിൽ ജയിച്ചു!');
          }
        });
        board.appendChild(b);
      });
    }
    render();
    var again = el('button', 'btn', 'വീണ്ടും കളിക്കാം'); again.type = 'button';
    again.addEventListener('click', function () { sec.remove(); puzzleGame(host); });
    sec.appendChild(board); sec.appendChild(again); host.appendChild(sec);
  }

  /* ---------- story mode (existing lesson paragraphs as cards) ---------- */
  function storyMode(article) {
    var paras = [];
    article.querySelectorAll(':scope > p, :scope > h2, :scope > h3').forEach(function (n) {
      var t = n.textContent.trim(); if (t.length > 15) paras.push(t);
    });
    if (paras.length < 3) return;
    var btn = el('button', 'btn k-story-open', 'കഥയായി വായിക്കാം'); btn.type = 'button';
    article.insertBefore(btn, article.firstChild);
    btn.addEventListener('click', function () {
      var i = 0;
      var overlay = el('div', 'k-story');
      overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-label', 'കഥ');
      var card = el('div', 'k-story-card');
      var text = el('p', 'k-story-text'), dots = el('div', 'k-story-dots');
      var prev = el('button', 'btn', 'പിന്നോട്ട്'), nextB = el('button', 'btn', 'അടുത്തത്'), close = el('button', 'btn k-story-close', 'അടയ്ക്കുക');
      [prev, nextB, close].forEach(function (b) { b.type = 'button'; });
      var nav = el('div', 'k-story-nav'); nav.appendChild(prev); nav.appendChild(nextB); nav.appendChild(close);
      card.appendChild(text); card.appendChild(dots); card.appendChild(nav); overlay.appendChild(card);
      document.body.appendChild(overlay);
      function show() {
        text.textContent = paras[i];
        dots.innerHTML = paras.map(function (_, j) { return '<span class="' + (j === i ? 'on' : '') + '"></span>'; }).join('');
        prev.disabled = i === 0;
        nextB.textContent = i === paras.length - 1 ? 'കഴിഞ്ഞു' : 'അടുത്തത്';
      }
      prev.addEventListener('click', function () { if (i > 0) { i--; show(); } });
      nextB.addEventListener('click', function () {
        if (i < paras.length - 1) { i++; show(); }
        else { overlay.remove(); confetti(); awardSticker('heart'); say('കഥ വായിച്ചു കഴിഞ്ഞു!'); }
      });
      close.addEventListener('click', function () { overlay.remove(); });
      var startX = null;
      card.addEventListener('pointerdown', function (e) { startX = e.clientX; });
      card.addEventListener('pointerup', function (e) {
        if (startX === null) return;
        var dx = e.clientX - startX; startX = null;
        if (dx < -40 && i < paras.length - 1) { i++; show(); }
        if (dx > 40 && i > 0) { i--; show(); }
      });
      show();
    });
  }

  /* ---------- daily challenge + parent corner (kids home) ---------- */
  function dailyChallenge(grid) {
    var CH = [
      ['ഇന്നത്തെ ദുആ വായിച്ച് copy ചെയ്യൂ', 'dua/'], ['ഒരു പാഠത്തിന്റെ quiz ജയിക്കൂ', 'games/'],
      ['അറബി അക്ഷരങ്ങൾ പഠിക്കൂ', 'letters/'], ['അക്കങ്ങൾ എണ്ണുന്ന കളി കളിക്കൂ', 'games/'],
      ['ഒരു കഥ വായിക്കൂ', 'nooh/'], ['ചേർക്കൽ കളി ജയിക്കൂ', 'games/'],
      ['ഉമ്മയെയും ഉപ്പയെയും സഹായിക്കൂ', 'mathapithakkal/']
    ];
    var day = Math.floor(Date.now() / 86400000);
    var c = CH[day % CH.length];
    var key = 'manaara-kids-challenge-' + day;
    var box = el('section', 'k-challenge');
    box.innerHTML = '<h2>ഇന്നത്തെ വെല്ലുവിളി</h2><p>' + c[0] + '</p>';
    var link = el('a', 'btn', 'തുടങ്ങാം'); link.href = c[1]; box.appendChild(link);
    var done = el('button', 'btn k-challenge-done', get(key, false) ? 'കഴിഞ്ഞു ★' : 'ഞാൻ ചെയ്തു!'); done.type = 'button';
    done.disabled = !!get(key, false);
    done.addEventListener('click', function () {
      set(key, true); done.textContent = 'കഴിഞ്ഞു ★'; done.disabled = true;
      confetti(); say('വെല്ലുവിളി കഴിഞ്ഞു! മാഷാ അല്ലാഹ്!');
    });
    box.appendChild(done);
    grid.parentNode.insertBefore(box, grid);
  }
  function parentCorner(grid) {
    var stars = get(STARS, {}), stickers = get(STICK, []);
    var lessons = Object.keys(stars).filter(function (k) { return stars[k] > 0; }).length;
    var total = Object.keys(stars).reduce(function (s, k) { return s + (stars[k] || 0); }, 0);
    var box = el('section', 'k-parent');
    box.innerHTML = '<h2>രക്ഷിതാക്കൾക്ക്</h2>' +
      '<p>കുട്ടിയോടൊപ്പം ഇരുന്ന് വായിക്കുക; ഓരോ പാഠത്തിനും ശേഷം quiz കളിക്കാൻ പ്രോത്സാഹിപ്പിക്കുക. ' +
      'അക്ഷരങ്ങൾ വരച്ചു പഠിക്കുന്നത് ഓർമ്മ കൂട്ടും. സ്ക്രീൻ സമയം ചെറുതായി നിർത്തുക.</p>' +
      '<ul class="k-parent-stats"><li>പാഠങ്ങൾ quiz ജയിച്ചത്: <strong>' + lessons + ' / 14</strong></li>' +
      '<li>ആകെ നക്ഷത്രങ്ങൾ: <strong>' + total + '</strong></li>' +
      '<li>സ്റ്റിക്കറുകൾ: <strong>' + stickers.length + ' / 8</strong></li></ul>';
    var print = el('button', 'btn', 'പുരോഗതി print ചെയ്യുക'); print.type = 'button';
    print.addEventListener('click', function () { window.print(); });
    box.appendChild(print);
    grid.parentNode.appendChild(box);
  }

  /* ---------- init ---------- */
  buildMascot();
  var grid = document.querySelector('.k-grid');
  var hero = document.querySelector('.k-hero');
  if (grid && hero) { dailyDua(hero); dailyChallenge(grid); progressPath(grid); renderStickers(grid); parentCorner(grid); say('അസ്സലാമു അലൈക്കും! പഠിക്കാൻ തയ്യാറാണോ?'); }
  var article = document.querySelector('.k-article');
  if (article) { flashcards(article); if (/\/(nooh|nabiyodu|quran|swabhavam)\//.test(location.pathname)) storyMode(article); }
  watchQuiz();
  var games = document.getElementById('kids-games');
  if (games) { matchingGame(games); numbersGame(games); puzzleGame(games); }
  var letters = document.getElementById('kids-letters');
  if (letters) lettersExplorer(letters);
})();
