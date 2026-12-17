import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../src/index.mjs';

const originalFetch = globalThis.fetch;

test.afterEach(() => { globalThis.fetch = originalFetch; });

test('non-API requests are served by the static asset binding', async () => {
  const response = await handleRequest(new Request('https://app.example.test/dashboard'), {
    ASSETS: { fetch: async () => new Response('asset') },
  });
  assert.equal(await response.text(), 'asset');
});

test('portfolio portrait is served only for same-origin or direct requests', async () => {
  let assetReads = 0;
  const env = {
    ASSETS: { fetch: async () => { assetReads += 1; return new Response('portrait', { headers: { 'content-type': 'image/webp' } }); } },
  };
  const sameOrigin = await handleRequest(new Request('https://app.example.test/shruti-kulkarni.webp', {
    headers: { referer: 'https://app.example.test/about', 'sec-fetch-site': 'same-origin' },
  }), env);
  assert.equal(sameOrigin.status, 200);
  assert.equal(await sameOrigin.text(), 'portrait');
  assert.equal(sameOrigin.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.match(sameOrigin.headers.get('x-robots-tag'), /noimageindex/);
  assert.match(sameOrigin.headers.get('cache-control'), /no-store/);

  const direct = await handleRequest(new Request('https://app.example.test/shruti-kulkarni.webp'), env);
  assert.equal(direct.status, 200);

  const hotlink = await handleRequest(new Request('https://app.example.test/shruti-kulkarni.webp', {
    headers: { referer: 'https://scraper.example/image', 'sec-fetch-site': 'cross-site' },
  }), env);
  assert.equal(hotlink.status, 403);
  assert.equal(assetReads, 2);
});

test('portfolio portrait rejects non-read methods', async () => {
  const response = await handleRequest(new Request('https://app.example.test/shruti-kulkarni.webp', { method: 'POST' }), {
    ASSETS: { fetch: async () => new Response('asset') },
  });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
});

test('API proxy strips spoofed headers and adds trusted edge values', async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init };
    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'content-type': 'application/json', 'set-cookie': '__Host-ayu.sid=value; Secure; HttpOnly; Path=/; SameSite=Lax' },
    });
  };
  const response = await handleRequest(new Request('https://app.example.test/api/auth/me?x=1', {
    headers: {
      'cf-connecting-ip': '198.51.100.10',
      'x-ayu-origin-secret': 'attacker',
      'x-ayu-client-ip': '203.0.113.5',
      'x-forwarded-for': '203.0.113.6',
      cookie: 'ayu.sid=value',
    },
  }), {
    API_ORIGIN: 'https://origin.example.test', AYU_ORIGIN_SECRET: 'real-secret',
    ASSETS: { fetch: async () => new Response('asset') },
  });
  assert.equal(captured.url, 'https://origin.example.test/auth/me?x=1');
  assert.equal(captured.init.headers.get('x-ayu-origin-secret'), 'real-secret');
  assert.equal(captured.init.headers.get('x-ayu-client-ip'), '198.51.100.10');
  assert.equal(captured.init.headers.get('x-forwarded-for'), null);
  assert.equal(captured.init.headers.get('cookie'), 'ayu.sid=value');
  assert.match(response.headers.get('set-cookie'), /SameSite=Lax/);
  assert.match(response.headers.get('cache-control'), /no-store/);
});

test('proxy refuses insecure or incomplete configuration and controls failures', async () => {
  const request = new Request('https://app.example.test/api/health');
  const assets = { fetch: async () => new Response('asset') };
  assert.equal((await handleRequest(request, { ASSETS: assets })).status, 503);
  assert.equal((await handleRequest(request, {
    ASSETS: assets, API_ORIGIN: 'http://origin.example.test', AYU_ORIGIN_SECRET: 'secret',
  })).status, 503);
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal((await handleRequest(request, {
    ASSETS: assets, API_ORIGIN: 'https://origin.example.test', AYU_ORIGIN_SECRET: 'secret',
  })).status, 502);
});
