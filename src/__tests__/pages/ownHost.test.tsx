import { render } from '@testing-library/react';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WebsitePage, { getServerSideProps } from '@/pages/s/[slug]/[[...page]]';
import tlsAllowed from '@/pages/api/tls-allowed';
import WebsiteService from '@/serivices/WebsiteService';
import { iWebsite } from '@/types/iWebsite';

// SMN-79 (showmine-admin specs/018-website-domains): websites on their subdomain and own domain.
vi.mock('@/serivices/WebsiteService', async importOriginal => {
  const actual: any = await importOriginal();
  return {
    default: {
      ...actual.default,
      getPublicWebsite: vi.fn(),
      countPageView: vi.fn(),
      lookupHost: vi.fn()
    }
  };
});
vi.mock('@/components/Header', () => ({
  default: ({ url }: any) => <div>canonical:{url || 'none'}</div>
}));
vi.mock('@/components/Page404', () => ({
  default: () => <div>not-found</div>
}));
vi.mock('next/head', () => ({
  default: ({ children }: any) => <>{children}</>
}));
vi.mock('@/components/Website/Site', () => ({
  default: () => <div>site</div>,
  getAllBlocks: () => [],
  getSections: () => []
}));

const website = (extra: Partial<iWebsite> = {}): iWebsite => ({
  version: 1,
  slug: 'bakery-abc123',
  companyId: 'company-1',
  company: { name: 'Bakery' },
  pages: [
    { slug: 'home', title: 'Home', sections: [] },
    { slug: 'pricing', title: 'Pricing', sections: [] }
  ],
  ...extra
});

const visit = async (
  host: string,
  page?: string[],
  query: object = {},
  slug = '_host'
) => {
  const res = { statusCode: 200, setHeader: vi.fn() };
  const result: any = await getServerSideProps({
    params: { slug, page },
    query,
    req: { method: 'GET', headers: { host, 'user-agent': 'Mozilla/5.0' } },
    res
  });
  return { res, result };
};

describe('a website on its own host', () => {
  beforeEach(() => {
    vi.mocked(WebsiteService.getPublicWebsite).mockReset();
    vi.mocked(WebsiteService.getPublicWebsite).mockResolvedValue(website());
    vi.mocked(WebsiteService.countPageView).mockReset();
    vi.mocked(WebsiteService.countPageView).mockResolvedValue({} as any);
    vi.mocked(WebsiteService.lookupHost).mockReset();
    vi.mocked(WebsiteService.lookupHost).mockResolvedValue({
      slug: 'bakery-abc123',
      redirectTo: null
    });
  });

  describe('getServerSideProps()', () => {
    test('finds the website by the host, with its pages at the root, and counts the view', async () => {
      const { result } = await visit('bakery.com', ['pricing']);
      expect(WebsiteService.lookupHost).toHaveBeenCalledWith('bakery.com');
      expect(result.props.website.basePath).toBe('');
      expect(WebsiteService.getPublicWebsite).toHaveBeenCalledWith(
        'bakery-abc123',
        undefined
      );
      expect(result.props.page.slug).toBe('pricing');
      expect(result.props.website.basePath).toBe('');
      expect(WebsiteService.countPageView).toHaveBeenCalledWith(
        'bakery-abc123',
        'pricing'
      );
    });

    test('an unknown host is not found, without asking for a website', async () => {
      vi.mocked(WebsiteService.lookupHost).mockResolvedValue(null);
      const { res, result } = await visit('nothing.com');
      expect(res.statusCode).toBe(404);
      expect(result.props).toStrictEqual({});
      expect(WebsiteService.getPublicWebsite).not.toHaveBeenCalled();
    });

    test('a lookup failure is not found too', async () => {
      vi.mocked(WebsiteService.lookupHost).mockRejectedValue(new Error('down'));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { res } = await visit('bakery.com');
      expect(res.statusCode).toBe(404);
    });

    test('the other name of a www./bare pair is sent to the preferred one, same page', async () => {
      vi.mocked(WebsiteService.lookupHost).mockResolvedValue({
        slug: 'bakery-abc123',
        redirectTo: 'https://bakery.com'
      });
      // Next's query holds the route's slug and page beside the visitor's own.
      const withQuery = await visit('www.bakery.com', ['pricing'], {
        slug: '_host',
        page: ['pricing'],
        utm: 'a b',
        tag: ['x', 'y']
      });
      expect(withQuery.result).toStrictEqual({
        redirect: {
          destination: 'https://bakery.com/pricing?utm=a+b&tag=x&tag=y',
          permanent: false
        }
      });
      expect((await visit('www.bakery.com')).result.redirect.destination).toBe(
        'https://bakery.com/'
      );
    });

    test('a preview token is ignored: drafts only at /s/', async () => {
      const { res } = await visit('bakery.com', undefined, { preview: 'tok' });
      expect(WebsiteService.getPublicWebsite).toHaveBeenCalledWith(
        'bakery-abc123',
        undefined
      );
      expect(res.setHeader).not.toHaveBeenCalled();
    });

    test('a /s/ address is unchanged: no lookup, its base path', async () => {
      const { result } = await visit('r.showmine66.com', undefined, {}, 'shop');
      expect(WebsiteService.lookupHost).not.toHaveBeenCalled();
      expect(WebsiteService.getPublicWebsite).toHaveBeenCalledWith(
        'shop',
        undefined
      );
      expect(result.props.website.basePath).toBeUndefined();
    });
  });

  describe('canonical address', () => {
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_READER_BASE_URL', 'https://r.showmine66.com');
    });
    afterEach(() => vi.unstubAllEnvs());

    const canonical = (extra: Partial<iWebsite>, index: number) => {
      const site = website(extra);
      const { container } = render(
        <WebsitePage website={site} page={site.pages[index]} />
      );
      return container.textContent;
    };

    test('is on the site address when there is one, the home page at its root', () => {
      expect(canonical({ siteUrl: 'https://bakery.com' }, 0)).toMatch(
        /canonical:https:\/\/bakery\.com(?!\/)/
      );
      expect(canonical({ siteUrl: 'https://bakery.com' }, 1)).toContain(
        'canonical:https://bakery.com/pricing'
      );
    });

    test("else on the Reader's /s/ address; none for a draft", () => {
      expect(canonical({ siteUrl: null }, 1)).toContain(
        'canonical:https://r.showmine66.com/s/bakery-abc123/pricing'
      );
      expect(canonical({ isPreview: true }, 1)).toContain('canonical:none');
    });
  });
});

describe('the rewrite for website hosts (next.config.js)', () => {
  const nextConfig = createRequire(import.meta.url)('../../../next.config.js');

  // Where a path goes when Caddy marks the request as a website host; null when it is not rewritten.
  const rewrite = async (path: string) => {
    const { beforeFiles } = await nextConfig.rewrites();
    for (const rule of beforeFiles) {
      expect(rule.has).toStrictEqual([
        { type: 'header', key: 'x-showmine-site', value: '1' }
      ]);
      const name = rule.source.match(/^\/:(\w+)\((.*)\)$/);
      if (rule.source === path) {
        return rule.destination;
      }
      const found = name && path.match(new RegExp(`^/(${name[2]})$`));
      if (found) {
        return rule.destination.replace(`:${name[1]}`, found[1]);
      }
    }
    return null;
  };

  test('sends the home page and each page to the website page, only with the header', async () => {
    expect(await rewrite('/')).toBe('/s/_host');
    expect(await rewrite('/pricing')).toBe('/s/_host/pricing');
    expect(await rewrite(`/${'a'.repeat(40)}`)).toBe(
      `/s/_host/${'a'.repeat(40)}`
    );
  });

  test('never the app files, API routes, articles or files', async () => {
    for (const path of [
      '/_next/static/a.js',
      '/api/health',
      '/item/123',
      '/website.css',
      '/fonts/a.woff2',
      '/favicon.ico',
      '/redirect',
      '/wechat-return',
      '/s/x',
      '/Pricing',
      `/${'a'.repeat(41)}`
    ]) {
      expect(await rewrite(path)).toBeNull();
    }
  });
});

describe('/api/tls-allowed', () => {
  const ask = async (
    domain: unknown,
    remoteAddress = '127.0.0.1',
    headers: Record<string, string> = {}
  ) => {
    const res = {
      statusCode: 0,
      setHeader: vi.fn(),
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      end: vi.fn()
    };
    await tlsAllowed(
      { query: { domain }, socket: { remoteAddress }, headers } as never,
      res as never
    );
    return res.statusCode;
  };

  beforeEach(() => {
    vi.mocked(WebsiteService.lookupHost).mockReset();
  });

  test('200 for a name that shows a website, 404 for any other', async () => {
    vi.mocked(WebsiteService.lookupHost).mockImplementation(async host =>
      host === 'bakery.com' ? { slug: 'b', redirectTo: null } : null
    );
    expect(await ask('bakery.com')).toBe(200);
    expect(WebsiteService.lookupHost).toHaveBeenCalledWith('bakery.com', {
      forCertificate: true
    });
    expect(await ask('bakery.com', '::1')).toBe(200);
    expect(await ask('made-up.com')).toBe(404);
  });

  test('404 when the API fails, so no certificate is asked for', async () => {
    vi.mocked(WebsiteService.lookupHost).mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await ask('bakery.com')).toBe(404);
  });

  test('only Caddy on the same server may ask', async () => {
    vi.mocked(WebsiteService.lookupHost).mockResolvedValue({
      slug: 'b',
      redirectTo: null
    });
    expect(await ask('bakery.com', '203.0.113.9')).toBe(404);
    expect(await ask(undefined)).toBe(404);
    expect(await ask(['a.com', 'b.com'])).toBe(404);
    expect(WebsiteService.lookupHost).not.toHaveBeenCalled();
  });
});
