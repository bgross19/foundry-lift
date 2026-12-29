import { describe, expect, it } from 'vitest';
import {
  COMPANY_LEGAL_NAME,
  COPYRIGHT_NOTICE,
  SUPPORT_EMAIL,
} from '../../data/legal';
import { handleRequest } from '../../../worker/index';
import {
  BILLING_ENFORCEMENT_ENABLED,
  COACHING_FEATURES_ENABLED,
  PT_WORKSPACE_ENABLED,
} from '../featureFlags';

describe('legal notices & Cloudflare hosting config', () => {
  it('defines Bebop Solutions LLC legal constants cleanly', () => {
    expect(COMPANY_LEGAL_NAME).toBe('Bebop Solutions LLC');
    expect(COPYRIGHT_NOTICE).toContain('Bebop Solutions LLC');
    expect(SUPPORT_EMAIL).toBe('support@foundrylift.com');
  });

  it('includes Bebop Solutions LLC attribution in all standalone legal, support, and landing pages', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string;
      existsSync(fileUrl: URL): boolean;
    };

    for (const file of ['privacy.html', 'terms.html', 'support.html', 'landing.html']) {
      const html = fs.readFileSync(
        new URL(`../../../public/${file}`, import.meta.url),
        'utf8'
      );
      expect(html).toContain('Bebop Solutions LLC');
      expect(html).toContain('support@foundrylift.com');
      expect(html).toContain('https://bebop.solutions/');
    }

    const landingHtml = fs.readFileSync(
      new URL('../../../public/landing.html', import.meta.url),
      'utf8'
    );
    expect(landingHtml).toContain('https://app.foundrylift.com/');
    expect(landingHtml).toContain('App Store');
    expect(landingHtml).toContain('Google Play');
    expect(landingHtml).toContain('id="pricing"');
    expect(landingHtml).toContain('$24.99');
    expect(landingHtml).toContain('$19.99');
    expect(landingHtml).toContain('Founding Members');
    expect(landingHtml).toContain('7-day');
    expect(landingHtml).toContain('$14.99');
    expect(landingHtml).toContain('Buy the app once');
    expect(landingHtml).toContain('id="faq"');
    expect(landingHtml).toContain('Buy Once, Optional Sync Pass');
    expect(landingHtml).toContain('Physical Therapy');
    expect(landingHtml).toContain('Refer a Friend');
    expect(landingHtml).toContain('Give Foundry as a Gift');
    expect(landingHtml).toContain('twitter:card');
    expect(landingHtml).toContain('rel="canonical"');
    expect(landingHtml).toContain('https://foundrylift.com/og-image.png');
    expect(landingHtml).toContain('application/ld+json');
    expect(landingHtml).toContain('SoftwareApplication');
    expect(landingHtml).toContain('hybrid athlete workout tracker');
    expect(landingHtml).toContain('pay once');
    expect(landingHtml).toContain('Garmin Connect 4-day auto-push');
    expect(landingHtml).not.toContain('pending review');
    expect(landingHtml).not.toContain('in partner review');
    expect(landingHtml).not.toContain('upcoming Garmin');
    expect(landingHtml).not.toContain('3-day');

    expect(fs.existsSync(new URL('../../../public/og-image.png', import.meta.url))).toBe(true);
    const robotsTxt = fs.readFileSync(
      new URL('../../../public/robots.txt', import.meta.url),
      'utf8'
    );
    expect(robotsTxt).toContain('Sitemap: https://foundrylift.com/sitemap.xml');

    const sitemapXml = fs.readFileSync(
      new URL('../../../public/sitemap.xml', import.meta.url),
      'utf8'
    );
    expect(sitemapXml).toContain('https://foundrylift.com/</loc>');
    expect(sitemapXml).toContain('https://foundrylift.com/support</loc>');
    expect(sitemapXml).toContain('https://foundrylift.com/privacy</loc>');
    expect(sitemapXml).toContain('https://foundrylift.com/terms</loc>');

    const faviconSvg = fs.readFileSync(
      new URL('../../../public/favicon.svg', import.meta.url),
      'utf8'
    );
    expect(faviconSvg).toContain('#E94A27');
    expect(faviconSvg).toContain('#FFFFFF');
    expect(landingHtml).not.toContain('Coach Workspace');
    expect(landingHtml).not.toContain('Coaches &amp; Clubs');
    expect(COACHING_FEATURES_ENABLED).toBe(false);
    expect(PT_WORKSPACE_ENABLED).toBe(false);
    expect(BILLING_ENFORCEMENT_ENABLED).toBe(false);

    const privacyHtml = fs.readFileSync(
      new URL('../../../public/privacy.html', import.meta.url),
      'utf8'
    );
    expect(privacyHtml).toContain('December 28, 2026');
    expect(privacyHtml).toContain('rolling 4-day auto-sync');
    expect(privacyHtml).toContain('Apple Health');
    expect(privacyHtml).toContain('Health Connect');
    expect(privacyHtml).toContain('ExerciseSession');
    expect(privacyHtml).toContain('SleepSession');
    expect(privacyHtml).toContain('never sold');

    const termsHtml = fs.readFileSync(
      new URL('../../../public/terms.html', import.meta.url),
      'utf8'
    );
    expect(termsHtml).toContain('State of Indiana');
    expect(termsHtml).toContain('One-Time App Purchase');
    expect(termsHtml).toContain('$24.99');
    expect(termsHtml).toContain('Founding Member');
    expect(termsHtml).toContain('7-day');
    expect(termsHtml).toContain('Sync Pass');
    expect(termsHtml).toContain('Garmin Connect');
    expect(termsHtml).not.toContain('upcoming Garmin');
    expect(termsHtml).not.toContain('3-day');
    expect(termsHtml).not.toContain('Coach or Team subscriptions');
    expect(termsHtml).not.toContain('join a Coach workspace');
  });

  it('provides valid Cloudflare Workers Static Assets _headers, no conflicting _redirects, and portable SW notification URLs', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string;
      existsSync(fileUrl: URL): boolean;
    };

    const headers = fs.readFileSync(
      new URL('../../../public/_headers', import.meta.url),
      'utf8'
    );
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('Strict-Transport-Security: max-age=31536000');
    expect(headers).toContain("Content-Security-Policy: default-src 'self'");
    expect(headers).toContain('/sw.js');

    expect(
      fs.existsSync(new URL('../../../public/_redirects', import.meta.url))
    ).toBe(false);

    const swNotif = fs.readFileSync(
      new URL('../../../public/sw-notifications.js', import.meta.url),
      'utf8'
    );
    expect(swNotif).not.toContain('/foundry-lift/');

    const wranglerConfig = fs.readFileSync(
      new URL('../../../wrangler.jsonc', import.meta.url),
      'utf8'
    );
    expect(wranglerConfig).toContain('"name": "foundry-lift"');
    expect(wranglerConfig).toContain('"main": "worker/index.ts"');
    expect(wranglerConfig).toContain('"pattern": "foundrylift.com"');
    expect(wranglerConfig).toContain('"pattern": "app.foundrylift.com"');
    expect(wranglerConfig).toContain('"custom_domain": true');
    expect(wranglerConfig).toContain('"binding": "ASSETS"');
    expect(wranglerConfig).toContain('"directory": "./dist"');
    expect(wranglerConfig).toContain('"not_found_handling": "single-page-application"');
    expect(wranglerConfig).toContain('"binding": "EXERCISE_MEDIA"');
    expect(wranglerConfig).toContain('"bucket_name": "foundry-exercise-media"');
    expect(wranglerConfig).toContain('"previews"');
  });

  it('routes apex foundrylift.com to landing.html and app.foundrylift.com to the PWA', async () => {
    const fetchedPaths: string[] = [];
    const mockAssets = {
      async fetch(req: Request | string) {
        const u = new URL(typeof req === 'string' ? req : req.url);
        fetchedPaths.push(`${u.hostname}${u.pathname}`);
        return new Response(`served:${u.pathname}`, { status: 200 });
      },
    };

    const apexRes = await handleRequest(new Request('https://foundrylift.com/'), mockAssets);
    expect(apexRes.status).toBe(200);
    expect(await apexRes.text()).toBe('served:/landing');

    const dupLanding = await handleRequest(new Request('https://foundrylift.com/landing'), mockAssets);
    expect(dupLanding.status).toBe(301);
    expect(dupLanding.headers.get('location')).toBe('https://foundrylift.com/');

    const appAlias = await handleRequest(new Request('https://foundrylift.com/app'), mockAssets);
    expect(appAlias.status).toBe(302);
    expect(appAlias.headers.get('location')).toBe('https://app.foundrylift.com/');

    const demoRedirect = await handleRequest(new Request('https://foundrylift.com/?demo=1'), mockAssets);
    expect(demoRedirect.status).toBe(302);
    expect(demoRedirect.headers.get('location')).toBe('https://app.foundrylift.com/?demo=1');

    const pwaRes = await handleRequest(new Request('https://app.foundrylift.com/'), mockAssets);
    expect(pwaRes.status).toBe(200);
    expect(await pwaRes.text()).toBe('served:/');
    expect(pwaRes.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(pwaRes.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(pwaRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(pwaRes.headers.get('x-frame-options')).toBe('DENY');

    const wwwRes = await handleRequest(
      new Request('https://www.foundrylift.com/pricing?utm=test'),
      mockAssets
    );
    expect(wwwRes.status).toBe(301);
    expect(wwwRes.headers.get('location')).toBe('https://foundrylift.com/pricing?utm=test');
    expect(wwwRes.headers.get('strict-transport-security')).toContain('max-age=31536000');

    const appLandingRes = await handleRequest(
      new Request('https://app.foundrylift.com/landing'),
      mockAssets
    );
    expect(appLandingRes.status).toBe(301);
    expect(appLandingRes.headers.get('location')).toBe('https://foundrylift.com/');

    for (const param of ['gift=abc123', 'pt_plan=rx_9', 'ref=brian', 'referral=code1', 'tempohq_connect=1', 'coach_invite=tok', 'billing=success']) {
      const fwdRes = await handleRequest(
        new Request(`https://foundrylift.com/?${param}`),
        mockAssets
      );
      expect(fwdRes.status).toBe(302);
      expect(fwdRes.headers.get('location')).toBe(`https://app.foundrylift.com/?${param}`);
      expect(fwdRes.headers.get('content-security-policy')).toContain("default-src 'self'");
    }

    expect(apexRes.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(apexRes.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('serves R2 exercise motion clips with strict filename validation and HTTP 206 byte ranges', async () => {
    const mockAssets = {
      async fetch() {
        return new Response('assets-fallback', { status: 200 });
      },
    };
    const clipBytes = new TextEncoder().encode('0123456789');
    const mockBucket = {
      async get(key: string, options?: { range?: { offset?: number; length?: number } }) {
        if (key !== 'exercises/pt_clamshell.mp4') return null;
        if (options?.range) {
          const offset = options.range.offset ?? 0;
          const length = options.range.length ?? clipBytes.length - offset;
          return {
            body: clipBytes.slice(offset, offset + length),
            size: clipBytes.length,
            httpEtag: '"etag-pt-clamshell"',
            httpMetadata: { contentType: 'video/mp4' },
            range: { offset, length },
          };
        }
        return {
          body: clipBytes,
          size: clipBytes.length,
          httpEtag: '"etag-pt-clamshell"',
          httpMetadata: { contentType: 'video/mp4' },
        };
      },
    };

    const traversalRes = await handleRequest(
      new Request('https://app.foundrylift.com/media/exercises/%2e%2e%2fsecrets.mp4'),
      mockAssets,
      mockBucket
    );
    expect(traversalRes.status).toBe(400);

    const badExtRes = await handleRequest(
      new Request('https://app.foundrylift.com/media/exercises/pt_clamshell.jpg'),
      mockAssets,
      mockBucket
    );
    expect(badExtRes.status).toBe(400);

    const noBindingRes = await handleRequest(
      new Request('https://app.foundrylift.com/media/exercises/pt_clamshell.mp4'),
      mockAssets
    );
    expect(noBindingRes.status).toBe(404);

    const missingObjectRes = await handleRequest(
      new Request('https://app.foundrylift.com/media/exercises/missing_clip.mp4'),
      mockAssets,
      mockBucket
    );
    expect(missingObjectRes.status).toBe(404);

    const okRes = await handleRequest(
      new Request('https://app.foundrylift.com/media/exercises/pt_clamshell.mp4'),
      mockAssets,
      mockBucket
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('content-type')).toBe('video/mp4');
    expect(okRes.headers.get('accept-ranges')).toBe('bytes');
    expect(okRes.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await okRes.text()).toBe('0123456789');

    const rangeRes = await handleRequest(
      new Request('https://app.foundrylift.com/media/exercises/pt_clamshell.mp4', {
        headers: { Range: 'bytes=0-3' },
      }),
      mockAssets,
      mockBucket
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe('bytes 0-3/10');
    expect(rangeRes.headers.get('content-length')).toBe('4');
    expect(await rangeRes.text()).toBe('0123');
  });

  it('proxies /calendar/*.ics, /api/v1/*, and /mcp routes to Supabase Edge Functions and rejects bad ICS tokens', async () => {
    const calls: Array<{ url: string; method: string; auth: string | null }> = [];
    const mockUpstream = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        method: init?.method ?? 'GET',
        auth: headers.get('Authorization'),
      });
      return new Response('ok-upstream', { status: 200 });
    };
    const mockAssets = {
      fetch: async () => new Response('asset-ok', { status: 200 }),
    };

    const badIcsRes = await handleRequest(
      new Request('https://app.foundrylift.com/calendar/bad.ics'),
      mockAssets,
      undefined,
      mockUpstream
    );
    expect(badIcsRes.status).toBe(400);

    const validToken = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
    const goodIcsRes = await handleRequest(
      new Request(`https://app.foundrylift.com/calendar/${validToken}.ics`),
      mockAssets,
      undefined,
      mockUpstream
    );
    expect(goodIcsRes.status).toBe(200);
    expect(calls[0].url).toContain(`/functions/v1/calendar-feed?token=${validToken}`);

    const apiRes = await handleRequest(
      new Request('https://app.foundrylift.com/api/v1/workouts?limit=5', {
        method: 'GET',
        headers: { Authorization: 'Bearer fnd_live_secret' },
      }),
      mockAssets,
      undefined,
      mockUpstream
    );
    expect(apiRes.status).toBe(200);
    expect(calls[1].url).toContain('/functions/v1/foundry-api');
    expect(calls[1].url).toContain('route=workouts');
    expect(calls[1].url).toContain('limit=5');
    expect(calls[1].auth).toBe('Bearer fnd_live_secret');

    const mcpRes = await handleRequest(
      new Request('https://app.foundrylift.com/mcp', {
        method: 'POST',
        headers: { Authorization: 'Bearer fnd_live_secret', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      }),
      mockAssets,
      undefined,
      mockUpstream
    );
    expect(mcpRes.status).toBe(200);
    expect(calls[2].url).toContain('/functions/v1/foundry-api?mcp=1');
    expect(calls[2].method).toBe('POST');
  });

  it('lists Sync Pass upgrades including Foundry Wrapped, .ics feed, and Remote MCP Server on landing.html', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string;
    };
    const landingHtml = fs.readFileSync(
      new URL('../../../public/landing.html', import.meta.url),
      'utf8'
    );
    expect(landingHtml).toContain('Foundry Wrapped');
    expect(landingHtml).toContain('.ics');
    expect(landingHtml).toContain('MCP');
  });

  it('showcases Desktop Studio, Cycling/FTP, zero offline paywalls, and indie developer support on landing.html', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string;
    };
    const landingHtml = fs.readFileSync(
      new URL('../../../public/landing.html', import.meta.url),
      'utf8'
    );
    expect(landingHtml).toContain('id="desktop-studio"');
    expect(landingHtml).toContain('Desktop Training Studio');
    expect(landingHtml).toContain('Cycling');
    expect(landingHtml).toContain('FTP');
    expect(landingHtml.toLowerCase()).toContain('nothing offline is paywalled');
    expect(landingHtml.toLowerCase()).toContain('indie developers');
  });
});
