/* Kids games: memory match, Arabic letter match, colouring print */
(function () {
  var root = document.getElementById('kids-games');
  if (!root) return;
  function best(key, val) {
    try {
      var k = 'manaara-kids-game-' + key;
      var old = parseInt(localStorage.getItem(k), 10);
      if (isNaN(old) || val < old) localStorage.setItem(k, val);
      return Math.min(isNaN(old) ? val : old, val);
    } catch (e) { return val; }
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* memory match: word pairs */
  var words = ['അല്ലാഹു', 'ഖുർആൻ', 'നമസ്കാരം', 'പള്ളി', 'ദുആ', 'സലാം'];
  var memBox = root.querySelector('#memory-game');
  var memStatus = root.querySelector('#memory-status');
  function startMemory() {
    var cards = shuffle(words.concat(words).map(function (w, i) { return { w: w, id: i }; }));
    var open = [], matched = 0, moves = 0, lock = false;
    memBox.innerHTML = cards.map(function (c) {
      return '<button type="button" class="game-card" data-w="' + c.w + '" aria-label="കാർഡ്"><span class="game-face">?</span></button>';
    }).join('');
    memStatus.textContent = 'ഒരേ വാക്കുള്ള രണ്ട് കാർഡുകൾ കണ്ടെത്തൂ!';
    memBox.querySelectorAll('.game-card').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (lock || btn.classList.contains('is-open') || btn.classList.contains('is-done')) return;
        btn.classList.add('is-open');
        btn.querySelector('.game-face').textContent = btn.getAttribute('data-w');
        open.push(btn);
        if (open.length === 2) {
          moves++;
          if (open[0].getAttribute('data-w') === open[1].getAttribute('data-w')) {
            open.forEach(function (b) { b.classList.add('is-done'); });
            matched++; open = [];
            if (matched === words.length) {
              memStatus.textContent = 'കഴിഞ്ഞു! ' + moves + ' നീക്കങ്ങളിൽ. ഏറ്റവും നല്ലത്: ' + best('memory', moves) + ' ★';
            } else memStatus.textContent = matched + ' ജോടി കിട്ടി!';
          } else {
            lock = true;
            setTimeout(function () {
              open.forEach(function (b) { b.classList.remove('is-open'); b.querySelector('.game-face').textContent = '?'; });
              open = []; lock = false;
            }, 800);
          }
        }
      });
    });
  }
  root.querySelector('#memory-restart').addEventListener('click', startMemory);
  startMemory();

  /* Arabic letter match */
  var letters = [['ا', 'അലിഫ്'], ['ب', 'ബാഅ്'], ['ت', 'താഅ്'], ['ث', 'സാഅ്'], ['ج', 'ജീം'], ['ح', 'ഹാഅ്'], ['خ', 'ഖാഅ്'], ['د', 'ദാൽ']];
  var letBox = root.querySelector('#letter-game');
  var letStatus = root.querySelector('#letter-status');
  var round = 0, score = 0, answer = null;
  function nextLetter() {
    if (round >= 8) {
      letStatus.textContent = 'കഴിഞ്ഞു! സ്കോർ: ' + score + ' / 8 ★';
      letBox.innerHTML = '';
      try { localStorage.setItem('manaara-kids-game-letters', Math.max(score, parseInt(localStorage.getItem('manaara-kids-game-letters'), 10) || 0)); } catch (e) {}
      return;
    }
    var pick = letters[Math.floor(Math.random() * letters.length)];
    answer = pick[1];
    var opts = shuffle([pick].concat(shuffle(letters.filter(function (l) { return l !== pick; })).slice(0, 2)));
    letBox.innerHTML = '<p class="letter-big" lang="ar" dir="rtl">' + pick[0] + '</p><div class="letter-opts">' +
      opts.map(function (o) { return '<button type="button" class="btn letter-opt">' + o[1] + '</button>'; }).join('') + '</div>';
    letStatus.textContent = 'ഈ അക്ഷരത്തിന്റെ പേരെന്താണ്? (' + (round + 1) + '/8)';
    letBox.querySelectorAll('.letter-opt').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.textContent === answer) { score++; letStatus.textContent = 'ശരിയാണ്! ★'; }
        else letStatus.textContent = 'അല്ല, ശരിയുത്തരം: ' + answer;
        round++;
        setTimeout(nextLetter, 900);
      });
    });
  }
  root.querySelector('#letter-restart').addEventListener('click', function () { round = 0; score = 0; nextLetter(); });
  nextLetter();

  /* colouring print */
  root.querySelectorAll('.colour-print').forEach(function (b) {
    b.addEventListener('click', function () { window.print(); });
  });
})();
