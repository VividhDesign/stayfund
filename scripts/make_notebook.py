"""Build notebook/stayfund.ipynb from stayfund_ml/features.py and train.py.

The notebook is what runs on Kaggle with the real starter data, so it must be the
same code the repo tests. Run this after changing either file:

    python3 scripts/make_notebook.py           # write the notebook
    python3 scripts/make_notebook.py --check   # exit 1 if it is out of date
"""
import json
import os
import sys

ROOT = os.path.join(os.path.dirname(__file__), "..")
NB = os.path.join(ROOT, "notebook", "stayfund.ipynb")


def src(name):
    with open(os.path.join(ROOT, "stayfund_ml", name)) as f:
        return f.read()


def for_notebook(code):
    code = code.split('\nif __name__ == "__main__":')[0].rstrip() + "\n"
    out = []
    for line in code.splitlines():
        if "# notebook:" in line:
            if ".synth" in line:
                indent = line[: len(line) - len(line.lstrip())]
                out.append(indent + 'raise SystemExit("Add the petfinder-ai-fur-good competition data as input first.")')
            continue  # the import is the cell above
        out.append(line)
    return "\n".join(out) + "\n"


def md(text):
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(True)}


def code(text):
    return {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [],
            "source": text.strip("\n").splitlines(True)}


INTRO = """
# StayFund: predict the wait, fund the wait

This notebook trains the model behind [StayFund](https://vividhdesign.github.io/stayfund/), an entry for
PetFinder.my – AI Fur Good. It reads the optional starter data (Adoption Prediction, and Pawpularity
for a side check), runs a 5-fold check grouped by rescuer, and writes two small files:

* `model.json`: a logistic regression the website runs in the visitor's browser (no server, no GPU).
* `metrics.json`: the scores below, shown on the site's *How it works* tab.

The code in the next two cells is generated from the repo
([github.com/VividhDesign/stayfund](https://github.com/VividhDesign/stayfund)), so the notebook and the
tested code are the same.
"""

FIND = """
import glob

def find_csv(*columns, root="/kaggle/input"):
    # Needs every column: sample_submission.csv also has AdoptionSpeed / Pawpularity
    # and sorts before train.csv.
    for path in sorted(glob.glob(root + "/**/*.csv", recursive=True)):
        try:
            if set(columns) <= set(pd.read_csv(path, nrows=0).columns):
                return path
        except Exception:
            pass
    return None

adoption = find_csv("AdoptionSpeed", "RescuerID")
pawpularity = find_csv("Pawpularity", "Eyes")
print("Adoption Prediction:", adoption)
print("Pawpularity:", pawpularity)
"""

RUN = """
import warnings
warnings.filterwarnings("ignore", category=RuntimeWarning)

model, exported, metrics = run(adoption, pawpularity, out="/kaggle/working")
print("Trained on", metrics["rows"], "listings from", metrics["trained_on"])
pd.DataFrame(metrics["cv_grouped_by_rescuer"]).T
"""

WEIGHTS = """
# What pushes a listing towards a 100+ day wait (positive) or away from it (negative).
# These are patterns in past listings, not causes.
pd.Series(metrics["long_stay_weights"]).head(12)
"""

PAW = """
# Side check: do the 12 photo flags in Pawpularity predict a photo's score better than guessing the mean?
metrics.get("pawpularity_photo_flags")
"""

OUTRO = """
## Next

Download `model.json` and `metrics.json` from the Output panel and put them in `web/` in the repo.
The site picks them up on the next deploy.
"""


def build():
    cells = [md(INTRO), code(src("features.py")), code(for_notebook(src("train.py"))),
             code(FIND), code(RUN), code(WEIGHTS), code(PAW), md(OUTRO)]
    nb = {"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                                       "language_info": {"name": "python"}},
          "nbformat": 4, "nbformat_minor": 4}
    return json.dumps(nb, indent=1) + "\n"


def main():
    text = build()
    if "--check" in sys.argv:
        current = open(NB).read() if os.path.exists(NB) else ""
        if current != text:
            print("notebook/stayfund.ipynb is out of date: run python3 scripts/make_notebook.py")
            sys.exit(1)
        print("notebook is up to date")
        return
    os.makedirs(os.path.dirname(NB), exist_ok=True)
    with open(NB, "w") as f:
        f.write(text)
    print("wrote", NB)


if __name__ == "__main__":
    main()
