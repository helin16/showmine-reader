import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Site from '@/components/Website/Site';
import WebsiteService from '@/serivices/WebsiteService';
import { MIN_WAIT_MS, solve, timing } from '@/serivices/formCheck';
import { iWebsite, iWebsiteSection } from '@/types/iWebsite';

// The message form block (showmine-admin specs/006-website-message-form).
const form = (extra = {}): iWebsiteSection => ({
  id: 'f',
  type: 'form',
  heading: 'Drop us a note',
  intro: 'Any time',
  ...extra
});
const site = (
  sections: iWebsiteSection[],
  extra: Partial<iWebsite> = {}
): iWebsite => ({
  version: 1,
  slug: 'shop',
  companyId: 'c',
  company: { name: 'Shop' },
  pages: [{ slug: 'contact-us', title: 'Contact', sections }],
  ...extra
});
const show = (
  sections = [form()],
  extra: Partial<iWebsite> = {},
  preview?: string
) => {
  const website = site(sections, extra);
  return render(
    <Site
      website={website}
      page={website.pages[0]}
      articles={{}}
      preview={preview}
    />
  );
};
const fill = (values: { [label: string]: string } = {}) => {
  const all = {
    'First name 名': 'Ann',
    'Last name 姓': 'Lee',
    'Email 邮箱': 'ann@example.com',
    'Message 留言': 'Hello',
    ...values
  };
  Object.entries(all).forEach(([label, value]) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  );
};
const send = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
const failWith = (status: number, data: object = {}) =>
  vi
    .spyOn(WebsiteService, 'sendMessage')
    .mockRejectedValue({ response: { status, data } });

// An API from before SMN-114 has no challenge: the form sends as before. Tests of the check set their own.
const noChallenge = () =>
  vi
    .spyOn(WebsiteService, 'getChallenge')
    .mockRejectedValue({ response: { status: 404 } });
// The wait before sending a proof (3.2 s) is recorded, not slept.
let sleep: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  noChallenge();
  sleep = vi.spyOn(timing, 'sleep').mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

// A challenge as the API makes it, with a known number.
const SALT = 'ab'.repeat(12);
const challengeFor = (number: number, maxNumber = 2500) => ({
  salt: SALT,
  issuedAt: 1700000000000,
  challenge: createHash('sha256').update(`${SALT}${number}`).digest('hex'),
  maxNumber,
  signature: 'c'.repeat(64)
});

describe('message form', () => {
  test('shows the heading, intro and four required fields with their limits', () => {
    const { container } = show();
    expect(
      screen.getByRole('heading', { name: 'Drop us a note' })
    ).toBeInTheDocument();
    expect(screen.getByText('Any time')).toHaveClass('site-cards-intro');
    const limits = [
      ['First name 名', '80', 'INPUT'],
      ['Last name 姓', '80', 'INPUT'],
      ['Email 邮箱', '254', 'INPUT'],
      ['Message 留言', '5000', 'TEXTAREA']
    ];
    limits.forEach(([label, max, tag]) => {
      const field = screen.getByLabelText(label);
      expect(field.tagName).toBe(tag);
      expect(field).toHaveAttribute('maxlength', max);
      expect(field).toBeRequired();
    });
    expect(screen.getByLabelText('Email 邮箱')).toHaveAttribute(
      'type',
      'email'
    );
    expect(container.querySelector('section')).toHaveClass('site-form');
  });

  test('sends the fields with the page, and shows the thank-you note', async () => {
    const sendMessage = vi
      .spyOn(WebsiteService, 'sendMessage')
      .mockResolvedValue({} as never);
    show([form({ thanks: 'Thanks, Ann!' })]);
    fill();
    send();

    expect(await screen.findByRole('status')).toHaveTextContent('Thanks, Ann!');
    expect(sendMessage).toHaveBeenCalledWith('shop', {
      firstName: 'Ann',
      lastName: 'Lee',
      email: 'ann@example.com',
      message: 'Hello',
      pageSlug: 'contact-us',
      hpNote: ''
    });
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });

  test('the default button and thank-you note', async () => {
    vi.spyOn(WebsiteService, 'sendMessage').mockResolvedValue({} as never);
    show([form({ buttonText: undefined })]);
    fill();
    send();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Thank you, we will get back to you soon.'
    );
  });

  test('the button text of the block, disabled while sending', async () => {
    let finish: (value: unknown) => void = () => {};
    vi.spyOn(WebsiteService, 'sendMessage').mockReturnValue(
      new Promise(resolve => {
        finish = resolve;
      }) as never
    );
    show([form({ buttonText: 'Post it' })]);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Post it' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Post it' })).toBeDisabled()
    );
    await act(async () => finish({}));
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  test('shows the problems the API names at their fields, and keeps what was typed', async () => {
    failWith(400, {
      errors: [
        { path: 'email', message: 'An email address.' },
        { path: 'message', message: 'Required.' }
      ]
    });
    show();
    // The browser takes ann@home; the API wants a dot in the domain.
    fill({ 'Email 邮箱': 'ann@home' });
    send();

    expect(await screen.findByText('An email address.')).toHaveAttribute(
      'role',
      'alert'
    );
    expect(screen.getByLabelText('Email 邮箱')).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    expect(screen.getByLabelText('Message 留言')).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    expect(screen.getByLabelText('First name 名')).not.toHaveAttribute(
      'aria-invalid'
    );
    expect(screen.getByLabelText('Email 邮箱')).toHaveValue('ann@home');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  test.each([
    [
      429,
      'Too many messages. Please try again later. 留言太频繁，请稍后再试。'
    ],
    [
      500,
      'Your message could not be sent. Please try again. 发送失败，请重试。'
    ],
    [
      400,
      'Your message could not be sent. Please try again. 发送失败，请重试。'
    ]
  ])('says what went wrong on a %s', async (status, notice) => {
    failWith(status);
    show();
    fill();
    send();
    expect(await screen.findByText(notice)).toHaveAttribute('role', 'alert');
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('a problem from an earlier try is cleared by the next one', async () => {
    failWith(429);
    show();
    fill();
    send();
    await screen.findByText(/Too many messages/);
    failWith(400, {
      errors: [{ path: 'email', message: 'An email address.' }]
    });
    send();
    await screen.findByText('An email address.');
    expect(screen.queryByText(/Too many messages/)).toBeNull();
  });

  test.each([
    ['a preview', {}, 'token'],
    ['a template', { isPreview: true }, undefined]
  ])(
    'in %s, says it sends once published, and sends nothing',
    async (_name, extra, preview) => {
      const sendMessage = vi.spyOn(WebsiteService, 'sendMessage');
      show([form()], extra, preview);
      fill();
      send();
      expect(
        await screen.findByText(
          'Messages can be sent once the website is published. 网站发布后才能发送留言。'
        )
      ).toBeInTheDocument();
      expect(sendMessage).not.toHaveBeenCalled();
    }
  );

  test("the browser's own checks stop an empty or malformed form before it is sent", async () => {
    const sendMessage = vi.spyOn(WebsiteService, 'sendMessage');
    show();
    fill({ 'Email 邮箱': 'ann at home' });
    send();
    fill({ 'Email 邮箱': 'ann@example.com', 'Message 留言': '' });
    send();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(sendMessage).not.toHaveBeenCalled();
  });

  test('has a hidden field for bots, out of sight and out of the tab order, and sends what a bot puts there', async () => {
    const sendMessage = vi
      .spyOn(WebsiteService, 'sendMessage')
      .mockResolvedValue({} as never);
    const { container } = show();
    const trap = container.querySelector(
      'input[name="hpNote"]'
    ) as HTMLInputElement;
    expect(trap).toHaveAttribute('tabindex', '-1');
    expect(trap.closest('.site-form-trap')).toHaveAttribute(
      'aria-hidden',
      'true'
    );
    fireEvent.change(trap, { target: { value: 'https://spam.example' } });
    fill();
    send();
    await screen.findByRole('status');
    expect(sendMessage.mock.calls[0][1]).toMatchObject({
      hpNote: 'https://spam.example'
    });
  });
});

// SMN-114 (showmine-admin specs/022-website-form-check): the invisible check.
describe('form check', () => {
  test('solve finds the number, in the first batch, across batches, and at the last number', async () => {
    for (const number of [0, 999, 1000, 2500]) {
      expect(await solve(challengeFor(number))).toStrictEqual({
        salt: SALT,
        issuedAt: 1700000000000,
        number,
        signature: 'c'.repeat(64)
      });
    }
  });

  test('solve gives nothing for a number past the range, or a range too large', async () => {
    expect(await solve(challengeFor(2501))).toBeUndefined();
    expect(await solve(challengeFor(5, 1000001))).toBeUndefined();
    expect(await solve(challengeFor(5, -1))).toBeUndefined();
  });

  test('starts on the first typing, once, and sends the solved proof', async () => {
    const getChallenge = vi
      .spyOn(WebsiteService, 'getChallenge')
      .mockResolvedValue(challengeFor(42));
    const sendMessage = vi
      .spyOn(WebsiteService, 'sendMessage')
      .mockResolvedValue({} as never);
    show();
    fireEvent.input(screen.getByLabelText('First name 名'));
    fireEvent.input(screen.getByLabelText('Last name 姓'));
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect(getChallenge).toHaveBeenCalledWith('shop');
    fill();
    send();

    await screen.findByRole('status');
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][1]).toMatchObject({
      proof: {
        salt: SALT,
        issuedAt: 1700000000000,
        number: 42,
        signature: 'c'.repeat(64)
      }
    });
  });

  test('waits until 3.2 seconds after the challenge arrived before sending it', async () => {
    vi.spyOn(WebsiteService, 'getChallenge').mockResolvedValue(challengeFor(7));
    const sendMessage = vi
      .spyOn(WebsiteService, 'sendMessage')
      .mockResolvedValue({} as never);
    show();
    fill();
    send();
    await screen.findByRole('status');
    expect(sleep).toHaveBeenCalledTimes(1);
    const waited = sleep.mock.calls[0][0] as number;
    expect(waited).toBeGreaterThan(MIN_WAIT_MS - 1000);
    expect(waited).toBeLessThanOrEqual(MIN_WAIT_MS);
    expect(sleep.mock.invocationCallOrder[0]).toBeLessThan(
      sendMessage.mock.invocationCallOrder[0]
    );
  });

  test('no wait when there is no challenge', async () => {
    vi.spyOn(WebsiteService, 'sendMessage').mockResolvedValue({} as never);
    show();
    fill();
    send();
    await screen.findByRole('status');
    expect(sleep).not.toHaveBeenCalled();
  });

  test('a challenge that failed while typing is tried again on sending', async () => {
    const getChallenge = vi
      .spyOn(WebsiteService, 'getChallenge')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(challengeFor(9));
    const sendMessage = vi
      .spyOn(WebsiteService, 'sendMessage')
      .mockResolvedValue({} as never);
    show();
    fireEvent.input(screen.getByLabelText('First name 名'));
    fill();
    send();
    await screen.findByRole('status');
    expect(getChallenge).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[0][1]).toMatchObject({
      proof: { number: 9 }
    });
  });

  test('with no challenge to be had, sends without a proof', async () => {
    const sendMessage = vi
      .spyOn(WebsiteService, 'sendMessage')
      .mockResolvedValue({} as never);
    show();
    fill();
    send();
    await screen.findByRole('status');
    expect(sendMessage.mock.calls[0][1]).not.toHaveProperty('proof');
  });

  test('a refused proof shows the failure, and the next try gets a new challenge', async () => {
    const getChallenge = vi
      .spyOn(WebsiteService, 'getChallenge')
      .mockResolvedValue(challengeFor(3));
    const sendMessage = failWith(400, { message: 'Please try again.' });
    show();
    fill();
    send();
    expect(await screen.findByText(/could not be sent/)).toBeInTheDocument();
    // The next challenge starts at once after the failure, not when sending again.
    await waitFor(() => expect(getChallenge).toHaveBeenCalledTimes(2));
    sendMessage.mockResolvedValue({} as never);
    send();
    await screen.findByRole('status');
    expect(getChallenge).toHaveBeenCalledTimes(2);
    // Each send waited before posting its proof.
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  test('a preview never asks for a challenge', async () => {
    const getChallenge = vi.spyOn(WebsiteService, 'getChallenge');
    show([form()], {}, 'token');
    fireEvent.input(screen.getByLabelText('First name 名'));
    fill();
    send();
    expect(
      await screen.findByText(/once the website is published/)
    ).toBeInTheDocument();
    expect(getChallenge).not.toHaveBeenCalled();
  });
});
