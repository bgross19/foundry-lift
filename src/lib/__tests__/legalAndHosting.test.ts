import { describe, expect, it } from 'vitest';
import {
  COMPANY_LEGAL_NAME,
  COPYRIGHT_NOTICE,
  SUPPORT_EMAIL,
} from '../../data/legal';

describe('legal notices & Cloudflare Pages hosting config', () => {
  it('defines Bebop Solutions LLC legal constants cleanly', () => {
    expect(COMPANY_LEGAL_NAME).toBe('Bebop Solutions LLC');
    expect(COPYRIGHT_NOTICE).toContain('Bebop Solutions LLC');
    expect(SUPPORT_EMAIL).toBe('support@foundrylift.com');
  });

  it('includes Bebop Solutions LLC attribution in all standalone legal and support pages', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string;
    };

    for (const file of ['privacy.html', 'terms.html', 'support.html']) {
      const html = fs.readFileSync(
        new URL(`../../../public/${file}`, import.meta.url),
        'utf8'
      );
      expect(html).toContain('Bebop Solutions LLC');
      expect(html).toContain('support@foundrylift.com');
    }

    const termsHtml = fs.readFileSync(
      new URL('../../../public/terms.html', import.meta.url),
      'utf8'
    );
    expect(termsHtml).toContain('State of Indiana');
  });

  it('provides valid Cloudflare Pages _headers, _redirects, and portable SW notification URLs', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string;
    };

    const headers = fs.readFileSync(
      new URL('../../../public/_headers', import.meta.url),
      'utf8'
    );
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('/sw.js');

    const redirects = fs.readFileSync(
      new URL('../../../public/_redirects', import.meta.url),
      'utf8'
    );
    expect(redirects).toContain('/privacy /privacy.html 200');
    expect(redirects).toContain('/terms /terms.html 200');
    expect(redirects).toContain('/support /support.html 200');
    expect(redirects).toContain('/* /index.html 200');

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
    expect(wranglerConfig).toContain('"directory": "./dist"');
    expect(wranglerConfig).toContain('"not_found_handling": "single-page-application"');
  });
});
