/* Manara kids Duolingo-style path 2026-12-28: units, XP, streaks, daily goal.
   XP is derived from existing progress keys so leaderboard points = XP.
   Rules: lesson done +20, quiz star +5 (per correct approx), game +15, letter +2, daily challenge +15. */
(function () {
  'use strict';
  if (location.pathname.indexOf('/kids/') !== 0) return;
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var today = new Date().toISOString().slice(0, 10);

  var UNITS = [
    { name: 'വിശ്വാസം', color: '#e65a5a', nodes: [['allahu', 'അല്ലാഹു'], ['kalima', 'കലിമകൾ'], ['anju-karyangal', 'അഞ്ച് കാര്യങ്ങൾ']] },
    { name: 'ആരാധന', color: '#3aa655', nodes: [['wudu', 'വുദൂ'], ['namaskaram', 'നമസ്കാരം'], ['nomb', 'നോമ്പ്'], ['dua', 'ദുആകൾ'], ['masjid', 'പള്ളി']] },
    { name: 'അറബി', color: '#4a7dd6', nodes: [['arabi', 'അറബി'], ['letters', 'അക്ഷരങ്ങൾ', 'letters/'], ['games', 'കളികൾ', 'games/']] },
    { name: 'കഥകൾ', color: '#9b59d0', nodes: [['nabiyodu', 'പ്രവാചകൻ'], ['nooh', 'നൂഹ് നബി (അ)'], ['quran', 'ഖുർആൻ']] },
    { name: 'നല്ല സ്വഭാവം', color: '#e6a028', nodes: [['swabhavam', 'നല്ല സ്വഭാവം'], ['mathapithakkal', 'ഉമ്മയും ഉപ്പയും'], ['leaderboard', 'മുന്നിൽ', 'leaderboard/']] }
  ];
  var LEVELS = [[0, 'തുടക്കക്കാരൻ'], [100, 'പഠിതാവ്'], [250, 'നക്ഷത്രം'], [450, 'ചന്ദ്രൻ'], [700, 'വിളക്ക്'], [1000, 'മനാറ താരം']];

  function state() {
    var stars = get('manaara-kids-stars', {}), done = get('manaara-kids-done', []);
    var letters = get('manaara-kids-letters', []).length, games = 0, challenges = 0;
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k.indexOf('manaara-kids-game-') === 0) games++;
      if (k.indexOf('manaara-kids-challenge-') === 0 && localStorage.getItem(k) === 'true') challenges++;
    }
    var starTotal = Object.keys(stars).reduce(function (s, k) { return s + (stars[k] || 0); }, 0);
    var xp = done.length * 20 + starTotal * 5 + games * 15 + letters * 2 + challenges * 15;
    return { stars: stars, done: done, letters: letters, games: games, xp: xp };
  }
  function nodeDone(slug, st) {
    if (slug === 'letters') return st.letters >= 14;
    if (slug === 'games') return st.games >= 1;
    if (slug === 'leaderboard') return st.xp >= 100;
    return st.done.indexOf(slug) >= 0 || (st.stars[slug] || 0) > 0;
  }
  function level(xp) {
    var cur = LEVELS[0], next = null;
    LEVELS.forEach(function (l, i) { if (xp >= l[0]) { cur = [i + 1, l[1], l[0]]; next = LEVELS[i + 1] || null; } });
    return { n: cur[0], title: cur[1], from: cur[2], next: next };
  }

  /* streak + daily XP tracking */
  var st = state();
  var days = get('manaara-kids-xp-days', {}); /* date -> xp at last visit that day */
  var active = get('manaara-kids-active-days', []);
  var prevDates = Object.keys(days).filter(function (d) { return d < today; }).sort();
  var baseline = prevDates.length ? days[prevDates[prevDates.length - 1]] : (days[today] != null ? days[today] : st.xp);
  if (days[today] == null) days[today] = st.xp;
  var todayXp = Math.max(0, st.xp - baseline);
  if (todayXp > 0 && active.indexOf(today) < 0) active.push(today);
  days[today] = st.xp;
  set('manaara-kids-xp-days', days); set('manaara-kids-active-days', active);
  function streak() {
    var n = 0, d = new Date();
    if (active.indexOf(today) < 0) d.setDate(d.getDate() - 1); /* today not yet active: count up to yesterday */
    while (active.indexOf(d.toISOString().slice(0, 10)) >= 0) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  var streakN = streak(), lv = level(st.xp), GOAL = 30;

  /* celebration on level-up / streak milestone */
  var seen = get('manaara-kids-celebrated', { level: 1, streak: 0 });
  var celebrateMsg = null;
  if (lv.n > seen.level) celebrateMsg = 'പുതിയ Level! ' + lv.n + ' — ' + lv.title;
  else if ([3, 7, 14, 30].indexOf(streakN) >= 0 && streakN > seen.streak) celebrateMsg = streakN + ' ദിവസം തുടർച്ചയായി പഠിച്ചു!';
  if (celebrateMsg) {
    seen = { level: Math.max(seen.level, lv.n), streak: Math.max(seen.streak, streakN) };
    set('manaara-kids-celebrated', seen);
    var modal = el('div', 'k-celebrate', '<div class="k-celebrate-card" role="dialog" aria-label="അഭിനന്ദനങ്ങൾ"><p class="k-celebrate-star" aria-hidden="true">★</p><h2>മാഷാ അല്ലാഹ്!</h2><p>' + celebrateMsg + '</p><p><strong>' + st.xp + ' XP</strong></p><button type="button" class="btn">തുടരാം</button></div>');
    document.body.appendChild(modal);
    modal.querySelector('button').addEventListener('click', function () { modal.remove(); });
  }

  /* header XP/streak bar on all kids pages */
  var head = document.querySelector('.k-head-in');
  if (head) {
    var pct = lv.next ? Math.min(100, Math.round((st.xp - lv.from) / (lv.next[0] - lv.from) * 100)) : 100;
    var ring = Math.min(100, Math.round(todayXp / GOAL * 100));
    var bar = el('div', 'k-xpbar');
    bar.innerHTML =
      '<span class="k-xp-level" title="Level">Lv ' + lv.n + ' ' + lv.title + '</span>' +
      '<span class="k-xp-track" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="XP"><span style="width:' + pct + '%"></span></span>' +
      '<strong class="k-xp-num">' + st.xp + ' XP</strong>' +
      '<span class="k-streak" title="തുടർച്ചയായ ദിവസങ്ങൾ"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#f2762e" d="M12 2c1 4-4 6-4 10a4.5 4.5 0 0 0 9 0c0-2-1-3.5-2-5-.3 1.2-1 2-2 2.5C13.5 6.5 13 4 12 2z"/></svg>' + streakN + '</span>' +
      '<span class="k-goal" title="ഇന്നത്തെ ലക്ഷ്യം ' + GOAL + ' XP"><svg viewBox="0 0 36 36" width="34" height="34" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="none" stroke="#e8e2d2" stroke-width="5"/><circle cx="18" cy="18" r="15" fill="none" stroke="#3aa655" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + (ring * 0.94) + ' 94" transform="rotate(-90 18 18)"/></svg><small>' + todayXp + '/' + GOAL + '</small></span>';
    head.appendChild(bar);
  }

  /* lesson page: mark done button (+20 XP) */
  var main = document.querySelector('main');
  var slugMatch = location.pathname.match(/^\/kids\/([a-z-]+)\/$/);
  if (main && slugMatch && ['games', 'letters', 'leaderboard'].indexOf(slugMatch[1]) < 0) {
    var slug = slugMatch[1];
    if (st.done.indexOf(slug) < 0) {
      var btn = el('button', 'btn k-done-btn', 'പാഠം വായിച്ചു കഴിഞ്ഞു ✓ +20 XP');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        var d = get('manaara-kids-done', []); if (d.indexOf(slug) < 0) d.push(slug);
        set('manaara-kids-done', d); location.reload();
      });
      main.appendChild(btn);
    } else {
      main.appendChild(el('p', 'k-done-note', '★ ഈ പാഠം കഴിഞ്ഞു! +20 XP കിട്ടി.'));
    }
  }

  /* learning path on kids home */
  var grid = document.querySelector('.k-grid');
  if (grid && location.pathname === '/kids/') {
    var path = el('section', 'k-path');
    path.innerHTML = '<h2 class="k-path-title">എന്റെ പഠനയാത്ര</h2>' +
      '<p class="k-path-sub">ഒന്നൊന്നായി പഠിക്കാം. പാഠം കഴിഞ്ഞാൽ അടുത്തത് തുറക്കും.</p>';
    var unlocked = true, currentMarked = false;
    UNITS.forEach(function (u) {
      var unit = el('div', 'k-unit');
      unit.innerHTML = '<div class="k-unit-banner" style="background:' + u.color + '"><h3>' + u.name + '</h3></div>';
      var nodes = el('ol', 'k-nodes');
      u.nodes.forEach(function (n, i) {
        var doneNode = nodeDone(n[0], st);
        var isCurrent = !doneNode && unlocked && !currentMarked;
        if (isCurrent) currentMarked = true;
        var stateCls = doneNode ? 'is-done' : (isCurrent ? 'is-current' : 'is-locked');
        if (!doneNode) unlocked = false;
        var href = n[2] || (n[0] + '/');
        var icon = doneNode ? '✓' : (isCurrent ? '★' : '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 1 1 6 0v3H9z"/></svg>');
        var li = el('li', 'k-node ' + stateCls);
        li.style.setProperty('--node', u.color);
        li.innerHTML = (isCurrent ? '<span class="k-node-start">തുടങ്ങാം!</span>' : '') +
          '<a class="k-node-btn" href="' + href + '" aria-label="' + n[1] + (doneNode ? ' കഴിഞ്ഞു' : isCurrent ? ' ഇപ്പോൾ പഠിക്കാം' : ' പൂട്ടിയിരിക്കുന്നു') + '">' + icon + '</a>' +
          '<span class="k-node-label">' + n[1] + '</span>' +
          (st.stars[n[0]] ? '<span class="k-node-stars">' + '★'.repeat(st.stars[n[0]]) + '</span>' : '');
        nodes.appendChild(li);
      });
      unit.appendChild(nodes);
      path.appendChild(unit);
    });
    /* week streak calendar */
    var week = el('div', 'k-week');
    var dayNames = ['ഞാ', 'തി', 'ചൊ', 'ബു', 'വ്യാ', 'വെ', 'ശ'];
    var wh = '<h3>ഈ ആഴ്ച</h3><ol>';
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var iso = d.toISOString().slice(0, 10);
      wh += '<li class="' + (active.indexOf(iso) >= 0 ? 'on' : '') + (iso === today ? ' today' : '') + '"><span>' + dayNames[d.getDay()] + '</span><strong>' + (active.indexOf(iso) >= 0 ? '★' : '·') + '</strong></li>';
    }
    week.innerHTML = wh + '</ol><p class="k-week-note">ദിവസവും കുറച്ച് പഠിച്ചാൽ streak വളരും. ഒരു ദിവസം വിട്ടാലും കുഴപ്പമില്ല — വീണ്ടും തുടങ്ങാം!</p>';
    path.appendChild(week);
    grid.parentNode.insertBefore(path, grid);
    var gridTitle = el('h2', 'k-grid-title', 'എല്ലാ പാഠങ്ങളും');
    grid.parentNode.insertBefore(gridTitle, grid);
  }
})();
