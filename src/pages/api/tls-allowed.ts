import type { NextApiRequest, NextApiResponse } from 'next';
import WebsiteService from '@/serivices/WebsiteService';

// SMN-79: Caddy asks here before it gets a certificate for a name it has none for (on-demand TLS, `ask`). 200 only for
// a name that shows a website; anything else, or an API failure, is 404, so no certificate is requested.
// Caddy asks from the same server, directly; its sites answer 404 for this path, so visitors never reach it.
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

const tlsAllowed = async (req: NextApiRequest, res: NextApiResponse) => {
  res.setHeader('Cache-Control', 'no-store');
  const domain = typeof req.query.domain === 'string' ? req.query.domain : '';
  if (!LOOPBACK.includes(`${req.socket?.remoteAddress}`) || domain === '') {
    res.status(404).end();
    return;
  }
  const found = await WebsiteService.lookupHost(domain, {
    forCertificate: true
  }).catch((err: Error) => {
    console.error(err?.message);
    return null;
  });
  res.status(found ? 200 : 404).end();
};

export default tlsAllowed;
