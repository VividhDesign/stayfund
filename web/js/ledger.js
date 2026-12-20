// A hash-chained ledger: each entry includes the hash of the one before it, so
// editing or deleting an old gift breaks every hash after it.

import { sha256Hex } from './guard.js';

export const GENESIS = '0'.repeat(64);

const body = (e) => JSON.stringify([e.prev, e.petId, e.amount, e.coverFee, e.at]);

export async function append(entries, { petId, amount, coverFee = false, at = Date.now() }) {
  const prev = entries.length ? entries[entries.length - 1].hash : GENESIS;
  const entry = { prev, petId, amount, coverFee, at };
  entry.hash = await sha256Hex(body(entry));
  return [...entries, entry];
}

export async function verify(entries) {
  let prev = GENESIS;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.prev !== prev || e.hash !== (await sha256Hex(body(e)))) return { ok: false, brokenAt: i };
    prev = e.hash;
  }
  return { ok: true, brokenAt: -1 };
}

// Payment provider fee (example rate). If the donor covers it, the shelter gets the full gift.
export const PROVIDER_FEE = 0.03;

export function payout(entries, petId) {
  let given = 0;
  let toShelter = 0;
  for (const e of entries) {
    if (e.petId !== petId) continue;
    const charged = e.coverFee ? e.amount / (1 - PROVIDER_FEE) : e.amount;
    given += charged;
    toShelter += charged * (1 - PROVIDER_FEE);
  }
  return { given: Math.round(given * 100) / 100, toShelter: Math.round(toShelter * 100) / 100 };
}
