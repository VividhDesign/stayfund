// Checks a pledge before it reaches the ledger. In this demo they run in the
// browser; in production the same checks run again in a serverless function,
// because anything in the browser can be bypassed by a determined attacker.

export const LIMITS = { minAmount: 5, maxAmount: 1000, perHour: 5, minFormSeconds: 3, dupWindowSeconds: 60, powBits: 14 };

const enc = new TextEncoder();

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function leadingZeroBits(hex) {
  let bits = 0;
  for (const ch of hex) {
    const v = parseInt(ch, 16);
    if (v === 0) { bits += 4; continue; }
    return bits + Math.clz32(v) - 28;
  }
  return bits;
}

// Proof of work: the browser must find a nonce whose hash starts with `bits`
// zero bits. About 16k hashes at 14 bits: under a second for one person,
// expensive for a bot sending thousands of pledges.
export async function solvePow(challenge, bits = LIMITS.powBits) {
  for (let nonce = 0; ; nonce++) {
    if (leadingZeroBits(await sha256Hex(`${challenge}:${nonce}`)) >= bits) return nonce;
  }
}

export async function verifyPow(challenge, nonce, bits = LIMITS.powBits) {
  return Number.isInteger(nonce) && nonce >= 0 && leadingZeroBits(await sha256Hex(`${challenge}:${nonce}`)) >= bits;
}

// history: earlier pledges from this device, [{petId, amount, at}] with `at` in ms.
export function checkPledge({ amount, honeypot, openedAt, petId }, history, now = Date.now(), limits = LIMITS) {
  const problems = [];
  if (honeypot) problems.push('bot-field');
  if ((now - openedAt) / 1000 < limits.minFormSeconds) problems.push('too-fast');
  if (!Number.isFinite(amount) || amount < limits.minAmount) problems.push('below-minimum');
  if (amount > limits.maxAmount) problems.push('above-maximum');
  const lastHour = history.filter((h) => now - h.at < 3600_000);
  if (lastHour.length >= limits.perHour) problems.push('rate-limit');
  if (lastHour.some((h) => h.petId === petId && h.amount === amount && now - h.at < limits.dupWindowSeconds * 1000)) {
    problems.push('duplicate');
  }
  return { ok: problems.length === 0, problems };
}

export const PROBLEM_TEXT = {
  'bot-field': 'This looks automated.',
  'too-fast': 'That was very fast. Please check the amount and try again.',
  'below-minimum': `The smallest gift is RM ${LIMITS.minAmount}.`,
  'above-maximum': `For gifts above RM ${LIMITS.maxAmount}, please contact the shelter.`,
  'rate-limit': 'Too many gifts from this device in the last hour.',
  duplicate: 'You just gave this same amount. Was it a double click?',
};
