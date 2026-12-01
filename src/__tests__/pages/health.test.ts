import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import health, { forgetApiCheck } from '@/pages/api/health';

const call = async (query: Record<string, string> = {}) => {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
    }
  };
  await health({ query } as never, res as never);
  return res;
};

describe('/api/health (SMN-107)', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_END_POINT', 'https://api.example.test');
    vi.stubEnv('NEXT_PUBLIC_APP_TOKEN', 'app-token');
    vi.stubEnv('NEXT_PUBLIC_HEADER_NAME_APP_TOKEN', '');
    forgetApiCheck();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('answers 200 with the build id without asking the API, never cached', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await call();
    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual({ ok: true, build: expect.any(String) });
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('with api=1, 200 when the API pings back', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const res = await call({ api: '1' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/ping',
      expect.objectContaining({
        headers: { 'X-SHM-TOKEN': 'app-token' },
        signal: expect.anything()
      })
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual({
      ok: true,
      api: true,
      build: expect.any(String)
    });
  });

  test.each([
    ['answers an error', () => Promise.resolve({ ok: false })],
    ['does not answer', () => Promise.reject(new Error('timeout'))]
  ])('with api=1, 503 when the API %s', async (_name, answer) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(answer));
    const res = await call({ api: '1' });
    expect(res.statusCode).toBe(503);
    expect(res.body).toStrictEqual({
      ok: false,
      api: false,
      build: expect.any(String)
    });
  });

  test('with api=1, the API is asked at most once in 10 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await call({ api: '1' });
    vi.setSystemTime(new Date('2026-12-01T00:00:09.999Z'));
    await call({ api: '1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-01T00:00:10Z'));
    await call({ api: '1' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
