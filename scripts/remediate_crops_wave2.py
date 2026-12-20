#!/usr/bin/env python3
"""
Wave 2 deterministic remediation of src/data/crops.json.
Produces docs/yield_correction_ledger.json recording every single change.
Does NOT touch src/data/crops.json.bak or src/data/crops.json.bak2.
"""
import json
import os
import re
from collections import Counter

REPO = "/Users/adairclark/dev/AcreLogic"
CROPS_PATH = os.path.join(REPO, "src/data/crops.json")
BAK2_PATH = os.path.join(REPO, "src/data/crops.json.bak2")
LEDGER_PATH = os.path.join(REPO, "docs/yield_correction_ledger.json")

with open(CROPS_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)
with open(BAK2_PATH, "r", encoding="utf-8") as f:
    bak2_list = json.load(f)["crops"]
bak2 = {c["id"]: c for c in bak2_list}

crops = data["crops"]
ledger = []

def log_change(cid, field, before, after, evidence, confidence):
    if before == after:
        return
    ledger.append({
        "id": cid,
        "field": field,
        "before": before,
        "after": after,
        "evidence": evidence,
        "confidence": confidence,
    })

def parse_exp_lbs(exp_str):
    if not exp_str:
        return None
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(lb|lbs|pound)", str(exp_str), re.I)
    if not m:
        return None
    lo = float(m.group(1))
    hi = float(m.group(2)) if m.group(2) else lo
    val = (lo + hi) / 2.0
    return int(val) if val.is_integer() else val

FEED_CLASS_MAP = {
    "heavy": "heavy",
    "medium": "medium",
    "light": "light",
    "legume": "legume",
    "Legume": "legume",
    "cover_crop": "cover_crop",
    "herb": "light",
    "flower": "medium",
    "grain": "medium",
    "vegetable": "heavy",
    "fruit": "heavy",
}

def normalize_family_token(tok):
    if not isinstance(tok, str):
        return tok
    s = tok.strip().lower()
    if s in ("cucurbit family", "cucurbits", "cucurbitaceae"):
        return "cucurbit"
    if s in ("solanaceae", "nightshade family", "nightshades"):
        return "nightshade"
    if s in ("brassica family", "brassicas", "brassicaceae"):
        return "brassica"
    if s in ("allium family", "alliums", "amaryllidaceae"):
        return "allium"
    if s in ("legume family", "legumes", "fabaceae"):
        return "legume"
    if s in ("root family", "roots"):
        return "root"
    if s in ("umbellifer", "umbellifers", "apiaceae"):
        return "umbellifer"
    if s in ("chenopod", "chenopods", "amaranthaceae"):
        return "chenopod"
    if s in ("asteraceae", "compositae"):
        return "asteraceae"
    return s

UNINFLATED_CONTROLS = {
    "radish_cherry_belle",
    "radish_easter_egg",
    "radish_white_icicle",
    "radish_sparkler",
}

root_tuber_fixed = 0
feed_fixed = 0
rotation_fixed = 0

for crop in crops:
    cid = crop["id"]
    cat = crop.get("category")

    # 1. Root & Tuber yield remediation
    if cat in ("Root", "Tuber") and cid not in UNINFLATED_CONTROLS:
        old_crop = bak2.get(cid)
        if old_crop is not None and old_crop.get("yield_lbs_per_100ft") is not None:
            new_y = old_crop["yield_lbs_per_100ft"]
            if crop.get("yield_lbs_per_100ft") != new_y:
                log_change(cid, "yield_lbs_per_100ft", crop.get("yield_lbs_per_100ft"), new_y,
                           "restored from src/data/crops.json.bak2", "verified_bak2")
                crop["yield_lbs_per_100ft"] = new_y
                root_tuber_fixed += 1
            if cid in ("radish_french_breakfast", "turnip_hakurei"):
                new_b = old_crop.get("yield_bunches_per_100ft")
                if crop.get("yield_bunches_per_100ft") != new_b:
                    log_change(cid, "yield_bunches_per_100ft", crop.get("yield_bunches_per_100ft"), new_b,
                               "restored from crops.json.bak2 (reversing patch_crop_yields.py /3)", "verified_bak2")
                    crop["yield_bunches_per_100ft"] = new_b
        else:
            exp_lbs = parse_exp_lbs(crop.get("harvest_expectation"))
            cur_y = crop.get("yield_lbs_per_100ft")
            if exp_lbs is not None and cur_y is not None and abs(cur_y / exp_lbs - 12.5) < 0.2:
                log_change(cid, "yield_lbs_per_100ft", cur_y, exp_lbs,
                           f"matched harvest_expectation '{crop.get('harvest_expectation')}' (was ~12.5x)",
                           "verified_harvest_expectation")
                crop["yield_lbs_per_100ft"] = exp_lbs
                root_tuber_fixed += 1
            elif cid == "rutabaga_american_purple_top" and cur_y == 938:
                log_change(cid, "yield_lbs_per_100ft", cur_y, 75,
                           "round(938 / 12.5) = 75 (consistent with sibling rutabaga_laurentian: 80)",
                           "estimated")
                crop["yield_lbs_per_100ft"] = 75
                root_tuber_fixed += 1

    # 2. feed_class normalization to 5-value enum
    fc = crop.get("feed_class")
    if fc in FEED_CLASS_MAP:
        new_fc = FEED_CLASS_MAP[fc]
        if fc != new_fc:
            log_change(cid, "feed_class", fc, new_fc,
                       "normalized to SQLite v2 CHECK enum (heavy/medium/light/legume/cover_crop)",
                       "verified_schema")
            crop["feed_class"] = new_fc
            feed_fixed += 1
    else:
        raise ValueError(f"Unexpected feed_class={fc!r} on crop {cid}")

    # 3. Rotation family normalization
    for rf in ("rotation_cannot_follow", "rotation_prefers_after"):
        arr = crop.get(rf)
        if isinstance(arr, list):
            new_arr = [normalize_family_token(x) for x in arr]
            if new_arr != arr:
                log_change(cid, rf, arr, new_arr,
                           "normalized rotation family tokens to lowercase canonical names",
                           "verified_schema")
                crop[rf] = new_arr
                rotation_fixed += 1

    # 4. Fix serviceberry zero spacing (6 ft shrub spacing = 72 in)
    if cid == "serviceberry" and crop.get("in_row_spacing_in") == 0:
        log_change(cid, "in_row_spacing_in", 0, 72,
                   "Amelanchier shrub standard 6 ft (72 in) spacing", "estimated")
        crop["in_row_spacing_in"] = 72

# Final assertions
valid_fc = {"heavy", "medium", "light", "legume", "cover_crop"}
bad_fc = [(c["id"], c.get("feed_class")) for c in crops if c.get("feed_class") not in valid_fc]
assert not bad_fc, f"Invalid feed_class remaining: {bad_fc}"

os.makedirs(os.path.dirname(LEDGER_PATH), exist_ok=True)
with open(LEDGER_PATH, "w", encoding="utf-8") as f:
    json.dump({
        "catalog_version": "2026.12.2",
        "total_crops": len(crops),
        "summary": {
            "root_tuber_yields_corrected": root_tuber_fixed,
            "feed_class_normalized": feed_fixed,
            "rotation_arrays_normalized": rotation_fixed,
            "total_ledger_entries": len(ledger),
            "by_confidence": dict(Counter(e["confidence"] for e in ledger)),
            "by_field": dict(Counter(e["field"] for e in ledger)),
        },
        "entries": ledger,
    }, f, indent=2)
    f.write("\n")

tmp_path = CROPS_PATH + ".tmp"
with open(tmp_path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)
    f.write("\n")
os.replace(tmp_path, CROPS_PATH)

print(f"DONE: root_tuber_fixed={root_tuber_fixed}, feed_fixed={feed_fixed}, rotation_fixed={rotation_fixed}, total_entries={len(ledger)}")
print("By confidence:", dict(Counter(e["confidence"] for e in ledger)))
print("By field:", dict(Counter(e["field"] for e in ledger)))
print("Feed class distribution:", dict(Counter(c.get("feed_class") for c in crops)))
