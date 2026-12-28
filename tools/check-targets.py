#!/usr/bin/env python3
"""Fail loudly if any interactive control outside body prose is under 44px.

Serves dist/, loads a measuring page in headless Chrome at 390px wide, and reads
the result. Inline links inside article prose are excluded on purpose: a reading
site cannot give a paragraph link a 44px box without tearing the text apart.

Usage: python3 tools/check-targets.py [path]   (default /namaskaram-samayam/)
Exit code 0 = clean, 1 = at least one control under 44, 2 = could not run.
"""
import http.server
import os
import re
import socketserver
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
PAGE = sys.argv[1] if len(sys.argv) > 1 else '/namaskaram-samayam/'
PORT = 0

MEASURE = """<!doctype html><html><head><meta charset="utf-8"></head><body>
<pre id="out">measuring</pre>
<iframe id="f" src="%s" width="390" height="600"></iframe>
<script>
document.getElementById('f').addEventListener('load', function () {
  var d = this.contentDocument;
  var bad = [];
  d.querySelectorAll('a, button, select, input, [role="button"]').forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    if (el.closest('p, article li, .ml, .lede, .era-desc, .card-desc')) return;
    if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
      var lab = el.closest('label');
      if (lab) { var lr = lab.getBoundingClientRect(); if (lr.width >= 44 && lr.height >= 44) return; }
    }
    if (r.height < 44 || r.width < 44) bad.push(Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + el.tagName + '.' + (el.className || '') + ' up=' + (el.parentElement ? el.parentElement.tagName + '.' + (el.parentElement.className||'') + '>' + (el.parentElement.parentElement ? el.parentElement.parentElement.tagName + '.' + (el.parentElement.parentElement.className||'') : '') : ''));
  });
  document.getElementById('out').textContent = bad.length ? 'UNDER44 ' + bad.length + '\\n' + bad.join('\\n') : 'CLEAN';
});
</script></body></html>
""" % PAGE


class Server(socketserver.TCPServer):
    allow_reuse_address = True


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=DIST, **kw)

    def log_message(self, *a):
        pass


def main():
    if not os.path.isdir(DIST):
        print('no dist/ to check')
        return 2
    with tempfile.NamedTemporaryFile('w', suffix='.html', dir=DIST, delete=False, encoding='utf-8') as f:
        f.write(MEASURE)
        probe = os.path.basename(f.name)
    try:
        with Server(('127.0.0.1', PORT), Handler) as httpd:
            port = httpd.server_address[1]
            t = threading.Thread(target=httpd.serve_forever, daemon=True)
            t.start()
            try:
                out = subprocess.run(
                    ['google-chrome', '--headless=new', '--disable-gpu', '--no-sandbox',
                     '--virtual-time-budget=4000', '--dump-dom',
                     'http://127.0.0.1:%d/%s' % (port, probe)],
                    capture_output=True, text=True, timeout=90).stdout
            except Exception as e:
                print('could not run headless chrome:', e)
                return 2
            httpd.shutdown()
    finally:
        os.unlink(os.path.join(DIST, probe))

    m = re.search(r'<pre id="out">(.*?)</pre>', out, re.S)
    if not m:
        print('no measurement came back')
        return 2
    result = m.group(1).strip()
    if result.startswith('CLEAN'):
        print('tap targets clean on', PAGE)
        return 0
    print('TAP TARGETS UNDER 44 on', PAGE)
    print(result)
    return 1


if __name__ == '__main__':
    sys.exit(main())
