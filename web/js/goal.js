// Turns the predicted wait into a fundraising goal a donor can check line by line.
// Prices are examples in RM; each shelter replaces them with its own.

export const EXAMPLE_PRICES = {
  dailyCareDog: 12,
  dailyCareCat: 8,
  vaccination: 80,
  deworming: 20,
  sterilizeDog: 250,
  sterilizeCat: 150,
  vetMinor: 300,
  vetSerious: 800,
};

const round5 = (v) => Math.ceil(v / 5) * 5;

export function careGoal(profile, expectedDays, prices = EXAMPLE_PRICES) {
  const n = Math.max(1, Math.min(20, Number(profile.Quantity) || 1));
  const cat = Number(profile.Type) === 2;
  const lines = [];
  const add = (label, amount) => amount > 0 && lines.push({ label, amount: round5(amount) });
  const days = Math.round(expectedDays);
  add(`Food and boarding for about ${days} days${n > 1 ? ` × ${n} animals` : ''}`,
    days * (cat ? prices.dailyCareCat : prices.dailyCareDog) * n);
  if (Number(profile.Vaccinated) !== 1) add('Vaccination', prices.vaccination * n);
  if (Number(profile.Dewormed) !== 1) add('Deworming', prices.deworming * n);
  if (Number(profile.Sterilized) !== 1) add('Sterilisation', (cat ? prices.sterilizeCat : prices.sterilizeDog) * n);
  const health = Number(profile.Health) || 1;
  if (health === 2) add('Vet care for a minor injury', prices.vetMinor * n);
  if (health >= 3) add('Vet care for a serious injury', prices.vetSerious * n);
  return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
}

// A fundraiser may ask for more than the estimate (a shelter knows things the
// model doesn't), but a big gap needs receipts before the appeal goes live.
export const MAX_GOAL_WITHOUT_REVIEW = 5000;

export function reviewGoal(requested, estimate) {
  const reasons = [];
  if (!(requested > 0)) reasons.push('The goal must be more than zero.');
  if (requested > estimate * 1.5) reasons.push(`It is more than 1.5 × the estimate (RM ${estimate}).`);
  if (requested > MAX_GOAL_WITHOUT_REVIEW) reasons.push(`It is above RM ${MAX_GOAL_WITHOUT_REVIEW}.`);
  return { ok: reasons.length === 0, needsReceipts: reasons.length > 0 && requested > 0, reasons };
}
