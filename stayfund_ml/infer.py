"""Predict from an exported model.json without scikit-learn (mirrors web/js/model.js)."""
import math

from .features import encode


def predict_proba(model, profile):
    x = encode(profile)
    z = [(v - m) / s for v, m, s in zip(x, model["mean"], model["scale"])]
    logits = [b + sum(w * v for w, v in zip(row, z)) for row, b in zip(model["coef"], model["intercept"])]
    top = max(logits)
    e = [math.exp(v - top) for v in logits]
    total = sum(e)
    return [v / total for v in e]
