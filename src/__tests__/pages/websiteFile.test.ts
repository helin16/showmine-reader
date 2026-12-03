import { createRequire } from 'node:module';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import websiteFile from '@/pages/api/website-file';
import WebsiteService from '@/serivices/WebsiteService';

// SMN-111 (showmine-admin specs/019-website-sitemap): a website's sitemap.xml and robots.txt.
vi.mock('@/serivices/WebsiteService', () => ({
  default: { lookupHost: vi.fn(), getPublicWebsite: vi.fn() }
}));

const ask = async (
  file: unknown,
  host = 'bakery.com',
  headers: Record<string, string> = { 'x-showmine-site': '1' }
) => {
  const res: any = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: undefined as string | undefined,
    location: undefined as string | undefined,
    setHeader(key: string, value: string) {
      this.headers[key] = value;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(body: string) {
      this.body = body;
    },
    redirect(code: number, url: string) {
      this.statusCode = code;
      this.location = url;
    },
    end: vi.fn()
  };
  await websiteFile(
    { query: { file }, headers: { host, ...headers } } as never,
    res
  );
  return res;
};

const pages = [
  { slug: 'home', title: 'Home', sections: [] },
  { slug: 'pricing', title: 'Pricing', sections: [] }
];

beforeEach(() => {
  vi.mocked(WebsiteService.lookupHost).mockReset();
  vi.mocked(WebsiteService.getPublicWebsite).mockReset();
  vi.mocked(WebsiteService.lookupHost).mockResolvedValue({
    slug: 'bakery-abc',
    redirectTo: null
  });
  vi.mocked(WebsiteService.getPublicWebsite).mockResolvedValue({
    pages,
    siteUrl: 'https://bakery.com'
  } as never);
});

describe('/api/website-file', () => {
  test('sitemap: every page once, the home page at the site address', async () => {
    const res = await ask('sitemap');
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Type']).toBe('application/xml; charset=utf-8');
    expect(res.headers['Cache-Control']).toBe('public, max-age=3600');
    expect(res.body).toContain(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    );
    expect(res.body.match(/<loc>[^<]*<\/loc>/g)).toStrictEqual([
      '<loc>https://bakery.com/</loc>',
      '<loc>https://bakery.com/pricing</loc>'
    ]);
    expect(WebsiteService.getPublicWebsite).toHaveBeenCalledWith('bakery-abc');
  });

  test('the own domain, also when asked on the subdomain; else the host', async () => {
    let res = await ask('sitemap', 'bakery-abc.showmine66.com');
    expect(res.body).toContain('<loc>https://bakery.com/pricing</loc>');
    vi.mocked(WebsiteService.getPublicWebsite).mockResolvedValue({
      pages,
      siteUrl: null
    } as never);
    res = await ask('sitemap', 'Bakery-ABC.showmine66.com.:443');
    expect(res.body).toContain('<loc>https://bakery-abc.showmine66.com/</loc>');
  });

  test('XML characters are escaped', async () => {
    vi.mocked(WebsiteService.getPublicWebsite).mockResolvedValue({
      pages,
      siteUrl: 'https://a.com/?x=1&y=<2>'
    } as never);
    const res = await ask('sitemap');
    expect(res.body).toContain(
      '<loc>https://a.com/?x=1&amp;y=&lt;2&gt;/</loc>'
    );
  });

  test('a site address ending in / gives no double slash', async () => {
    vi.mocked(WebsiteService.getPublicWebsite).mockResolvedValue({
      pages,
      siteUrl: 'https://bakery.com/'
    } as never);
    const res = await ask('sitemap');
    expect(res.body).toContain('<loc>https://bakery.com/</loc>');
    expect(res.body).toContain('<loc>https://bakery.com/pricing</loc>');
  });

  test('a website with no pages: 404', async () => {
    vi.mocked(WebsiteService.getPublicWebsite).mockResolvedValue({
      pages: [],
      siteUrl: 'https://bakery.com'
    } as never);
    expect((await ask('sitemap')).statusCode).toBe(404);
  });

  test('robots: allow all and name the sitemap', async () => {
    const res = await ask('robots');
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Type']).toBe('text/plain; charset=utf-8');
    expect(res.headers['Cache-Control']).toBe('public, max-age=3600');
    expect(res.body).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://bakery.com/sitemap.xml\n'
    );
  });

  test('the other name of a pair goes to the same file on the preferred name', async () => {
    vi.mocked(WebsiteService.lookupHost).mockResolvedValue({
      slug: 'bakery-abc',
      redirectTo: 'https://bakery.com'
    });
    expect((await ask('sitemap', 'www.bakery.com')).location).toBe(
      'https://bakery.com/sitemap.xml'
    );
    const res = await ask('robots', 'www.bakery.com');
    expect(res.statusCode).toBe(307);
    expect(res.location).toBe('https://bakery.com/robots.txt');
    expect(WebsiteService.getPublicWebsite).not.toHaveBeenCalled();
  });

  test('404 for an unknown host or an API failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(WebsiteService.lookupHost).mockResolvedValue(null);
    expect((await ask('sitemap')).statusCode).toBe(404);
    expect((await ask('robots')).statusCode).toBe(404);
    // Not found is an answer, not a failure: nothing logged, the website never asked for.
    expect(console.error).not.toHaveBeenCalled();
    expect(WebsiteService.getPublicWebsite).not.toHaveBeenCalled();
    vi.mocked(WebsiteService.lookupHost).mockRejectedValue(new Error('down'));
    expect((await ask('robots')).statusCode).toBe(404);
    vi.mocked(WebsiteService.lookupHost).mockResolvedValue({
      slug: 'b',
      redirectTo: null
    });
    vi.mocked(WebsiteService.getPublicWebsite).mockRejectedValue(
      new Error('429')
    );
    expect((await ask('sitemap')).statusCode).toBe(404);
    expect(console.error).toHaveBeenCalledWith('429');
  });

  test('nothing without the website-host header or for another file', async () => {
    expect((await ask('sitemap', 'bakery.com', {})).statusCode).toBe(404);
    expect(
      (await ask('robots', 'bakery.com', { 'x-showmine-site': '0' })).statusCode
    ).toBe(404);
    expect((await ask('other')).statusCode).toBe(404);
    expect((await ask('toString')).statusCode).toBe(404);
    expect((await ask(['sitemap', 'robots'])).statusCode).toBe(404);
    expect(WebsiteService.lookupHost).not.toHaveBeenCalled();
  });
});

test('next.config.js rewrites both files only on a website host', async () => {
  const nextConfig = createRequire(import.meta.url)('../../../next.config.js');
  const { beforeFiles } = await nextConfig.rewrites();
  const rule = (source: string) =>
    beforeFiles.find((r: any) => r.source === source);
  expect(rule('/sitemap.xml')).toStrictEqual({
    source: '/sitemap.xml',
    has: [{ type: 'header', key: 'x-showmine-site', value: '1' }],
    destination: '/api/website-file?file=sitemap'
  });
  expect(rule('/robots.txt')).toStrictEqual({
    source: '/robots.txt',
    has: [{ type: 'header', key: 'x-showmine-site', value: '1' }],
    destination: '/api/website-file?file=robots'
  });
});
