import { readFileSync } from 'fs';
import { join } from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';

// SMN-107: the server's health check.
// `/api/health` answers 200 with the running build's id while the app runs; the deploy script waits until it sees the
// new release's id, so old code still answering never passes for a successful deploy.
// `/api/health?api=1` also asks the API's /ping and answers 503 when it does not answer within 3 seconds (for uptime
// monitoring). Its answer is kept 10 seconds, so calling it often never multiplies the calls to the API.
// The build id is public anyway (it is in every page's script addresses), so this is safe to leave public.
const API_TIMEOUT_MS = 3000;
const API_CHECK_KEEP_MS = 10000;

const readBuildId = () => {
  try {
    return readFileSync(
      join(process.cwd(), '.next', 'BUILD_ID'),
      'utf8'
    ).trim();
  } catch {
    return '';
  }
};
const BUILD_ID = readBuildId();

let lastApiCheck: { at: number; answer: Promise<boolean> } | null = null;

const askApi = async () => {
  try {
    // /ping wants the app token, as every Reader call to the API (AppService)
    const resp = await fetch(`${process.env.NEXT_PUBLIC_API_END_POINT}/ping`, {
      headers: {
        [`${process.env.NEXT_PUBLIC_HEADER_NAME_APP_TOKEN || 'X-SHM-TOKEN'}`]: `${
          process.env.NEXT_PUBLIC_APP_TOKEN || ''
        }`
      },
      signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
    return resp.ok;
  } catch {
    return false;
  }
};

const apiAnswers = (now = Date.now()) => {
  if (!lastApiCheck || now - lastApiCheck.at >= API_CHECK_KEEP_MS) {
    lastApiCheck = { at: now, answer: askApi() };
  }
  return lastApiCheck.answer;
};

export const forgetApiCheck = () => {
  lastApiCheck = null;
};

const health = async (req: NextApiRequest, res: NextApiResponse) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.api === undefined) {
    res.status(200).json({ ok: true, build: BUILD_ID });
    return;
  }
  const api = await apiAnswers();
  res.status(api ? 200 : 503).json({ ok: api, api, build: BUILD_ID });
};

export default health;
