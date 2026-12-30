/* Dua library: topic filter, copy, WhatsApp share */
(function () {
  var root = document.getElementById('dua-library');
  if (!root) return;
  var chips = root.querySelectorAll('.dua-chip');
  var cards = root.querySelectorAll('.dua-card');
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      chips.forEach(function (c) { c.classList.remove('is-on'); });
      chip.classList.add('is-on');
      var t = chip.getAttribute('data-topic');
      cards.forEach(function (card) {
        card.hidden = !(t === 'all' || card.getAttribute('data-topic') === t);
      });
    });
  });
  root.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-dua-copy],[data-dua-share]');
    if (!btn) return;
    var card = btn.closest('.dua-card');
    var text = card.querySelector('.dua-title').textContent.trim() + '\n' +
      card.querySelector('.ar').textContent.trim() + '\n' +
      card.querySelector('.dua-ml').textContent.trim() + '\n' +
      card.querySelector('.dua-src').textContent.trim() + '\n, മനാറ ' + location.href;
    if (btn.hasAttribute('data-dua-copy') && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(function () {
        var old = btn.textContent; btn.textContent = 'പകർത്തി';
        setTimeout(function () { btn.textContent = old; }, 1600);
      });
    } else {
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }
  });
})();
