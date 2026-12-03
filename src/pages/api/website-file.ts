import type { NextApiRequest, NextApiResponse } from 'next';
import WebsiteService from '@/serivices/WebsiteService';

// SMN-111 (showmine-admin specs/019-website-sitemap): a website's /sitemap.xml and /robots.txt on its own host. The
// rewrites in next.config.js send them here only when Caddy marks the request as a website host. Any failure is a 404:
// a 5xx on robots.txt makes search engines stop crawling the whole site for a while, a 404 reads as "allow all".
const FILES = new Map([
  ['sitemap', '/sitemap.xml'],
  ['robots', '/robots.txt']
]);

const escapeXml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    c =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;'
      })[c] as string
  );

const websiteFile = async (req: NextApiRequest, res: NextApiResponse) => {
  const file = FILES.get(`${req.query.file}`);
  if (!file || req.headers['x-showmine-site'] !== '1') {
    res.status(404).end();
    return;
  }
  try {
    const host = `${req.headers.host || ''}`;
    const found = await WebsiteService.lookupHost(host);
    if (!found) {
      res.status(404).end();
      return;
    }
    if (found.redirectTo) {
      res.redirect(307, `${found.redirectTo}${file}`);
      return;
    }
    const website = await WebsiteService.getPublicWebsite(found.slug);
    const site = (
      website.siteUrl ||
      `https://${host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')}`
    ).replace(/\/$/, '');
    // No pages: an empty sitemap is invalid, so it is not found, as the website's pages are.
    if (website.pages.length === 0) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (file === '/robots.txt') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res
        .status(200)
        .send(`User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
      return;
    }
    const urls = website.pages.map(
      (page, i) =>
        `  <url><loc>${escapeXml(i === 0 ? `${site}/` : `${site}/${page.slug}`)}</loc></url>`
    );
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res
      .status(200)
      .send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
      );
  } catch (err) {
    console.error((err as Error)?.message);
    res.status(404).end();
  }
};

export default websiteFile;
