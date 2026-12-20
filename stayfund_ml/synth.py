"""Made-up rows in the Adoption Prediction format.

Used only so the site and the tests work before the real Kaggle data is in.
The effects below are guesses, not facts about real pets. A model trained on
this file is labelled "stand-in" everywhere it shows up.
"""
import numpy as np
import pandas as pd

# AdoptionSpeed shares we aim for: 0 same day ... 4 not adopted after 100 days.
TARGET_SHARES = [0.03, 0.21, 0.27, 0.22, 0.27]
STATES = [41326, 41401, 41327, 41336, 41330, 41332, 41324, 41325]
STATE_P = [0.58, 0.26, 0.06, 0.03, 0.03, 0.02, 0.01, 0.01]


def make(n=15000, seed=7):
    rng = np.random.default_rng(seed)
    is_cat = rng.random(n) < 0.46
    age = np.clip(np.round(rng.lognormal(1.3, 1.1, n)), 0, 180).astype(int)
    pure = rng.random(n) < np.where(is_cat, 0.25, 0.22)
    breed1 = np.where(pure, rng.choice([20, 109, 179, 218, 247, 285, 292], n),
                      np.where(is_cat, 266, 307))
    quantity = np.where(rng.random(n) < 0.18, rng.integers(2, 8, n), 1)
    photos = np.where(rng.random(n) < 0.03, 0, np.clip(rng.poisson(3.2, n) + 1, 1, 30))
    fee = np.where(rng.random(n) < 0.84, 0, rng.choice([50, 100, 150, 200, 300, 500], n))
    vacc = rng.choice([1, 2, 3], n, p=[0.39, 0.48, 0.13])
    dewormed = np.where(vacc == 1, rng.choice([1, 2, 3], n, p=[0.9, 0.05, 0.05]),
                        rng.choice([1, 2, 3], n, p=[0.4, 0.45, 0.15]))
    older = age > 12
    sterilized = np.where(older, rng.choice([1, 2, 3], n, p=[0.55, 0.35, 0.10]),
                          rng.choice([1, 2, 3], n, p=[0.08, 0.82, 0.10]))
    health = rng.choice([1, 2, 3], n, p=[0.965, 0.032, 0.003])
    words = np.clip(rng.lognormal(3.8, 0.9, n), 0, 1200).astype(int)
    video = (rng.random(n) < 0.04).astype(int)

    # Higher score = longer wait.
    score = (
        0.55 * np.log1p(age)
        - 0.45 * pure
        - 0.30 * is_cat
        + 0.40 * (quantity > 1)
        - 0.35 * np.log1p(photos)
        + 1.20 * (photos == 0)
        + 0.25 * (sterilized == 1)
        + 0.15 * (vacc == 1)
        + 0.60 * (health >= 2)
        - 0.10 * np.log1p(words)
        - 0.20 * video
        + 0.05 * np.log1p(fee)
        + rng.normal(0, 0.9, n)
    )
    cuts = np.quantile(score, np.cumsum(TARGET_SHARES)[:-1])
    speed = np.searchsorted(cuts, score)

    return pd.DataFrame({
        "Type": np.where(is_cat, 2, 1), "Name": "", "Age": age, "Breed1": breed1, "Breed2": 0,
        "Gender": rng.choice([1, 2, 3], n, p=[0.37, 0.48, 0.15]), "Color1": 1, "Color2": 0, "Color3": 0,
        "MaturitySize": rng.choice([1, 2, 3, 4], n, p=[0.22, 0.69, 0.088, 0.002]),
        "FurLength": rng.choice([1, 2, 3], n, p=[0.59, 0.35, 0.06]),
        "Vaccinated": vacc, "Dewormed": dewormed, "Sterilized": sterilized, "Health": health,
        "Quantity": quantity, "Fee": fee, "State": rng.choice(STATES, n, p=STATE_P),
        "RescuerID": ["r%04d" % i for i in rng.integers(0, 3000, n)],
        "VideoAmt": video, "Description": ["word " * w for w in words],
        "PetID": ["p%05d" % i for i in range(n)], "PhotoAmt": photos.astype(float),
        "AdoptionSpeed": speed,
    })
