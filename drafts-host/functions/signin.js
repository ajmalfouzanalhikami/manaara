/* The sign-in page. It is the only HTML the host serves without a session. */
const page = (next) => `<!doctype html><html lang="ml"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>മനാറ കരടുകൾ</title>
<style>
:root{color-scheme:light}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f4ec;font:16px/1.6 system-ui,sans-serif;color:#1d1d1b}
.card{width:min(92vw,26rem);background:#fff;border:1px solid #d9d3c4;border-radius:14px;padding:28px 24px}
h1{font-size:1.15rem;margin:0 0 6px}
p{margin:0 0 18px;color:#555;font-size:.92rem}
input{width:100%;padding:12px;border:1px solid #d9d3c4;border-radius:10px;font:inherit}
button{margin-top:14px;width:100%;padding:13px;border:0;border-radius:999px;background:#0e5b43;color:#fff;font:inherit}
.err{margin-top:12px;color:#8a2b2b;font-size:.9rem;min-height:1.2em}
</style></head><body><form class="card" id="f">
<h1>മനാറ കരടുകൾ</h1>
<p>ഈ താളുകൾ പ്രസിദ്ധീകരിച്ചിട്ടില്ല. കാണാൻ പാസ്‌വേഡ് നൽകുക.</p>
<input type="password" id="p" autocomplete="current-password" autofocus>
<button type="submit">തുറക്കുക</button>
<div class="err" id="e"></div></form>
<script>
const next = ${JSON.stringify(next)};
document.getElementById('f').onsubmit = async (ev) => {
  ev.preventDefault();
  const e = document.getElementById('e'); e.textContent = '';
  const r = await fetch('/api/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: document.getElementById('p').value }) });
  if (r.ok) { location.href = next; return; }
  e.textContent = r.status === 429 ? 'വളരെയധികം ശ്രമങ്ങൾ. കുറച്ചു കഴിഞ്ഞ് വീണ്ടും.' : 'പാസ്‌വേഡ് ശരിയല്ല.';
};
</script></body></html>`;

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const next = url.searchParams.get('next') || '/drafts/';
  const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/drafts/';
  return new Response(page(safe), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
