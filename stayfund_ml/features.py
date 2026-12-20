"""Turn a PetFinder.my Adoption Prediction row into model features.

web/js/model.js does the same steps in the browser. If you change a feature here,
change it there too: tests/model.test.mjs checks both give the same answers.
"""
import math

# Breed ids that mean "mixed" or "domestic" in breed_labels.csv:
# 307 Mixed Breed (dogs), 264-266 Domestic Long/Medium/Short Hair (cats).
MIXED_BREEDS = {0, 264, 265, 266, 307}

# State codes from state_labels.csv for the states with the most listings.
STATE_GROUPS = {41326: "selangor", 41401: "kuala_lumpur", 41327: "penang", 41336: "johor", 41330: "perak"}

FEATURES = [
    "is_cat",
    "age_log",
    "age_baby",          # 3 months or younger
    "age_senior",        # 6 years or older
    "pure_breed",
    "male",
    "group_listing",     # more than one animal in the listing
    "size_small",
    "size_large",
    "fur_long",
    "vaccinated",
    "dewormed",
    "sterilized",
    "health_issue",
    "fee_free",
    "fee_log",
    "photo_log",
    "no_photo",
    "has_video",
    "desc_words_log",
    "state_selangor",
    "state_kuala_lumpur",
    "state_penang",
    "state_johor",
    "state_perak",
]


def word_count(text):
    if not isinstance(text, str):
        return 0
    return len(text.split())


def encode(p):
    """p is a dict with the Adoption Prediction column names (Type, Age, Breed1, ...)."""
    age = max(float(p.get("Age", 0) or 0), 0.0)
    breed1 = int(p.get("Breed1", 0) or 0)
    fee = max(float(p.get("Fee", 0) or 0), 0.0)
    photos = min(max(float(p.get("PhotoAmt", 0) or 0), 0.0), 30.0)
    state = STATE_GROUPS.get(int(p.get("State", 0) or 0), "other")
    words = p["desc_words"] if "desc_words" in p else word_count(p.get("Description"))
    size = int(p.get("MaturitySize", 2) or 2)
    row = {
        "is_cat": 1.0 if int(p.get("Type", 1)) == 2 else 0.0,
        "age_log": math.log1p(age),
        "age_baby": 1.0 if age <= 3 else 0.0,
        "age_senior": 1.0 if age >= 72 else 0.0,
        "pure_breed": 0.0 if breed1 in MIXED_BREEDS else 1.0,
        "male": 1.0 if int(p.get("Gender", 2)) == 1 else 0.0,
        "group_listing": 1.0 if int(p.get("Quantity", 1) or 1) > 1 else 0.0,
        "size_small": 1.0 if size == 1 else 0.0,
        "size_large": 1.0 if size >= 3 else 0.0,
        "fur_long": 1.0 if int(p.get("FurLength", 1) or 1) == 3 else 0.0,
        "vaccinated": 1.0 if int(p.get("Vaccinated", 2)) == 1 else 0.0,
        "dewormed": 1.0 if int(p.get("Dewormed", 2)) == 1 else 0.0,
        "sterilized": 1.0 if int(p.get("Sterilized", 2)) == 1 else 0.0,
        "health_issue": 1.0 if int(p.get("Health", 1) or 1) >= 2 else 0.0,
        "fee_free": 1.0 if fee == 0 else 0.0,
        "fee_log": math.log1p(fee),
        "photo_log": math.log1p(photos),
        "no_photo": 1.0 if photos == 0 else 0.0,
        "has_video": 1.0 if float(p.get("VideoAmt", 0) or 0) > 0 else 0.0,
        "desc_words_log": math.log1p(words),
    }
    for name in ("selangor", "kuala_lumpur", "penang", "johor", "perak"):
        row["state_" + name] = 1.0 if state == name else 0.0
    return [row[f] for f in FEATURES]
