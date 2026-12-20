"""Write tests/fixtures.json: profiles and the probabilities Python gets for them
from web/model.json. tests/model.test.mjs checks the browser gets the same.

    python3 scripts/make_fixtures.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from stayfund_ml.infer import predict_proba  # noqa: E402
from stayfund_ml.synth import make  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
COLS = ["Type", "Age", "Breed1", "Gender", "MaturitySize", "FurLength", "Vaccinated", "Dewormed",
        "Sterilized", "Health", "Quantity", "Fee", "State", "VideoAmt", "PhotoAmt", "Description"]


def main():
    with open(os.path.join(ROOT, "web", "model.json")) as f:
        model = json.load(f)
    rows = make(40, seed=11)[COLS].to_dict("records")
    rows = [{k: (v if isinstance(v, str) else float(v)) for k, v in r.items()} for r in rows]
    rows += [
        {"Type": 2, "Age": 0, "Breed1": 266, "PhotoAmt": 0, "Description": ""},
        {"Type": 1, "Age": 200, "Breed1": 5, "Fee": 2500, "Quantity": 9, "Health": 3, "State": 41401, "PhotoAmt": 45, "VideoAmt": 2},
        {"Type": 1, "Age": 12, "desc_words": 80},
    ]
    out = [{"profile": r, "proba": predict_proba(model, r)} for r in rows]
    with open(os.path.join(ROOT, "tests", "fixtures.json"), "w") as f:
        json.dump(out, f)
    print("wrote", len(out), "fixtures")


if __name__ == "__main__":
    main()
