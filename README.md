# StayFund: predict the wait, fund the wait

**Live:** https://vividhdesign.github.io/stayfund/ · Built for [PetFinder.my – AI Fur Good](https://www.kaggle.com/competitions/petfinder-ai-fur-good)

Some shelter pets are adopted in a day; others wait for months, and every day costs the shelter food,
boarding and vet care. StayFund:

1. **Predicts the wait** for a listing: the chance of each wait band (same day, a week, a month,
   3 months, over 100 days) and an expected number of days.
2. **Suggests changes** a rescuer can make (more photos, a video, a fuller description, deworming...)
   and how many days each one usually saves, by re-running the model. These are patterns, not causes.
3. **Prices the wait**: expected days × daily care, plus only the vet care the listing says is missing.
4. **Publishes an appeal** donors can check line by line, and records every gift in a hash-chained
   public ledger.

## How it is built

| Part | Where | Notes |
|---|---|---|
| Features | `stayfund_ml/features.py`, `web/js/model.js` | 25 inputs from the Adoption Prediction columns. The same code in Python and JS. |
| Model | `stayfund_ml/train.py` | Multinomial logistic regression, checked against a class-share baseline and gradient boosting with 5-fold CV **grouped by rescuer**, so one rescuer's listings never sit in both train and test. |
| Export | `web/model.json` | Scaler + weights, about 2.5 KB. The browser runs it; there is no server. |
| Kaggle notebook | `notebook/stayfund.ipynb` | Generated from the two Python files by `scripts/make_notebook.py`. A test fails if it drifts. |
| Goal and review | `web/js/goal.js` | Example RM prices each shelter edits. A goal above 1.5 × the estimate, or above RM 5,000, is held until receipts are checked. |
| Abuse checks | `web/js/guard.js` | Proof of work (SHA-256, 14 bits), honeypot field, minimum form time, amount limits, 5 gifts per device per hour, double-click guard. |
| Ledger | `web/js/ledger.js` | Each entry hashes the one before it; editing or removing an entry breaks the chain. |
| Appeals | `web/js/appeal.js` | Templates, no language model. |

### Model scores

`web/metrics.json` holds the scores of the model the site is running, and the site's *How it works* tab
shows them. **Until the notebook is run on the starter data, the site runs a stand-in model trained on
made-up rows** (`stayfund_ml/synth.py`) and says so in a banner. Its scores only show the pipeline works.

## What it costs to run

| Item | Cost |
|---|---|
| Hosting (GitHub Pages, static) | $0 |
| Predictions (in the visitor's browser, no GPU, no API) | $0 |
| Transfer per 1,000 users (~45 KB each) | ~45 MB, inside free tiers |
| Production gift check + ledger write (one serverless function) | inside free tiers at a few thousand gifts a day |
| Payment provider fee | ~3% (example), which donors can choose to cover |

**Cost per 1,000 users: about $0**, plus the payment fee on money actually given.

## Where the money goes

Donor → payment provider → the shelter's own account (in production, a marketplace payout with one
connected account per shelter). StayFund never holds the money and takes no cut. Donors can add the
fee so the shelter gets the full gift. In this demo payments are simulated: no money moves.

## Run it

```bash
npm test                                   # JS: parity with Python, goals, abuse checks, ledger
python3 -m unittest tests.test_train       # Python: training, export, notebook in sync
python3 -m stayfund_ml.train --adoption path/to/train.csv --pawpularity path/to/train.csv --out web
python3 scripts/make_fixtures.py           # after retraining: refresh the parity fixtures
python3 -m http.server -d web 8000         # open http://localhost:8000
```

## Data

The optional starter data from the competition (PetFinder.my Adoption Prediction and Pawpularity).
No data from the live PetFinder.my site is used or scraped. Example pets on the donors tab are made up.

## Built with

Python, scikit-learn, plain JavaScript (no framework), WebCrypto, GitHub Pages. Written with the help of
Claude Code (an AI coding assistant).

## License

Code: MIT. Docs: CC BY 4.0.
