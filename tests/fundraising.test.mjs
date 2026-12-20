import { test } from 'node:test';
import assert from 'node:assert/strict';
import { careGoal, reviewGoal, EXAMPLE_PRICES } from '../web/js/goal.js';
import { appealText } from '../web/js/appeal.js';
import { checkPledge, solvePow, verifyPow, LIMITS } from '../web/js/guard.js';
import { append, verify, payout, GENESIS } from '../web/js/ledger.js';

test('the goal adds care days and only the vet care that is missing', () => {
  const g = careGoal({ Type: 2, Vaccinated: 1, Dewormed: 2, Sterilized: 1, Health: 1 }, 30);
  assert.deepEqual(g.lines.map((l) => l.label), ['Food and boarding for about 30 days', 'Deworming']);
  assert.equal(g.total, 30 * EXAMPLE_PRICES.dailyCareCat + EXAMPLE_PRICES.deworming);
});

test('the goal scales with the number of animals and the injury', () => {
  const g = careGoal({ Type: 1, Quantity: 3, Vaccinated: 1, Dewormed: 1, Sterilized: 1, Health: 3 }, 10);
  assert.equal(g.total, 10 * 12 * 3 + 800 * 3);
});

test('a padded goal is held for receipts', () => {
  assert.equal(reviewGoal(500, 400).ok, true);
  const r = reviewGoal(700, 400);
  assert.equal(r.ok, false);
  assert.equal(r.needsReceipts, true);
  assert.equal(reviewGoal(6000, 5800).ok, false); // above the hard cap
  assert.equal(reviewGoal(0, 400).needsReceipts, false);
});

test('the appeal names the pet and the exact total', () => {
  const profile = { Name: 'Kopi', Type: 1, Age: 48 };
  const goal = { lines: [{ label: 'Food', amount: 600 }], total: 600 };
  const t = appealText(profile, { expectedDays: 50, longStay: 0.4 }, goal);
  assert.match(t, /Kopi is a dog, 4 years old, waiting for a home/);
  assert.match(t, /Total: RM 600/);
  assert.match(t, /40% of them are still waiting after 100 days/);
});

const ok = { amount: 25, honeypot: '', openedAt: 0, petId: 'a' };

test('a normal pledge passes', () => {
  assert.deepEqual(checkPledge(ok, [], 10_000), { ok: true, problems: [] });
});

test('bots, rushed forms, odd amounts, floods and double clicks are stopped', () => {
  const now = 10_000_000;
  const p = (o) => checkPledge({ ...ok, openedAt: now - 10_000, ...o }, [], now).problems;
  assert.deepEqual(p({ honeypot: 'http://spam' }), ['bot-field']);
  assert.deepEqual(p({ openedAt: now - 500 }), ['too-fast']);
  assert.deepEqual(p({ amount: 1 }), ['below-minimum']);
  assert.deepEqual(p({ amount: 5000 }), ['above-maximum']);
  assert.deepEqual(p({ amount: NaN }), ['below-minimum']);
  const flood = Array.from({ length: LIMITS.perHour }, (_, i) => ({ petId: 'b', amount: 10 + i, at: now - 60_000 * (i + 2) }));
  assert.deepEqual(checkPledge({ ...ok, openedAt: 0 }, flood, now).problems, ['rate-limit']);
  const dup = [{ petId: 'a', amount: 25, at: now - 20_000 }];
  assert.deepEqual(checkPledge({ ...ok, openedAt: 0 }, dup, now).problems, ['duplicate']);
  const old = [{ petId: 'a', amount: 25, at: now - 2 * 3600_000 }];
  assert.equal(checkPledge({ ...ok, openedAt: 0 }, old, now).ok, true);
});

test('proof of work: a solved nonce verifies, a wrong one does not', async () => {
  const nonce = await solvePow('pet:25:1', 8);
  assert.equal(await verifyPow('pet:25:1', nonce, 8), true);
  assert.equal(await verifyPow('pet:25:2', nonce, 16), false);
  assert.equal(await verifyPow('pet:25:1', -1, 8), false);
});

test('the ledger chain verifies, and any edit breaks it', async () => {
  let l = [];
  l = await append(l, { petId: 'a', amount: 10, at: 1 });
  l = await append(l, { petId: 'b', amount: 25, coverFee: true, at: 2 });
  l = await append(l, { petId: 'a', amount: 50, at: 3 });
  assert.equal(l[0].prev, GENESIS);
  assert.equal(l[1].prev, l[0].hash);
  assert.deepEqual(await verify(l), { ok: true, brokenAt: -1 });
  const edited = l.map((e) => ({ ...e }));
  edited[1].amount = 2500;
  assert.deepEqual(await verify(edited), { ok: false, brokenAt: 1 });
  assert.deepEqual(await verify([l[0], l[2]]), { ok: false, brokenAt: 1 });
});

test('payout: covering the fee gives the shelter the full gift', async () => {
  let l = await append([], { petId: 'a', amount: 100, coverFee: true, at: 1 });
  l = await append(l, { petId: 'a', amount: 100, coverFee: false, at: 2 });
  l = await append(l, { petId: 'z', amount: 999, at: 3 });
  const p = payout(l, 'a');
  assert.equal(p.toShelter, 197);
  assert.equal(p.given, 203.09);
});
