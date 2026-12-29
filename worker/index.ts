export interface AssetsFetcher {
  fetch(request: Request | string): Promise<Response>;
}

export interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array> | BodyInit | null;
  size: number;
  httpEtag?: string;
  httpMetadata?: { contentType?: string };
  range?: { offset: number; length?: number };
}

export interface R2BucketLike {
  get(
    key: string,
    options?: { range?: { offset?: number; length?: number } }
  ): Promise<R2ObjectBodyLike | null>;
}

export interface Env {
  ASSETS: AssetsFetcher;
  EXERCISE_MEDIA?: R2BucketLike;
}

const MARKETING_HOSTS = new Set(['foundrylift.com', 'www.foundrylift.com']);
const APP_ORIGIN = 'https://app.foundrylift.com';
const SUPABASE_WEEKLY_DIGEST_URL =
  'https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/weekly-digest';
const SUPABASE_CALENDAR_FEED_URL =
  'https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/calendar-feed';
const SUPABASE_FOUNDRY_API_URL =
  'https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/foundry-api';
const EXERCISE_MEDIA_PATH_PREFIX = '/media/exercises/';
const EXERCISE_MEDIA_FILENAME_RE = /^[a-z0-9_]+\.(mp4|webm)$/i;
const CALENDAR_FEED_RE = /^\/calendar\/([a-f0-9]{32,64})\.ics$/i;
const APP_FORWARD_QUERY_PARAMS = [
  'demo',
  'code',
  'state',
  'token_hash',
  'gift',
  'pt_plan',
  'coach_invite',
  'tempohq_connect',
  'billing',
  'ref',
  'referral',
];

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://js.stripe.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://js.stripe.com https://checkout.stripe.com https://accounts.google.com https://apis.garmin.com https://connect.garmin.com https://www.strava.com; frame-src 'self' https://js.stripe.com https://checkout.stripe.com https://accounts.google.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
};

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function parseByteRange(
  rangeHeader: string | null
): { offset: number; end?: number } | 'invalid' | null {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return 'invalid';
  const offset = Number(match[1]);
  const end = match[2] ? Number(match[2]) : undefined;
  if (!Number.isSafeInteger(offset) || offset < 0) return 'invalid';
  if (end !== undefined && (!Number.isSafeInteger(end) || end < offset)) {
    return 'invalid';
  }
  return { offset, end };
}

async function handleExerciseMediaRequest(
  request: Request,
  filename: string,
  exerciseMedia?: R2BucketLike
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    });
  }

  if (!EXERCISE_MEDIA_FILENAME_RE.test(filename)) {
    return new Response('Invalid media filename', { status: 400 });
  }

  if (!exerciseMedia) {
    return new Response(
      JSON.stringify({ error: 'Media storage not configured' }),
      {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const parsedRange = parseByteRange(request.headers.get('range'));
  if (parsedRange === 'invalid') {
    return new Response('Requested Range Not Satisfiable', { status: 416 });
  }

  const objectKey = `exercises/${filename}`;
  const getOptions =
    parsedRange !== null
      ? {
          range:
            parsedRange.end !== undefined
              ? {
                  offset: parsedRange.offset,
                  length: parsedRange.end - parsedRange.offset + 1,
                }
              : { offset: parsedRange.offset },
        }
      : undefined;

  const object = await exerciseMedia.get(objectKey, getOptions);
  if (!object) {
    return new Response('Not Found', { status: 404 });
  }

  const contentType =
    object.httpMetadata?.contentType ??
    (filename.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4');
  const headers = new Headers({
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  if (object.httpEtag) {
    headers.set('ETag', object.httpEtag);
  }

  if (parsedRange !== null) {
    if (parsedRange.offset >= object.size) {
      return new Response('Requested Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': `bytes */${object.size}` },
      });
    }
    const offset = object.range?.offset ?? parsedRange.offset;
    const defaultLength =
      parsedRange.end !== undefined
        ? Math.min(object.size - offset, parsedRange.end - offset + 1)
        : object.size - offset;
    const length = object.range?.length ?? defaultLength;
    const end = Math.max(offset, offset + length - 1);
    headers.set('Content-Range', `bytes ${offset}-${end}/${object.size}`);
    headers.set('Content-Length', String(length));
    return new Response(request.method === 'HEAD' ? null : (object.body as BodyInit), {
      status: 206,
      headers,
    });
  }

  headers.set('Content-Length', String(object.size));
  return new Response(request.method === 'HEAD' ? null : (object.body as BodyInit), {
    status: 200,
    headers,
  });
}

export type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export async function handleRequest(
  request: Request,
  assets: AssetsFetcher,
  exerciseMedia?: R2BucketLike,
  upstreamFetch: FetchLike = fetch
): Promise<Response> {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();

  if (url.pathname.startsWith(EXERCISE_MEDIA_PATH_PREFIX)) {
    const rawFilename = url.pathname.slice(EXERCISE_MEDIA_PATH_PREFIX.length);
    return handleExerciseMediaRequest(request, rawFilename, exerciseMedia);
  }

  if (url.pathname.startsWith('/calendar/')) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD' },
      });
    }
    const calMatch = CALENDAR_FEED_RE.exec(url.pathname);
    if (!calMatch) {
      return new Response('Invalid calendar feed URL', { status: 400 });
    }
    const targetUrl = `${SUPABASE_CALENDAR_FEED_URL}?token=${encodeURIComponent(calMatch[1])}`;
    return upstreamFetch(targetUrl, { method: request.method });
  }

  if (url.pathname.startsWith('/api/v1/')) {
    const subpath = url.pathname.slice('/api/v1/'.length);
    const upstreamUrl = new URL(SUPABASE_FOUNDRY_API_URL);
    url.searchParams.forEach((value, key) => {
      upstreamUrl.searchParams.append(key, value);
    });
    upstreamUrl.searchParams.set('route', subpath);

    const headers = new Headers();
    for (const h of ['authorization', 'x-api-key', 'content-type', 'accept']) {
      const val = request.headers.get(h);
      if (val) headers.set(h, val);
    }

    const body =
      request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS'
        ? await request.arrayBuffer()
        : undefined;

    return upstreamFetch(upstreamUrl.toString(), {
      method: request.method,
      headers,
      body,
    });
  }

  if (url.pathname === '/mcp' || url.pathname === '/mcp/') {
    const upstreamUrl = `${SUPABASE_FOUNDRY_API_URL}?mcp=1`;
    const headers = new Headers();
    for (const h of ['authorization', 'x-api-key', 'content-type', 'accept']) {
      const val = request.headers.get(h);
      if (val) headers.set(h, val);
    }

    const body =
      request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS'
        ? await request.arrayBuffer()
        : undefined;

    return upstreamFetch(upstreamUrl, {
      method: request.method,
      headers,
      body,
    });
  }

  if (url.pathname === '/unsubscribe') {
    const token = url.searchParams.get('token')?.trim() ?? '';
    if (!token) {
      return withSecurityHeaders(Response.redirect(`${APP_ORIGIN}/`, 302));
    }
    const upstreamUrl = `${SUPABASE_WEEKLY_DIGEST_URL}?unsubscribe=${encodeURIComponent(token)}`;
    const upstreamMethod = request.method === 'POST' ? 'POST' : 'GET';
    const upstreamRes = await upstreamFetch(upstreamUrl, {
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
    return withSecurityHeaders(
      new Response(body, {
        status: upstreamRes.status,
        headers: { 'Content-Type': contentType },
      })
    );
  }

  if (host === 'www.foundrylift.com') {
    return withSecurityHeaders(
      Response.redirect(`https://foundrylift.com${url.pathname}${url.search}`, 301)
    );
  }

  if (host === 'app.foundrylift.com' && (url.pathname === '/landing' || url.pathname === '/landing.html')) {
    return withSecurityHeaders(Response.redirect('https://foundrylift.com/', 301));
  }

  if (MARKETING_HOSTS.has(host)) {
    if (url.pathname === '/app' || url.pathname.startsWith('/app/')) {
      const target = new URL('/', APP_ORIGIN);
      target.search = url.search;
      return withSecurityHeaders(Response.redirect(target.toString(), 302));
    }

    if (url.pathname === '/landing' || url.pathname === '/landing.html') {
      return withSecurityHeaders(Response.redirect('https://foundrylift.com/', 301));
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      if (APP_FORWARD_QUERY_PARAMS.some((key) => url.searchParams.has(key))) {
        const target = new URL('/', APP_ORIGIN);
        target.search = url.search;
        return withSecurityHeaders(Response.redirect(target.toString(), 302));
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
      return withSecurityHeaders(res);
    }
  }

  return withSecurityHeaders(await assets.fetch(request));
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env.ASSETS, env.EXERCISE_MEDIA);
  },
};
