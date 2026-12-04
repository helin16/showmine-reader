import WebsiteService from '@/serivices/WebsiteService';

// The message form's invisible check (SMN-114, showmine-admin specs/022-website-form-check), ALTCHA's scheme: find the
// number whose SHA-256 with the salt is the challenge the API signed.
export type iChallenge = {
  salt: string;
  issuedAt: number;
  challenge: string;
  maxNumber: number;
  signature: string;
};
export type iProof = {
  salt: string;
  issuedAt: number;
  number: number;
  signature: string;
};

// The API's numbers go up to 100,000; anything far past that is not a challenge to spend a phone's battery on.
const MAX_NUMBER = 1000000;

const toHex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');

// In batches, giving the page a turn between them, so typing stays smooth while it runs.
export const solve = async (
  { salt, issuedAt, challenge, maxNumber, signature }: iChallenge,
  batch = 1000
): Promise<iProof | undefined> => {
  if (!Number.isInteger(maxNumber) || maxNumber < 0 || maxNumber > MAX_NUMBER)
    return undefined;
  const encoder = new TextEncoder();
  for (let start = 0; start <= maxNumber; start += batch) {
    const numbers = Array.from(
      { length: Math.min(batch, maxNumber - start + 1) },
      (_, index) => start + index
    );
    const hashes = await Promise.all(
      numbers.map(number =>
        crypto.subtle.digest('SHA-256', encoder.encode(`${salt}${number}`))
      )
    );
    const found = hashes.findIndex(hash => toHex(hash) === challenge);
    if (found >= 0)
      return { salt, issuedAt, number: numbers[found], signature };
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  return undefined;
};

// A proof for the website's form, or undefined: the message then goes without one, and the API decides. An API from
// before SMN-114 has no challenge (404) and takes messages as before.
export const getProof = (slug: string): Promise<iProof | undefined> =>
  WebsiteService.getChallenge(slug)
    .then(solve)
    .catch(() => undefined);
