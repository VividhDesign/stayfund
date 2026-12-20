// Runs the exported model in the browser. Mirrors stayfund_ml/features.py and infer.py.

const MIXED_BREEDS = new Set([0, 264, 265, 266, 307]);
const STATE_GROUPS = { 41326: 'selangor', 41401: 'kuala_lumpur', 41327: 'penang', 41336: 'johor', 41330: 'perak' };

const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

export function wordCount(text) {
  return typeof text === 'string' ? text.split(/\s+/).filter(Boolean).length : 0;
}

export function encodeRow(p) {
  const age = Math.max(num(p.Age), 0);
  const fee = Math.max(num(p.Fee), 0);
  const photos = Math.min(Math.max(num(p.PhotoAmt), 0), 30);
  const size = num(p.MaturitySize, 2) || 2;
  const state = STATE_GROUPS[num(p.State)] || 'other';
  const words = 'desc_words' in p ? num(p.desc_words) : wordCount(p.Description);
  const b = (c) => (c ? 1 : 0);
  const row = {
    is_cat: b(num(p.Type, 1) === 2),
    age_log: Math.log1p(age),
    age_baby: b(age <= 3),
    age_senior: b(age >= 72),
    pure_breed: b(!MIXED_BREEDS.has(num(p.Breed1))),
    male: b(num(p.Gender, 2) === 1),
    group_listing: b((num(p.Quantity, 1) || 1) > 1),
    size_small: b(size === 1),
    size_large: b(size >= 3),
    fur_long: b((num(p.FurLength, 1) || 1) === 3),
    vaccinated: b(num(p.Vaccinated, 2) === 1),
    dewormed: b(num(p.Dewormed, 2) === 1),
    sterilized: b(num(p.Sterilized, 2) === 1),
    health_issue: b((num(p.Health, 1) || 1) >= 2),
    fee_free: b(fee === 0),
    fee_log: Math.log1p(fee),
    photo_log: Math.log1p(photos),
    no_photo: b(photos === 0),
    has_video: b(num(p.VideoAmt) > 0),
    desc_words_log: Math.log1p(words),
  };
  for (const s of ['selangor', 'kuala_lumpur', 'penang', 'johor', 'perak']) row['state_' + s] = b(state === s);
  return row;
}

export function predictProba(model, profile) {
  const row = encodeRow(profile);
  const z = model.features.map((f, i) => (row[f] - model.mean[i]) / model.scale[i]);
  const logits = model.coef.map((w, k) => model.intercept[k] + w.reduce((s, wi, i) => s + wi * z[i], 0));
  const top = Math.max(...logits);
  const e = logits.map((v) => Math.exp(v - top));
  const total = e.reduce((a, c) => a + c, 0);
  return e.map((v) => v / total);
}

export function summarize(model, profile) {
  const proba = predictProba(model, profile);
  const days = proba.reduce((s, p, k) => s + p * model.class_days[k], 0);
  return { proba, expectedDays: days, longStay: proba[model.long_stay_class] };
}

// Changes a rescuer can actually make. Each one is tried on the model and kept
// only if it shortens the predicted wait. These are patterns in past listings,
// not proof that the change causes a faster adoption.
const ACTIONS = [
  { id: 'photos', label: (p) => `Add photos (to ${Math.max(num(p.PhotoAmt) + 3, 5)})`, when: (p) => num(p.PhotoAmt) < 8,
    apply: (p) => ({ ...p, PhotoAmt: Math.max(num(p.PhotoAmt) + 3, 5) }) },
  { id: 'video', label: () => 'Add a short video', when: (p) => num(p.VideoAmt) === 0, apply: (p) => ({ ...p, VideoAmt: 1 }) },
  { id: 'description', label: () => 'Write a fuller description (about 80 words)',
    when: (p) => wordCount(p.Description) < 60 && !('desc_words' in p && num(p.desc_words) >= 60),
    apply: (p) => ({ ...p, desc_words: 80 }) },
  { id: 'fee', label: () => 'List with no adoption fee', when: (p) => num(p.Fee) > 0, apply: (p) => ({ ...p, Fee: 0 }) },
  { id: 'deworm', label: () => 'Deworm before listing', when: (p) => num(p.Dewormed, 2) !== 1, apply: (p) => ({ ...p, Dewormed: 1 }) },
  { id: 'vaccinate', label: () => 'Vaccinate before listing', when: (p) => num(p.Vaccinated, 2) !== 1, apply: (p) => ({ ...p, Vaccinated: 1 }) },
  { id: 'split', label: () => 'List each animal on its own page', when: (p) => num(p.Quantity, 1) > 1, apply: (p) => ({ ...p, Quantity: 1 }) },
];

export function tips(model, profile, limit = 3) {
  const base = summarize(model, profile).expectedDays;
  return ACTIONS.filter((a) => a.when(profile))
    .map((a) => ({ id: a.id, label: a.label(profile), daysSaved: base - summarize(model, a.apply(profile)).expectedDays }))
    .filter((t) => t.daysSaved >= 0.5)
    .sort((x, y) => y.daysSaved - x.daysSaved)
    .slice(0, limit);
}
