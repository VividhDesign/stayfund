"""Train the StayFund wait-time model and export it for the browser.

    python -m stayfund_ml.train --adoption path/to/train.csv [--pawpularity path/to/train.csv] --out web/

Without --adoption it trains on made-up stand-in rows (stayfund_ml/synth.py).
The Kaggle notebook (notebook/stayfund.ipynb) runs this same code on the real data.
"""
import argparse
import datetime
import json
import os

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, brier_score_loss, cohen_kappa_score, log_loss, roc_auc_score
from sklearn.model_selection import GroupKFold, KFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .features import FEATURES, encode  # notebook: defined in the cell above

# Days we use for each AdoptionSpeed class: same day, 1-7, 8-30, 31-90, and
# "not adopted after 100 days" (open-ended; 120 is our assumption).
CLASS_DAYS = [0, 4, 19, 60, 120]
LONG_STAY = 4
PAWPULARITY_FLAGS = ["Subject Focus", "Eyes", "Face", "Near", "Action", "Accessory",
                     "Group", "Collage", "Human", "Occlusion", "Info", "Blur"]


def feature_matrix(df):
    return np.array([encode(r) for r in df.to_dict("records")], dtype=float)


def make_lr():
    return make_pipeline(StandardScaler(), LogisticRegression(C=0.5, max_iter=3000))


def make_hgb():
    return HistGradientBoostingClassifier(max_depth=4, learning_rate=0.06, max_iter=250, random_state=0)


class Prior:
    """Baseline: always predicts the class shares seen in training."""

    def fit(self, X, y):
        self.p = np.bincount(y, minlength=5) / len(y)
        return self

    def predict_proba(self, X):
        return np.tile(self.p, (len(X), 1))


def scores(y, proba):
    pred = proba.argmax(1)
    expected = proba @ np.arange(5)
    long_y = (y == LONG_STAY).astype(int)
    out = {
        "qwk_argmax": cohen_kappa_score(y, pred, weights="quadratic"),
        "qwk_rounded_mean": cohen_kappa_score(y, np.clip(np.rint(expected), 0, 4).astype(int), weights="quadratic"),
        "accuracy": accuracy_score(y, pred),
        "log_loss": log_loss(y, proba, labels=list(range(5))),
        "long_stay_brier": brier_score_loss(long_y, proba[:, LONG_STAY]),
        "wait_days_mae": float(np.mean(np.abs(proba @ np.array(CLASS_DAYS) - np.array(CLASS_DAYS)[y]))),
    }
    out["long_stay_auc"] = roc_auc_score(long_y, proba[:, LONG_STAY]) if 0 < long_y.sum() < len(y) else None
    return {k: (round(float(v), 4) if v is not None else None) for k, v in out.items()}


def cross_validate(X, y, groups, folds=5):
    """Grouped by rescuer, so one rescuer's listings never sit in both train and test."""
    makers = {"prior": Prior, "logistic": make_lr, "gradient_boosting": make_hgb}
    oof = {name: np.zeros((len(y), 5)) for name in makers}
    for tr, te in GroupKFold(n_splits=folds).split(X, y, groups):
        for name, make in makers.items():
            oof[name][te] = make().fit(X[tr], y[tr]).predict_proba(X[te])
    return {name: scores(y, p) for name, p in oof.items()}


def export_lr(model, source, n_rows):
    scaler, lr = model.named_steps["standardscaler"], model.named_steps["logisticregression"]
    return {
        "name": "stayfund-wait-model",
        "version": 1,
        "trained_on": source,
        "n_rows": int(n_rows),
        "created": datetime.date.today().isoformat(),
        "features": FEATURES,
        "mean": [round(float(v), 8) for v in scaler.mean_],
        "scale": [round(float(v), 8) for v in scaler.scale_],
        "coef": [[round(float(v), 8) for v in row] for row in lr.coef_],
        "intercept": [round(float(v), 8) for v in lr.intercept_],
        "class_days": CLASS_DAYS,
        "long_stay_class": LONG_STAY,
    }


def pawpularity_check(df, folds=5):
    """How much do the 12 photo-composition flags say about Pawpularity?"""
    X, y = df[PAWPULARITY_FLAGS].to_numpy(float), df["Pawpularity"].to_numpy(float)
    err_model, err_mean = [], []
    for tr, te in KFold(folds, shuffle=True, random_state=0).split(X):
        pred = Ridge(alpha=1.0).fit(X[tr], y[tr]).predict(X[te])
        err_model.append(np.sqrt(np.mean((pred - y[te]) ** 2)))
        err_mean.append(np.sqrt(np.mean((y[tr].mean() - y[te]) ** 2)))
    return {"rows": int(len(y)), "rmse_flags_ridge": round(float(np.mean(err_model)), 3),
            "rmse_predict_mean": round(float(np.mean(err_mean)), 3)}


def run(adoption=None, pawpularity=None, out="web", synth_rows=15000):
    if adoption:
        df, source = pd.read_csv(adoption), "PetFinder.my Adoption Prediction (Kaggle starter data)"
    else:
        from .synth import make  # notebook: not needed, it always has the real data
        df, source = make(synth_rows), "stand-in: made-up rows, not real pets"
    X, y = feature_matrix(df), df["AdoptionSpeed"].to_numpy(int)
    metrics = {"trained_on": source, "rows": int(len(y)),
               "class_shares": [round(float(v), 4) for v in np.bincount(y, minlength=5) / len(y)],
               "cv_grouped_by_rescuer": cross_validate(X, y, df["RescuerID"].to_numpy())}
    model = make_lr().fit(X, y)
    lr = model.named_steps["logisticregression"]
    metrics["long_stay_weights"] = dict(sorted(
        ((f, round(float(w), 3)) for f, w in zip(FEATURES, lr.coef_[LONG_STAY])), key=lambda kv: -abs(kv[1])))
    if pawpularity:
        metrics["pawpularity_photo_flags"] = pawpularity_check(pd.read_csv(pawpularity))
    exported = export_lr(model, source, len(y))
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "model.json"), "w") as f:
        json.dump(exported, f, separators=(",", ":"))
    with open(os.path.join(out, "metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)
    return model, exported, metrics


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--adoption")
    ap.add_argument("--pawpularity")
    ap.add_argument("--out", default="web")
    a = ap.parse_args()
    _, _, m = run(a.adoption, a.pawpularity, a.out)
    print(json.dumps(m["cv_grouped_by_rescuer"], indent=2))
