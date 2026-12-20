import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { encodeRow, predictProba, summarize, tips } from '../web/js/model.js';

const model = JSON.parse(readFileSync(new URL('../web/model.json', import.meta.url)));
const fixtures = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url)));

test('the browser encodes exactly the features the model expects', () => {
  assert.deepEqual(Object.keys(encodeRow({})).sort(), [...model.features].sort());
});

test('browser predictions match Python on every fixture', () => {
  assert.ok(fixtures.length >= 40);
  for (const { profile, proba } of fixtures) {
    const js = predictProba(model, profile);
    js.forEach((p, k) => assert.ok(Math.abs(p - proba[k]) < 1e-9, `class ${k}: ${p} vs ${proba[k]}`));
  }
});

test('probabilities sum to 1 and the expected wait is inside the class range', () => {
  for (const { profile } of fixtures) {
    const s = summarize(model, profile);
    assert.ok(Math.abs(s.proba.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    assert.ok(s.expectedDays >= 0 && s.expectedDays <= Math.max(...model.class_days));
  }
});

test('tips only suggest changes that shorten the predicted wait, best first', () => {
  const p = { Type: 1, Age: 30, Breed1: 307, PhotoAmt: 1, VideoAmt: 0, Description: 'nice dog', Quantity: 3, Fee: 100 };
  const t = tips(model, p, 7);
  assert.ok(t.length > 0);
  for (let i = 0; i < t.length; i++) {
    assert.ok(t[i].daysSaved >= 0.5);
    if (i) assert.ok(t[i - 1].daysSaved >= t[i].daysSaved);
  }
});

test('tips skip changes that are already done', () => {
  const done = { Type: 2, Age: 5, PhotoAmt: 10, VideoAmt: 1, desc_words: 120, Fee: 0, Quantity: 1, Dewormed: 1, Vaccinated: 1 };
  assert.deepEqual(tips(model, done, 7), []);
});
