import type { NextApiRequest, NextApiResponse } from 'next';

// SMN-107: the server's health check. `/api/health` answers 200 while the app runs (the deploy script waits for it);
// `/api/health?api=1` also asks the API's /ping and answers 503 when the API does not answer within 3 seconds
// (for uptime monitoring). Says nothing else, so it is safe to leave public.
const API_TIMEOUT_MS = 3000;

const apiAnswers = async () => {
  try {
    const resp = await fetch(`${process.env.NEXT_PUBLIC_API_END_POINT}/ping`, {
      signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
    return resp.ok;
  } catch {
    return false;
  }
};

const health = async (req: NextApiRequest, res: NextApiResponse) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.api === undefined) {
    res.status(200).json({ ok: true });
    return;
  }
  const api = await apiAnswers();
  res.status(api ? 200 : 503).json({ ok: api, api });
};

export default health;
