/* Bookmarks, saved page, WhatsApp share, share-card image, font size */
(function () {
  var KEY = 'manaara-bookmarks';
  function get() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  var path = location.pathname;

  /* bookmark button on articles */
  var btn = document.querySelector('.bookmark-btn');
  if (btn) {
    var title = (document.querySelector('h1') || {}).textContent || document.title;
    var paint = function () {
      var on = get().some(function (b) { return b.path === path; });
      btn.textContent = on ? 'സൂക്ഷിച്ചു ✓' : 'സൂക്ഷിക്കുക';
      btn.classList.toggle('is-on', on);
    };
    btn.addEventListener('click', function () {
      var list = get();
      if (list.some(function (b) { return b.path === path; })) list = list.filter(function (b) { return b.path !== path; });
      else list.unshift({ path: path, title: title.trim(), at: Date.now() });
      set(list); paint();
    });
    paint();
  }

  /* saved page */
  var savedBox = document.getElementById('saved-list');
  if (savedBox) {
    var renderSaved = function () {
      var list = get();
      if (!list.length) {
        savedBox.innerHTML = '<li class="empty">ഇതുവരെ ഒന്നും സൂക്ഷിച്ചിട്ടില്ല. ഒരു ലേഖനത്തിൽ "സൂക്ഷിക്കുക" അമർത്തിയാൽ അത് ഇവിടെ വരും.</li>';
        return;
      }
      savedBox.innerHTML = list.map(function (b) {
        return '<li class="card"><a href="' + b.path + '"><span class="card-title">' + b.title + '</span></a>' +
          '<button type="button" class="btn saved-remove" data-path="' + b.path + '">നീക്കുക</button></li>';
      }).join('');
    };
    savedBox.addEventListener('click', function (e) {
      var rm = e.target.closest('.saved-remove');
      if (!rm) return;
      set(get().filter(function (b) { return b.path !== rm.getAttribute('data-path'); }));
      renderSaved();
    });
    renderSaved();
  }

  /* WhatsApp share */
  var wa = document.querySelector('.wa-share');
  if (wa) {
    wa.href = 'https://wa.me/?text=' + encodeURIComponent(document.title.replace(/ \| മനാറ$/, '') + '\n' + location.href);
  }

  /* share-card image (canvas, cream/green) */
  var card = document.querySelector('.share-card-btn');
  if (card) {
    card.addEventListener('click', function () {
      var title = ((document.querySelector('h1') || {}).textContent || document.title).trim();
      var c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
      var x = c.getContext('2d');
      x.fillStyle = '#f7f4ec'; x.fillRect(0, 0, 1080, 1080);
      x.fillStyle = '#0e5b43'; x.fillRect(0, 0, 1080, 190);
      x.fillStyle = '#ffffff'; x.font = '700 84px Manjari, sans-serif'; x.textAlign = 'center';
      x.fillText('മനാറ', 540, 125);
      x.fillStyle = '#1e1d19'; x.font = '700 64px Manjari, sans-serif';
      var words = title.split(/\s+/), lines = [], line = '';
      words.forEach(function (w) {
        if (x.measureText(line + ' ' + w).width > 880 && line) { lines.push(line); line = w; }
        else line = line ? line + ' ' + w : w;
      });
      if (line) lines.push(line);
      lines.slice(0, 6).forEach(function (l, i) { x.fillText(l, 540, 420 + i * 95); });
      x.fillStyle = '#0e5b43'; x.font = '400 40px Manjari, sans-serif';
      x.fillText('manaara.pages.dev', 540, 980);
      c.toBlob(function (blob) {
        var file = new File([blob], 'manaara-share.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: title, url: location.href }).catch(function () {});
        } else {
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = 'manaara-share.png'; a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        }
      }, 'image/png');
    });
  }

  /* font size A- / A+ */
  var dec = document.querySelector('.font-dec'), inc = document.querySelector('.font-inc');
  function applyFont(v) {
    document.documentElement.style.setProperty('--font-scale', v);
    try { localStorage.setItem('manaara-font-scale', v); } catch (e) {}
  }
  function curFont() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--font-scale'));
    return isNaN(v) ? 1 : v;
  }
  if (dec) dec.addEventListener('click', function () { applyFont(Math.max(0.85, +(curFont() - 0.1).toFixed(2))); });
  if (inc) inc.addEventListener('click', function () { applyFont(Math.min(1.4, +(curFont() + 0.1).toFixed(2))); });
})();
