const INTERNAL_HEADERS = [
  'x-ayu-origin-secret', 'x-ayu-client-ip', 'x-forwarded-for',
  'x-forwarded-host', 'x-forwarded-proto', 'forwarded', 'host',
];

const PROTECTED_PUBLIC_IMAGES = new Set(['/shruti-kulkarni.webp']);

function isForeignImageEmbed(request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return true;
  const referer = request.headers.get('referer');
  if (!referer) return false;
  try {
    return new URL(referer).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}

async function serveProtectedImage(request, env) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  if (isForeignImageEmbed(request)) {
    return new Response('Image embedding is not permitted', {
      status: 403,
      headers: { 'cache-control': 'private, no-store', vary: 'Sec-Fetch-Site, Referer' },
    });
  }
  const asset = await env.ASSETS.fetch(request);
  const headers = new Headers(asset.headers);
  headers.set('cache-control', 'private, no-store');
  headers.set('cross-origin-resource-policy', 'same-origin');
  headers.set('x-robots-tag', 'noimageindex, noarchive');
  headers.set('vary', 'Sec-Fetch-Site, Referer');
  return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
}

export async function handleRequest(request, env) {
  const incoming = new URL(request.url);
  if (!incoming.pathname.startsWith('/api/')) {
    if (PROTECTED_PUBLIC_IMAGES.has(incoming.pathname)) return serveProtectedImage(request, env);
    return env.ASSETS.fetch(request);
  }
  if (!env.API_ORIGIN || !env.AYU_ORIGIN_SECRET) {
    return new Response('API proxy is not configured', { status: 503 });
  }
  const origin = new URL(env.API_ORIGIN);
  if (origin.protocol !== 'https:') return new Response('API origin must use HTTPS', { status: 503 });
  const upstreamUrl = new URL(incoming.pathname.slice(4) + incoming.search, origin);
  const headers = new Headers(request.headers);
  for (const name of INTERNAL_HEADERS) headers.delete(name);
  headers.set('x-ayu-origin-secret', env.AYU_ORIGIN_SECRET);
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('x-ayu-client-ip', clientIp);
  headers.set('x-ayu-public-origin', incoming.origin);

  try {
    const upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
    const responseHeaders = new Headers(upstream.headers);
    for (const name of ['access-control-allow-origin', 'access-control-allow-credentials', 'server']) {
      responseHeaders.delete(name);
    }
    responseHeaders.set('cache-control', 'private, no-store, max-age=0');
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return new Response('API temporarily unavailable', {
      status: 502,
      headers: { 'cache-control': 'private, no-store, max-age=0' },
    });
  }
}

export default { fetch: handleRequest };
