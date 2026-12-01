import { afterEach, describe, expect, test, vi } from 'vitest';
import AppService from '@/serivices/AppService';
import WebsiteService, { forgetHosts } from '@/serivices/WebsiteService';

describe('WebsiteService.getPublicWebsite()', () => {
  afterEach(() => vi.restoreAllMocks());

  test('asks for the published copy, with the preview token when there is one', async () => {
    const get = vi
      .spyOn(AppService, 'get')
      .mockResolvedValue({ data: { slug: 'a b' } } as any);
    await expect(WebsiteService.getPublicWebsite('a b')).resolves.toStrictEqual(
      { slug: 'a b' }
    );
    expect(get).toHaveBeenLastCalledWith('/publicWebsite/a%20b', undefined);
    await WebsiteService.getPublicWebsite('shop', 'tok');
    expect(get).toHaveBeenLastCalledWith('/publicWebsite/shop', {
      preview: 'tok'
    });
  });
});

describe('WebsiteService.getPublicTemplate()', () => {
  afterEach(() => vi.restoreAllMocks());

  test('asks for the template by its id', async () => {
    const get = vi
      .spyOn(AppService, 'get')
      .mockResolvedValue({ data: { pages: [] } } as any);
    await expect(
      WebsiteService.getPublicTemplate('a/b')
    ).resolves.toStrictEqual({ pages: [] });
    expect(get).toHaveBeenLastCalledWith('/publicTemplate/a%2Fb');
  });
});

describe('WebsiteService.countPageView()', () => {
  afterEach(() => vi.restoreAllMocks());

  test('posts the page name, waiting 1 second at most', async () => {
    const post = vi.spyOn(AppService, 'post').mockResolvedValue({} as any);
    await WebsiteService.countPageView('a b', 'news');
    expect(post).toHaveBeenLastCalledWith(
      '/publicWebsite/a%20b/pageView',
      { pageSlug: 'news' },
      { timeout: 1000 }
    );
  });
});

describe('WebsiteService.lookupHost() (SMN-79)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    forgetHosts();
  });
  const at = (now: number) => ({ now });

  test('asks once a minute per host, without port or case, found or not', async () => {
    const get = vi
      .spyOn(AppService, 'get')
      .mockResolvedValueOnce({ data: { slug: 's', redirectTo: null } } as any)
      .mockRejectedValueOnce({ response: { status: 404 } });
    await expect(
      WebsiteService.lookupHost('Bakery.com:443', at(1000))
    ).resolves.toStrictEqual({ slug: 's', redirectTo: null });
    expect(get).toHaveBeenLastCalledWith('/publicWebsite/host/bakery.com', {});
    await WebsiteService.lookupHost('bakery.com.', at(60999));
    expect(get).toHaveBeenCalledTimes(1);
    await expect(
      WebsiteService.lookupHost('bakery.com', at(61000))
    ).resolves.toBeNull();
    await expect(
      WebsiteService.lookupHost('bakery.com', at(61001))
    ).resolves.toBeNull();
    expect(get).toHaveBeenCalledTimes(2);
  });

  test("Caddy's certificate question is asked and kept apart", async () => {
    const get = vi
      .spyOn(AppService, 'get')
      .mockResolvedValue({ data: { slug: 's', redirectTo: null } } as any);
    await WebsiteService.lookupHost('bakery.com', at(0));
    await WebsiteService.lookupHost('bakery.com', {
      forCertificate: true,
      now: 1
    });
    expect(get).toHaveBeenLastCalledWith('/publicWebsite/host/bakery.com', {
      tls: '1'
    });
    expect(get).toHaveBeenCalledTimes(2);
  });

  test('IP addresses and junk never reach the API', async () => {
    const get = vi.spyOn(AppService, 'get');
    for (const host of [
      '1.2.3.4',
      '[::1]:443',
      'abc',
      'a..com',
      '-a.com',
      '',
      `${'a'.repeat(64)}.com`
    ]) {
      await expect(WebsiteService.lookupHost(host, at(0))).resolves.toBeNull();
    }
    expect(get).not.toHaveBeenCalled();
  });

  test('an API failure is passed on and not kept', async () => {
    const get = vi
      .spyOn(AppService, 'get')
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ data: { slug: 's', redirectTo: null } } as any);
    await expect(WebsiteService.lookupHost('a.com', at(0))).rejects.toThrow(
      'down'
    );
    await expect(
      WebsiteService.lookupHost('a.com', at(1))
    ).resolves.toBeTruthy();
    expect(get).toHaveBeenCalledTimes(2);
  });

  test('past 10,000 hosts the oldest goes; the others are kept', async () => {
    const get = vi
      .spyOn(AppService, 'get')
      .mockRejectedValue({ response: { status: 404 } });
    for (let i = 0; i <= 10000; i += 1) {
      await WebsiteService.lookupHost(`h${i}.com`, at(0));
    }
    expect(get).toHaveBeenCalledTimes(10001);
    await WebsiteService.lookupHost('h5.com', at(0));
    expect(get).toHaveBeenCalledTimes(10001);
    await WebsiteService.lookupHost('h0.com', at(0));
    expect(get).toHaveBeenCalledTimes(10002);
  });
});

describe('links on a website shown on its own host (SMN-79)', () => {
  const site = {
    slug: 'shop',
    basePath: '',
    pages: [{ slug: 'home' }, { slug: 'pricing' }]
  } as any;

  test('pages are at the root, the home page at /', () => {
    expect(WebsiteService.getHref(site, '/pricing')).toBe('/pricing');
    expect(WebsiteService.getPageHref(site, 0)).toBe('/');
    expect(WebsiteService.getPageHref(site, 1)).toBe('/pricing');
    expect(
      WebsiteService.getPageHref({ ...site, basePath: undefined }, 0)
    ).toBe('/s/shop');
  });
});
