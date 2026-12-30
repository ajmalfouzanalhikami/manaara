/* Citation popovers. Tap to open, tap outside or Escape to close.
   No hover dependency, no layout shift: the panel is fixed-positioned
   and placed from the button's rect, flipped up when the foot is near. */
(function () {
  'use strict';

  var openPop = null;
  var openBtn = null;

  function panelOf(btn) {
    var id = btn.getAttribute('aria-controls');
    return id ? document.getElementById(id) : null;
  }

  function place(btn, pop) {
    var gap = 8, edge = 8;
    var r = btn.getBoundingClientRect();
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var vw = document.documentElement.clientWidth;
    var vh = document.documentElement.clientHeight;

    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(edge, Math.min(left, vw - w - edge));

    var below = r.bottom + gap;
    var above = r.top - gap - h;
    var top = (below + h > vh - edge && above > edge) ? above : below;
    top = Math.max(edge, Math.min(top, vh - h - edge));

    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function close(silent) {
    if (!openPop) return;
    openPop.hidden = true;
    if (openBtn) {
      openBtn.setAttribute('aria-expanded', 'false');
      if (!silent) openBtn.focus({ preventScroll: true });
    }
    openPop = null; openBtn = null;
  }

  /* The panel goes below its chip whenever there is room, so it never covers
     the passage the reader is checking. When the chip sits low on the screen,
     lift the page by just enough to fit it rather than flipping the panel over
     the quote. Flipping up is the last resort, for the foot of the page. */
  function makeRoom(btn, pop) {
    var gap = 8, edge = 8;
    var r = btn.getBoundingClientRect();
    var vh = document.documentElement.clientHeight;
    var need = pop.offsetHeight + gap + edge;
    var roomBelow = vh - r.bottom;
    if (roomBelow >= need) return;
    var scrollable = window.pageYOffset || document.documentElement.scrollTop || 0;
    var move = Math.min(need - roomBelow, scrollable);
    if (move > 0) window.scrollBy(0, move);
  }

  function open(btn) {
    var pop = panelOf(btn);
    if (!pop) return;
    if (openPop && openPop !== pop) close(true);
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    openPop = pop; openBtn = btn;
    makeRoom(btn, pop);
    place(btn, pop);
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest && ev.target.closest('.cite-b');
    if (btn) {
      ev.preventDefault();
      if (btn === openBtn) close(); else open(btn);
      return;
    }
    if (openPop && !openPop.contains(ev.target)) close(true);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && openPop) { ev.stopPropagation(); close(); }
  });

  var reflow = function () { if (openPop && openBtn) place(openBtn, openPop); };
  window.addEventListener('resize', reflow);
  window.addEventListener('scroll', reflow, { passive: true });

  /* preview aid: ?cite=3 opens that citation on load, for a screenshot */
  var m = /[?&]cite=(\d+)/.exec(location.search);
  if (m) {
    var b = document.getElementById('cite-b-' + m[1]);
    if (b) window.addEventListener('load', function () { open(b); });
  }
})();
