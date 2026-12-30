
export async function onRequestGet({ request }) {
  const out = {};
  if (new URL(request.url).searchParams.get('reset') === '1') {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    await caches.default.delete(new Request('https://rate-limit.internal/' + encodeURIComponent(ip)));
    out.reset = ip;
  }
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = 'THREW: ' + (e && e.message); } };
  await step('caches', () => typeof caches + '/' + typeof (caches && caches.default));
  await step('cacheMatch', async () => String(await caches.default.match(new Request('https://rate-limit.internal/x'))));
  await step('cachePut', async () => { await caches.default.put(new Request('https://rate-limit.internal/x'), new Response('1', { headers: { 'cache-control': 'max-age=3600' } })); return 'put ok'; });
  await step('btoa', () => btoa(String.fromCharCode(...new Uint8Array(4))));
  await step('pbkdf2-600000', async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('x'), 'PBKDF2', false, ['deriveBits']);
    const t0 = Date.now();
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 600000 }, key, 256);
    return 'bits ' + new Uint8Array(bits).length + ' in ' + (Date.now() - t0) + 'ms';
  });
  await step('pbkdf2-100000', async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('x'), 'PBKDF2', false, ['deriveBits']);
    const t0 = Date.now();
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 100000 }, key, 256);
    return 'bits ' + new Uint8Array(bits).length + ' in ' + (Date.now() - t0) + 'ms';
  });
  await step('pbkdf2-1000', async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('x'), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 1000 }, key, 256);
    return 'bits ' + new Uint8Array(bits).length;
  });
  return new Response(JSON.stringify(out, null, 1), { headers: { 'content-type': 'application/json' } });
}
