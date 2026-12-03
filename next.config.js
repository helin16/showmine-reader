/** @type {import('next').NextConfig} */

const path = require('path');

// Articles hold images, video and frames from anywhere. The webpack build has no inline script, which Turbopack's would need.
// ponytail: the inline code Google Translate runs. If Google changes it, the language list goes empty, and the new hash
// is in the browser's console error. Pages without the translator are unaffected.
const GOOGLE_TRANSLATE_INLINE =
  "'sha256-R6kjt5FwTd5vAw94Q08NLDZsSaGTzg4NsdIfKtECSp0='";

const CONTENT_POLICY = [
  "default-src 'self'",
  `script-src 'self' ${GOOGLE_TRANSLATE_INLINE} https://res.wx.qq.com https://res2.wx.qq.com https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com https://www.gstatic.com`,
  "style-src 'self' 'unsafe-inline' https://translate.googleapis.com https://www.gstatic.com",
  'img-src * data: blob:',
  "font-src 'self' data:",
  'media-src * blob:',
  "connect-src 'self' https:",
  'frame-src https:',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'"
].join('; ');

const SITE_HOST = { type: 'header', key: 'x-showmine-site', value: '1' };

const nextConfig = {
  reactStrictMode: true,
  sassOptions: {
    includePaths: [path.join(__dirname, 'styles')]
  },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Content-Security-Policy', value: CONTENT_POLICY }
      ]
    },
    // The admin page editor reads this file for its canvas: any site may read it, and a style change shows there
    // within minutes.
    {
      source: '/website.css',
      headers: [
        { key: 'Cache-Control', value: 'public, max-age=300' },
        { key: 'Access-Control-Allow-Origin', value: '*' }
      ]
    },
    // The airy style's font (SMN-93): the admin canvas loads it from here too, and browsers ask fonts for CORS.
    {
      source: '/fonts/:path*',
      headers: [
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        { key: 'Access-Control-Allow-Origin', value: '*' }
      ]
    }
  ],
  // SMN-79 (showmine-admin specs/018-website-domains): a website on its subdomain or own domain. Caddy's catch-all site
  // sets X-ShowMine-Site: 1 on those requests and its named sites (r.showmine66.com, ...) remove it, so only Caddy
  // decides. Its pages go to the website page, which finds the website by the host (`_host`: addresses have no
  // underscore). Page addresses are one part of a-z, 0-9 and hyphens, so the app's files, its API routes, articles
  // (/item/<id>) and files such as /website.css are never rewritten. /redirect and /wechat-return stay the Reader's:
  // the WeChat sign-in for comments comes back to them on the same host.
  rewrites: async () => ({
    beforeFiles: [
      { source: '/', has: [SITE_HOST], destination: '/s/_host' },
      {
        source: '/:page((?!redirect$|wechat-return$)[a-z0-9-]{1,40})',
        has: [SITE_HOST],
        destination: '/s/_host/:page'
      },
      // SMN-111 (specs/019-website-sitemap): the website's sitemap and robots.txt.
      {
        source: '/sitemap.xml',
        has: [SITE_HOST],
        destination: '/api/website-file?file=sitemap'
      },
      {
        source: '/robots.txt',
        has: [SITE_HOST],
        destination: '/api/website-file?file=robots'
      }
    ]
  })
};

module.exports = nextConfig;
