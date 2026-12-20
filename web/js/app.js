import { summarize, tips, wordCount } from './model.js';
import { careGoal, reviewGoal } from './goal.js';
import { appealText } from './appeal.js';
import { checkPledge, solvePow, verifyPow, PROBLEM_TEXT } from './guard.js';
import { append, verify, payout } from './ledger.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('stayfund.' + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem('stayfund.' + k, JSON.stringify(v)),
};

const CLASS_LABELS = ['Same day', '1–7 days', '8–30 days', '31–90 days', 'Over 100 days'];
const CLASS_COLORS = ['#2f7d4f', '#6aa77a', '#d9b45a', '#d98a4a', '#b42318'];

const EXAMPLES = [
  { id: 'ex-kopi', Name: 'Kopi', Type: 1, Age: 48, Breed1: 307, Gender: 1, MaturitySize: 3, FurLength: 1, Vaccinated: 1, Dewormed: 1, Sterilized: 1, Health: 1, Quantity: 1, Fee: 0, State: 41326, PhotoAmt: 1, VideoAmt: 0, Description: 'Calm older dog who loves slow walks.' },
  { id: 'ex-bunga', Name: 'Bunga', Type: 2, Age: 7, Breed1: 266, Gender: 2, MaturitySize: 2, FurLength: 1, Vaccinated: 2, Dewormed: 1, Sterilized: 2, Health: 2, Quantity: 1, Fee: 0, State: 41401, PhotoAmt: 2, VideoAmt: 0, Description: 'Shy tabby recovering from a leg injury. Purrs once she trusts you.' },
  { id: 'ex-pups', Name: 'Three pups', Type: 1, Age: 3, Breed1: 307, Gender: 3, MaturitySize: 2, FurLength: 1, Vaccinated: 2, Dewormed: 2, Sterilized: 2, Health: 1, Quantity: 3, Fee: 0, State: 41336, PhotoAmt: 3, VideoAmt: 0, Description: 'Three playful puppies found near a market.' },
];

let model;
let current = null; // the last prediction on the shelter tab

// ---------- tabs ----------
for (const b of document.querySelectorAll('[data-tab]')) {
  b.addEventListener('click', () => {
    for (const o of document.querySelectorAll('[data-tab]')) o.setAttribute('aria-selected', String(o === b));
    for (const s of document.querySelectorAll('[role=tabpanel]')) s.hidden = s.id !== 'tab-' + b.dataset.tab;
    if (b.dataset.tab === 'donors') renderDonors();
  });
}

// ---------- shelter side ----------
function readForm(form) {
  const f = new FormData(form);
  const p = {};
  for (const [k, v] of f.entries()) p[k] = k === 'Name' || k === 'Description' ? v : Number(v);
  p.VideoAmt = f.get('VideoAmt') ? 1 : 0;
  return p;
}

function distBar(proba) {
  const segs = proba.map((p, i) => `<span style="width:${(p * 100).toFixed(1)}%;background:${CLASS_COLORS[i]}" title="${CLASS_LABELS[i]}: ${Math.round(p * 100)}%"></span>`).join('');
  const legend = proba.map((p, i) => `<span><i style="background:${CLASS_COLORS[i]}"></i>${CLASS_LABELS[i]} ${Math.round(p * 100)}%</span>`).join('');
  return `<div class="dist" role="img" aria-label="Chance of each wait band">${segs}</div><div class="legend">${legend}</div>`;
}

function buildAppeal(profile) {
  const s = summarize(model, profile);
  const goal = careGoal(profile, s.expectedDays);
  return { profile, s, goal, text: appealText(profile, s, goal), tips: tips(model, profile) };
}

function renderResult(a) {
  const { s, goal } = a;
  const tipList = a.tips.length
    ? `<ul class="tips">${a.tips.map((t) => `<li>${esc(t.label)}: about <b>${Math.round(t.daysSaved)} fewer days</b></li>`).join('')}</ul>
       <p class="muted small">These come from patterns in past listings. They are not a promise.</p>`
    : '<p class="muted">No change in the model shortens this wait by a day or more.</p>';
  $('#result').innerHTML = `
    <h2>Prediction</h2>
    <div class="stats">
      <div><div class="big">${Math.round(s.expectedDays)} days</div><div class="muted">expected wait</div></div>
      <div><div class="big">${Math.round(s.longStay * 100)}%</div><div class="muted">chance of waiting over 100 days</div></div>
    </div>
    ${distBar(s.proba)}
    <h3>What usually shortens the wait</h3>${tipList}
    <h3>Cost of the wait</h3>
    <table><tbody>${goal.lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="num">RM ${l.amount}</td></tr>`).join('')}
      <tr><th>Estimate</th><th class="num">RM ${goal.total}</th></tr></tbody></table>
    <p class="muted small">Example prices. Each shelter sets its own.</p>
    <label>Goal to ask for (RM) <input id="goal-input" type="number" min="1" value="${goal.total}"></label>
    <div id="goal-review" class="msg"></div>
    <h3>Appeal</h3>
    <pre class="appeal" id="appeal-text">${esc(a.text)}</pre>
    <button id="publish" class="primary" type="button">Publish appeal</button>
    <div id="publish-msg" class="msg"></div>`;
  const review = () => {
    const r = reviewGoal(Number($('#goal-input').value), goal.total);
    $('#goal-review').innerHTML = r.ok ? '<span class="status ok">Goal matches the estimate.</span>'
      : `<span class="status warn">Held for review: the shelter uploads receipts first.</span> ${r.reasons.map(esc).join(' ')}`;
    return r;
  };
  $('#goal-input').addEventListener('input', review);
  review();
  $('#publish').addEventListener('click', () => {
    const r = review();
    if (!(Number($('#goal-input').value) > 0)) return;
    const appeals = store.get('appeals', []);
    const id = 'pet-' + Date.now().toString(36);
    appeals.unshift({ id, profile: a.profile, goal: Number($('#goal-input').value), held: !r.ok, text: a.text,
      expectedDays: Math.round(s.expectedDays), longStay: s.longStay });
    store.set('appeals', appeals);
    $('#publish-msg').innerHTML = r.ok ? '<span class="status ok">Published. See it under <b>For donors</b>.</span>'
      : '<span class="status warn">Saved, but held for review until receipts are checked.</span>';
  });
}

$('#pet-form').addEventListener('submit', (e) => {
  e.preventDefault();
  current = buildAppeal(readForm(e.target));
  renderResult(current);
});

// ---------- donor side ----------
function allAppeals() {
  const examples = EXAMPLES.map((p) => {
    const a = buildAppeal(p);
    return { id: p.id, profile: p, goal: a.goal.total, held: false, text: a.text, expectedDays: Math.round(a.s.expectedDays),
      longStay: a.s.longStay, example: true };
  });
  return [...store.get('appeals', []), ...examples];
}

function renderDonors() {
  const ledger = store.get('ledger', []);
  const appeals = allAppeals();
  $('#appeals').innerHTML = appeals.map((a) => {
    const p = payout(ledger, a.id);
    const pct = Math.min(100, (p.toShelter / a.goal) * 100);
    const name = a.profile.Name || (a.profile.Type === 2 ? 'A cat' : 'A dog');
    return `<article class="card" data-id="${esc(a.id)}">
      <div><span class="avatar" aria-hidden="true">${a.profile.Type === 2 ? '🐈' : '🐕'}</span>
      <h2>${esc(name)}</h2><div class="muted small" style="padding:0">${a.example ? 'Example pet (made up)' : 'Your listing'} · about ${a.expectedDays} days' wait · ${Math.round(a.longStay * 100)}% over 100 days</div></div>
      <details><summary>Read the appeal</summary><pre class="appeal">${esc(a.text)}</pre></details>
      <div class="bar"><span style="width:${pct.toFixed(1)}%"></span></div>
      <div class="small muted" style="padding:0">RM ${p.toShelter.toFixed(2)} reaches the shelter of RM ${a.goal}</div>
      ${a.held ? '<p class="held">Held for review: the goal is far above the estimate, so the shelter must show receipts first.</p>' : `
      <form class="give-form" data-id="${esc(a.id)}">
        <div class="amounts">${[10, 25, 50].map((v) => `<button type="button" data-amt="${v}" aria-pressed="${v === 25}">RM ${v}</button>`).join('')}
          <input name="amount" type="number" min="1" value="25" aria-label="Other amount in RM" style="width:90px;display:inline-block;margin:0"></div>
        <label class="check" style="margin:4px 0 8px"><input type="checkbox" name="coverFee" checked> Add 3% so the shelter gets my full gift</label>
        <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
        <button class="give" type="submit">Give (test mode)</button>
        <div class="msg" role="status"></div>
      </form>`}
    </article>`;
  }).join('');
  const opened = Date.now();
  for (const form of document.querySelectorAll('.give-form')) {
    form.dataset.opened = opened;
    form.addEventListener('click', (e) => {
      const amt = e.target.dataset?.amt;
      if (!amt) return;
      form.amount.value = amt;
      for (const b of form.querySelectorAll('[data-amt]')) b.setAttribute('aria-pressed', String(b === e.target));
    });
    form.addEventListener('submit', give);
  }
  renderLedger(ledger, appeals);
}

async function give(e) {
  e.preventDefault();
  const form = e.target;
  const msg = $('.msg', form);
  const btn = $('button.give', form);
  const petId = form.dataset.id;
  const amount = Number(form.amount.value);
  const history = store.get('history', []);
  const check = checkPledge({ amount, honeypot: form.website.value, openedAt: Number(form.dataset.opened), petId }, history);
  if (!check.ok) {
    msg.innerHTML = `<span class="status bad">${check.problems.map((p) => esc(PROBLEM_TEXT[p])).join(' ')}</span>`;
    return;
  }
  btn.disabled = true;
  msg.textContent = 'Checking this is a person, not a bot…';
  const challenge = `${petId}:${amount}:${Date.now()}:${crypto.getRandomValues(new Uint32Array(1))[0]}`;
  const nonce = await solvePow(challenge);
  if (!(await verifyPow(challenge, nonce))) { msg.textContent = 'Check failed. Please try again.'; btn.disabled = false; return; }
  const ledger = await append(store.get('ledger', []), { petId, amount, coverFee: form.coverFee.checked });
  store.set('ledger', ledger);
  history.push({ petId, amount, at: Date.now() });
  store.set('history', history);
  renderDonors();
  const again = document.querySelector(`.give-form[data-id="${CSS.escape(petId)}"] .msg`);
  if (again) again.innerHTML = '<span class="status ok">Thank you! Your gift is in the ledger (test mode, no money moved).</span>';
}

function renderLedger(ledger, appeals) {
  const names = Object.fromEntries(appeals.map((a) => [a.id, a.profile.Name || a.id]));
  $('#ledger tbody').innerHTML = ledger.length
    ? ledger.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(names[e.petId] || e.petId)}</td><td>RM ${e.amount}</td><td>${e.coverFee ? 'yes' : 'no'}</td><td class="hash">${e.hash.slice(0, 16)}…</td></tr>`).join('')
    : '<tr><td colspan="5" class="muted">No gifts yet.</td></tr>';
}

$('#verify-ledger').addEventListener('click', async () => {
  const r = await verify(store.get('ledger', []));
  $('#verify-out').innerHTML = r.ok ? '<span class="status ok">Chain intact.</span>' : `<span class="status bad">Broken at entry ${r.brokenAt + 1}.</span>`;
});

$('#reset-demo').addEventListener('click', () => {
  for (const k of ['appeals', 'ledger', 'history']) localStorage.removeItem('stayfund.' + k);
  $('#verify-out').textContent = '';
  renderDonors();
});

// ---------- how it works ----------
async function renderHow() {
  let m = null;
  try { m = await (await fetch('metrics.json')).json(); } catch { /* optional */ }
  const cv = m?.cv_grouped_by_rescuer;
  const row = (name, k) => cv?.[k] ? `<tr><td>${name}</td><td class="num">${cv[k].qwk_argmax}</td><td class="num">${cv[k].long_stay_auc ?? '–'}</td><td class="num">${cv[k].wait_days_mae}</td></tr>` : '';
  $('#how').innerHTML = `
    <h2>How StayFund works</h2>
    <p><b>1. Predict the wait.</b> A logistic regression model reads the listing (age, breed, health, photos, fee and so on) and gives the chance of each wait band from PetFinder.my's Adoption Prediction data: same day, within a week, within a month, within 3 months, or still waiting after 100 days. The expected wait is the average of those bands.</p>
    <p><b>2. Suggest changes.</b> For each change a rescuer can make (more photos, a video, a fuller description), StayFund runs the model again and shows how many days it usually saves. These are patterns, not causes.</p>
    <p><b>3. Price the wait.</b> Expected days × daily care cost, plus the vet care the listing says is missing. A shelter can ask for more, but a goal above 1.5 × the estimate is held until receipts are checked. That keeps fake or padded appeals off the board.</p>
    <p><b>4. Give and track.</b> Donors give to one pet. Every gift goes into a hash-chained public ledger.</p>
    <h3>Model</h3>
    <p>Trained on: <b>${esc(model.trained_on)}</b> (${model.n_rows.toLocaleString()} rows), ${esc(model.created)}. It runs in your browser: ${model.features.length} inputs, 5 outputs, a ${(JSON.stringify(model).length / 1024).toFixed(1)} KB file.</p>
    ${cv ? `<table><thead><tr><th>5-fold check, grouped by rescuer</th><th class="num">QWK</th><th class="num">AUC (over 100 days)</th><th class="num">Wait error (days)</th></tr></thead>
      <tbody>${row('Class shares only (baseline)', 'prior')}${row('Logistic regression (used)', 'logistic')}${row('Gradient boosting', 'gradient_boosting')}</tbody></table>` : ''}
    <h3>What it costs to run</h3>
    <ul>
      <li>Hosting: a static site (GitHub Pages or Cloudflare Pages), <b>$0</b>.</li>
      <li>Predictions: run in each visitor's browser, <b>$0</b>. No GPU, no API calls, no language model.</li>
      <li>Per 1,000 users: about 1,000 × 45 KB ≈ 45 MB of transfer (the whole site is about 45 KB), well inside free tiers. In production, a serverless function re-checks each gift and writes the ledger; at a few thousand gifts a day that stays in the free tier.</li>
      <li>Payments: the payment provider's fee (3% here as an example). Donors can add it so the shelter gets the full gift.</li>
    </ul>
    <h3>Where the money goes</h3>
    <p>Donors pay. The payment provider sends the money straight to the shelter's own account (in production a marketplace payout, such as a connected account per shelter). StayFund never holds the money and takes no cut. In this demo the payment is simulated.</p>
    <h3>Abuse checks</h3>
    <ul>
      <li>A proof-of-work puzzle on each gift: under a second for a person, costly for a bot sending thousands.</li>
      <li>A hidden form field that only bots fill in, and a minimum time to fill the form.</li>
      <li>At most ${5} gifts per device per hour, a minimum and maximum gift, and a block on repeated identical gifts.</li>
      <li>Goals far above the estimate are held for receipts.</li>
      <li>In this demo the checks run in the browser. In production they run again on the server, since browser checks alone can be bypassed.</li>
    </ul>`;
}

// ---------- start ----------
async function start() {
  model = await (await fetch('model.json')).json();
  if (/stand-in/.test(model.trained_on)) {
    const b = $('#model-banner');
    b.hidden = false;
    b.textContent = 'Preview: this model was trained on made-up stand-in data, so its numbers are placeholders. It will be retrained on the PetFinder.my starter data.';
  }
  renderHow();
}
start();

export { readForm, wordCount };
