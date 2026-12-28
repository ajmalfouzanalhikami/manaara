/* Manara kids leaderboard 2026-12-28: local multi-profile, no backend.
   Profiles snapshot the existing single-player keys; switching swaps them. */
(function () {
  'use strict';
  if (location.pathname.indexOf('/kids/') !== 0) return;
  var PKEY = 'manaara-kids-profiles', AKEY = 'manaara-kids-active-profile';
  var COLORS = ['#1f6b5e', '#e07a5f', '#5b8e7d', '#c58a2b', '#7b5ea7', '#2a7fbe', '#d1495b', '#3a86ff'];
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* snapshot keys: stars, stickers, letters, games, challenges */
  function snapKeys() {
    var ks = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (/^manaara-kids-(stars|stickers|letters|game-|challenge-|done|xp-days|active-days|celebrated|levels-|age|start-level)/.test(k)) ks.push(k);
    }
    return ks;
  }
  function snapshot() { var d = {}; snapKeys().forEach(function (k) { d[k] = localStorage.getItem(k); }); return d; }
  function restore(data) {
    snapKeys().forEach(function (k) { localStorage.removeItem(k); });
    Object.keys(data || {}).forEach(function (k) { try { localStorage.setItem(k, data[k]); } catch (e) {} });
  }
  function points(data) {
    data = data || {};
    function j(k, d) { try { return JSON.parse(data[k]) || d; } catch (e) { return d; } }
    var stars = j('manaara-kids-stars', {});
    var starTotal = Object.keys(stars).reduce(function (s, k) { return s + (stars[k] || 0); }, 0);
    var stickers = j('manaara-kids-stickers', []).length;
    var letters = j('manaara-kids-letters', []).length;
    var gamePts = 0, challenges = 0;
    Object.keys(data).forEach(function (k) {
      if (k.indexOf('manaara-kids-game-') === 0) gamePts += Math.min(parseInt(data[k], 10) || 0, 100);
      if (k.indexOf('manaara-kids-challenge-') === 0 && data[k] === 'true') challenges++;
    });
    var doneLessons = j('manaara-kids-done', []).length;
    var gameWins = Object.keys(data).filter(function (k) { return k.indexOf('manaara-kids-game-') === 0; }).length;
    var levelXp = 0;
    Object.keys(data).forEach(function (k) {
      if (k.indexOf('manaara-kids-levels-') === 0) {
        var bm = j(k, {});
        levelXp += Object.keys(bm).reduce(function (s2, k2) { return s2 + (bm[k2] || 0); }, 0);
      }
    });
    /* points = XP: lesson +20, quiz star +5, game +15, letter +2, challenge +15, 100-level path XP */
    return { total: doneLessons * 20 + starTotal * 5 + gameWins * 15 + letters * 2 + challenges * 15 + levelXp,
             stars: starTotal, stickers: stickers, letters: letters, challenges: challenges };
  }

  /* ---------- profiles + migration ---------- */
  var profiles = get(PKEY, null);
  if (!profiles || !profiles.length) {
    profiles = [{ id: 'p1', name: 'ഞാൻ', color: COLORS[0], data: snapshot(), history: {} }];
    set(PKEY, profiles); set(AKEY, 'p1');
  }
  var activeId = get(AKEY, profiles[0].id);
  function active() { return profiles.filter(function (p) { return p.id === activeId; })[0] || profiles[0]; }
  function saveActive() { var a = active(); a.data = snapshot(); a.history = a.history || {}; a.history[today()] = points(a.data).total; set(PKEY, profiles); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function weekly(p) {
    var h = p.history || {}, dates = Object.keys(h).sort();
    var now = points(p.data).total;
    var cutoff = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    var base = null;
    dates.forEach(function (d) { if (d <= cutoff) base = h[d]; });
    if (base == null) base = dates.length ? h[dates[0]] : now;
    return Math.max(0, now - base);
  }
  saveActive();

  function avatar(p, size) {
    return '<span class="k-avatar" style="background:' + p.color + ';width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * .45) + 'px" aria-hidden="true">' + esc((p.name || '?').trim().charAt(0) || '?') + '</span>';
  }
  function ranked(tab) {
    return profiles.map(function (p) {
      var pts = points(p.data);
      return { p: p, pts: pts, score: tab === 'weekly' ? weekly(p) : pts.total };
    }).sort(function (a, b) { return b.score - a.score; });
  }
  function switchTo(id) {
    if (id === activeId) return;
    saveActive();
    activeId = id; set(AKEY, id);
    restore(active().data);
    location.reload();
  }

  /* ---------- home widget ---------- */
  var grid = document.querySelector('.k-grid');
  if (grid && location.pathname === '/kids/') {
    var w = el('section', 'k-leader-widget');
    var top = ranked('all').slice(0, 3);
    w.innerHTML = '<h2>🏆 മുന്നിൽ നിൽക്കുന്നവർ</h2>' +
      '<ol class="k-leader-mini">' + top.map(function (r, i) {
        return '<li>' + avatar(r.p, 44) + '<span class="k-leader-name">' + esc(r.p.name) + (r.p.id === activeId ? ' (ഞാൻ)' : '') + '</span><strong>' + r.score + ' പോയിന്റ്</strong></li>';
      }).join('') + '</ol>' +
      '<a class="btn" href="leaderboard/">Leaderboard കാണാം</a>';
    grid.parentNode.insertBefore(w, grid);
  }

  /* ---------- leaderboard page ---------- */
  var mount = document.getElementById('kids-leaderboard');
  if (!mount) return;
  var tab = 'all';
  function render() {
    var rows = ranked(tab);
    var podiumOrder = [rows[1], rows[0], rows[2]].filter(Boolean);
    var heights = { 0: 110, 1: 80, 2: 60 };
    var html = '<div class="k-leader-tabs" role="tablist">' +
      '<button type="button" role="tab" data-tab="all" class="' + (tab === 'all' ? 'on' : '') + '">ആകെ</button>' +
      '<button type="button" role="tab" data-tab="weekly" class="' + (tab === 'weekly' ? 'on' : '') + '">ഈ ആഴ്ച</button></div>';
    if (rows.length) {
      html += '<div class="k-podium">' + podiumOrder.map(function (r) {
        var rank = rows.indexOf(r);
        return '<div class="k-podium-slot rank' + (rank + 1) + '">' + avatar(r.p, rank === 0 ? 84 : 64) +
          '<div class="k-podium-name">' + esc(r.p.name) + '</div><div class="k-podium-pts">' + r.score + ' പോയിന്റ്</div>' +
          '<div class="k-podium-block" style="height:' + heights[rank] + 'px;background:' + r.p.color + '">' + (rank + 1) + '</div></div>';
      }).join('') + '</div>';
    }
    html += '<ol class="k-leader-list">' + rows.map(function (r, i) {
      return '<li class="' + (r.p.id === activeId ? 'me' : '') + '"><span class="k-leader-rank">' + (i + 1) + '</span>' + avatar(r.p, 48) +
        '<span class="k-leader-info"><strong>' + esc(r.p.name) + (r.p.id === activeId ? ' (കളിക്കുന്നത്)' : '') + '</strong>' +
        '<small>★ ' + r.pts.stars + ' · സ്റ്റിക്കർ ' + r.pts.stickers + '/8 · അക്ഷരം ' + r.pts.letters + '/28 · വെല്ലുവിളി ' + r.pts.challenges + '</small></span>' +
        '<strong class="k-leader-score">' + r.score + '</strong>' +
        (r.p.id !== activeId ? '<button type="button" class="btn k-switch-btn" data-switch="' + r.p.id + '">കളിക്കാം</button>' : '') +
        (profiles.length > 1 ? '<button type="button" class="btn k-del-btn" data-del="' + r.p.id + '" aria-label="' + esc(r.p.name) + ' ഒഴിവാക്കുക">✕</button>' : '') +
        '</li>';
    }).join('') + '</ol>';
    html += '<form class="k-add-profile" id="k-add-profile"><h2>പുതിയ കളിക്കാരൻ</h2>' +
      '<label>പേര് <input id="k-new-name" type="text" maxlength="20" required placeholder="കുട്ടിയുടെ പേര്"></label>' +
      '<div class="k-color-row" role="radiogroup" aria-label="നിറം">' + COLORS.map(function (c, i) {
        return '<button type="button" class="k-color-dot' + (i === 0 ? ' on' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="നിറം ' + (i + 1) + '"></button>';
      }).join('') + '</div>' +
      '<button type="submit" class="btn btn-primary">ചേർക്കൂ</button></form>' +
      '<p class="k-leader-note">ഈ leaderboard ഈ ഫോൺ/ടാബ്ലെറ്റിൽ മാത്രമാണ്. വീട്ടിലെ ഓരോ കുട്ടിക്കും ഓരോ പേര് ചേർത്ത് മാറി മാറി കളിക്കാം.</p>';
    mount.innerHTML = html;

    mount.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { tab = b.getAttribute('data-tab'); render(); });
    });
    mount.querySelectorAll('[data-switch]').forEach(function (b) {
      b.addEventListener('click', function () { switchTo(b.getAttribute('data-switch')); });
    });
    mount.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-del');
        var p = profiles.filter(function (x) { return x.id === id; })[0];
        if (!confirm(p.name + ' എന്ന കളിക്കാരനെയും പോയിന്റുകളും ഒഴിവാക്കണോ?')) return;
        profiles = profiles.filter(function (x) { return x.id !== id; });
        set(PKEY, profiles);
        if (id === activeId) { activeId = profiles[0].id; set(AKEY, activeId); restore(active().data); location.reload(); return; }
        render();
      });
    });
    var chosen = COLORS[0];
    mount.querySelectorAll('.k-color-dot').forEach(function (d) {
      d.addEventListener('click', function () {
        mount.querySelectorAll('.k-color-dot').forEach(function (x) { x.classList.remove('on'); });
        d.classList.add('on'); chosen = d.getAttribute('data-color');
      });
    });
    document.getElementById('k-add-profile').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = document.getElementById('k-new-name').value.trim();
      if (!name) return;
      saveActive();
      var np = { id: 'p' + Date.now(), name: name, color: chosen, data: {}, history: {} };
      profiles.push(np); set(PKEY, profiles);
      switchTo(np.id);
    });
  }
  render();
})();
