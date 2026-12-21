import json
import os
import subprocess
import sys
import tempfile
import unittest
import warnings

import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)

from stayfund_ml.features import FEATURES, encode  # noqa: E402
from stayfund_ml.infer import predict_proba  # noqa: E402
from stayfund_ml.synth import make  # noqa: E402
from stayfund_ml.train import feature_matrix, run  # noqa: E402

warnings.filterwarnings("ignore", category=RuntimeWarning)  # spurious matmul warnings from macOS Accelerate


class TrainTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = tempfile.mkdtemp()
        cls.model, cls.exported, cls.metrics = run(out=cls.out, synth_rows=3000)

    def test_export_matches_sklearn(self):
        df = make(50, seed=3)
        sk = self.model.predict_proba(feature_matrix(df))
        mine = np.array([predict_proba(self.exported, r) for r in df.to_dict("records")])
        self.assertLess(np.abs(sk - mine).max(), 1e-6)

    def test_files_written_and_labelled(self):
        with open(os.path.join(self.out, "model.json")) as f:
            m = json.load(f)
        self.assertEqual(m["features"], FEATURES)
        self.assertIn("stand-in", m["trained_on"])
        self.assertEqual(len(m["coef"]), 5)
        self.assertTrue(os.path.exists(os.path.join(self.out, "metrics.json")))

    def test_model_beats_the_baseline(self):
        cv = self.metrics["cv_grouped_by_rescuer"]
        self.assertGreater(cv["logistic"]["qwk_argmax"], cv["prior"]["qwk_argmax"] + 0.2)
        self.assertLess(cv["logistic"]["wait_days_mae"], cv["prior"]["wait_days_mae"])

    def test_encode_handles_missing_and_odd_values(self):
        x = encode({"Type": 2, "Age": None, "PhotoAmt": 99, "Description": float("nan")})
        self.assertEqual(len(x), len(FEATURES))
        self.assertTrue(all(np.isfinite(x)))


class NotebookTest(unittest.TestCase):
    def test_notebook_is_up_to_date(self):
        r = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "make_notebook.py"), "--check"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_find_csv_skips_sample_submission(self):
        # Kaggle's layout: sample_submission.csv has the target column and sorts before train.csv.
        import importlib.util
        import pandas as pd
        spec = importlib.util.spec_from_file_location("make_notebook", os.path.join(ROOT, "scripts", "make_notebook.py"))
        nb = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(nb)
        root = tempfile.mkdtemp()
        files = {
            "petfinder-adoption-prediction/test/sample_submission.csv": "PetID,AdoptionSpeed\n",
            "petfinder-adoption-prediction/train/train.csv": "PetID,RescuerID,AdoptionSpeed\n",
            "petfinder-pawpularity-score/sample_submission.csv": "Id,Pawpularity\n",
            "petfinder-pawpularity-score/train.csv": "Id,Eyes,Pawpularity\n",
        }
        for rel, text in files.items():
            os.makedirs(os.path.dirname(os.path.join(root, rel)), exist_ok=True)
            with open(os.path.join(root, rel), "w") as f:
                f.write(text)
        ns = {"pd": pd}
        exec(nb.FIND, ns)
        self.assertTrue(ns["find_csv"]("AdoptionSpeed", "RescuerID", root=root).endswith("train/train.csv"))
        self.assertTrue(ns["find_csv"]("Pawpularity", "Eyes", root=root).endswith("pawpularity-score/train.csv"))


if __name__ == "__main__":
    unittest.main()
