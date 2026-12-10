export interface AssetsFetcher {
  fetch(request: Request | string): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsFetcher;
}

const MARKETING_HOSTS = new Set(['foundrylift.com', 'www.foundrylift.com']);
const APP_ORIGIN = 'https://app.foundrylift.com';
const SUPABASE_WEEKLY_DIGEST_URL =
  'https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/weekly-digest';

export async function handleRequest(
  request: Request,
  assets: AssetsFetcher
): Promise<Response> {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();

  if (url.pathname === '/unsubscribe') {
    const token = url.searchParams.get('token')?.trim() ?? '';
    if (!token) {
      return Response.redirect(`${APP_ORIGIN}/`, 302);
    }
    const upstreamUrl = `${SUPABASE_WEEKLY_DIGEST_URL}?unsubscribe=${encodeURIComponent(token)}`;
    const upstreamMethod = request.method === 'POST' ? 'POST' : 'GET';
    const upstreamRes = await fetch(upstreamUrl, {
      method: upstreamMethod,
      headers: {
        'Content-Type':
          request.headers.get('content-type') ?? 'application/x-www-form-urlencoded',
      },
      body: upstreamMethod === 'POST' ? await request.text() : undefined,
    });
    const body = await upstreamRes.text();
    const contentType =
      upstreamRes.headers.get('content-type') ?? 'text/html; charset=utf-8';
    return new Response(body, {
      status: upstreamRes.status,
      headers: { 'Content-Type': contentType },
    });
  }

  if (MARKETING_HOSTS.has(host)) {
    if (url.pathname === '/app' || url.pathname.startsWith('/app/')) {
      const target = new URL('/', APP_ORIGIN);
      target.search = url.search;
      return Response.redirect(target.toString(), 302);
    }

    if (url.pathname === '/landing' || url.pathname === '/landing.html') {
      return Response.redirect('https://foundrylift.com/', 301);
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      if (
        url.searchParams.has('demo') ||
        url.searchParams.has('code') ||
        url.searchParams.has('state') ||
        url.searchParams.has('token_hash')
      ) {
        const target = new URL('/', APP_ORIGIN);
        target.search = url.search;
        return Response.redirect(target.toString(), 302);
      }

      const landingUrl = new URL('/landing', request.url);
      let res = await assets.fetch(
        new Request(landingUrl.toString(), {
          method: request.method,
          headers: request.headers,
        })
      );
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (loc) {
          res = await assets.fetch(
            new Request(new URL(loc, landingUrl).toString(), {
              method: request.method,
              headers: request.headers,
            })
          );
        }
      }
      return res;
    }
  }

  return assets.fetch(request);
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env.ASSETS);
  },
};
