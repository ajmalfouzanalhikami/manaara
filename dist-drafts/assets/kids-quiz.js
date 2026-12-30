/* Kids quiz stars: totals per lesson in localStorage, shown on kids home */
(function () {
  var KEY = 'manaara-kids-stars';
  function get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }

  /* lesson page: when exercise board updates, record stars (1 per correct, max 3) */
  var box = document.querySelector('.ex[data-ex]');
  if (box && location.pathname.indexOf('/kids/') === 0) {
    var slug = box.getAttribute('data-ex');
    var board = box.querySelector('.ex-board');
    var starEl = document.createElement('p');
    starEl.className = 'k-stars';
    starEl.setAttribute('role', 'status');
    box.appendChild(starEl);
    var paint = function () {
      var ok = parseInt((box.querySelector('.ex-ok') || {}).textContent, 10) || 0;
      var total = box.querySelectorAll('.ex-q').length || 1;
      var stars = Math.round(ok / total * 3);
      var all = get();
      if (ok > 0 && stars > (all[slug] || 0)) { all[slug] = stars; set(all); }
      var best = Math.max(stars, all[slug] || 0);
      starEl.textContent = 'നക്ഷത്രങ്ങൾ: ' + '★'.repeat(best) + '☆'.repeat(3 - best);
    };
    if (board && window.MutationObserver) new MutationObserver(paint).observe(board, { childList: true, subtree: true, characterData: true });
    paint();
  }

  /* kids home: total stars banner + per-card stars */
  var grid = document.querySelector('.k-grid');
  if (grid) {
    var all = get();
    var total = Object.keys(all).reduce(function (s, k) { return s + all[k]; }, 0);
    var hero = document.querySelector('.k-hero');
    if (hero) {
      var p = document.createElement('p');
      p.className = 'k-total-stars';
      p.textContent = 'എന്റെ നക്ഷത്രങ്ങൾ: ★ ' + total;
      hero.appendChild(p);
    }
    grid.querySelectorAll('.k-card a').forEach(function (a) {
      var slug = (a.getAttribute('href') || '').replace(/\//g, '');
      if (all[slug]) {
        var s = document.createElement('span');
        s.className = 'k-card-stars';
        s.textContent = '★'.repeat(all[slug]) + '☆'.repeat(3 - all[slug]);
        a.appendChild(s);
      }
    });
  }
})();
