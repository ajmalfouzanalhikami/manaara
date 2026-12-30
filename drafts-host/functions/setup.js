/* The one-time setup page. It exists only while the host has no password: it
   takes the password he chooses, hashes it here, and shows the hash. The
   password itself is never stored, logged or returned; the hash is what goes
   into the project's DRAFTS_PASSWORD_HASH. */
const page = `<!doctype html><html lang="ml"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>മനാറ കരടുകൾ · പാസ്‌വേഡ് ഒരുക്കുക</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f4ec;font:16px/1.6 system-ui,sans-serif;color:#1d1d1b}
.card{width:min(92vw,30rem);background:#fff;border:1px solid #d9d3c4;border-radius:14px;padding:26px 22px}
h1{font-size:1.1rem;margin:0 0 6px}
p{margin:0 0 16px;color:#555;font-size:.92rem}
input{width:100%;padding:12px;border:1px solid #d9d3c4;border-radius:10px;font:inherit}
button{margin-top:14px;width:100%;padding:13px;border:0;border-radius:999px;background:#0e5b43;color:#fff;font:inherit}
pre{white-space:pre-wrap;word-break:break-all;background:#f7f4ec;border:1px solid #d9d3c4;border-radius:10px;padding:12px;font:13px/1.5 ui-monospace,monospace;margin-top:14px}
</style></head><body><form class="card" id="f">
<h1>പാസ്‌വേഡ് ഒരുക്കുക</h1>
<p>ഈ കരടുകൾ കാണാൻ ഉപയോഗിക്കേണ്ട പാസ്‌വേഡ് ഇവിടെ നൽകുക. ഇത് ഒരിക്കൽ മാത്രം. സേവ് ചെയ്തതിന് ശേഷം ഈ താൾ പ്രവർത്തിക്കില്ല.</p>
<input type="password" id="p" autocomplete="new-password" autofocus minlength="12">
<button type="submit">ഹാഷ് ഉണ്ടാക്കുക</button>
<pre id="out" hidden></pre></form>
<script>
document.getElementById('f').onsubmit = async (ev) => {
  ev.preventDefault();
  const out = document.getElementById('out');
  out.hidden = false; out.textContent = 'ഉണ്ടാക്കുന്നു…';
  const r = await fetch('/api/setup-hash', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: document.getElementById('p').value }) });
  const j = await r.json();
  out.textContent = r.ok ? j.hash : ('പിശക്: ' + (j.error || r.status));
};
</script></body></html>`;

export async function onRequestGet({ env }) {
  if (env.DRAFTS_PASSWORD_HASH) {
    return new Response('already configured', { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  return new Response(page, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
