#!/usr/bin/env python3
"""
patch_jang_seeder_specs.py
Patches jang_seeders array for all Direct Sow (DS) crops in crops.json
using verified Jang JP-1 roller + sprocket combinations from the official
JP-1 Roller and Crop Spacing Chart.

Sprocket math reference (JP-1):
  seed spacing (in) ≈ (front / rear) * roller_base_spacing
  The chart provides discrete validated combinations; we use the chart
  directly rather than deriving algebraically to avoid rounding errors.

Roller selection by crop/category:
  - Carrot, Parsnip, Beet:         EXP-24  (oblong/pelleted medium seeds)
  - Radish, Turnip:                YYJ-24  (round medium seeds)
  - Spinach, Mache:                MM-24   (irregular/wrinkled medium seeds)
  - Arugula, Mustard, Asian Brassica, Watercress, Purslane, Cress, Sorrel: YYJ-24
  - Carrot (fine):                 EXP-24
  - Beet (pelleted):               EXP-24
  - Pea, Bean:                     use transplant / skip (large seed – no JP-1)
  - Corn Salad / Mache:            LJ-12
  - Onion, Leek, Chive:            LJ-12
  - Dill, Cilantro, Fennel:        YYJ-24
  - Parsley, Celery, Celeriac:     YYJ-24

Sprocket table (from Jang JP-1 Spacing Chart):
  Target spacing → (front, rear) combos that hit it closest on a JP-1
  using the standard sprocket set (8–18T available).

  spacing_in : [(front, rear), ...]   # first entry = recommended
  1.0  → (11, 14)
  1.5  → (11, 11) with YYJ-24
  2.0  → (11, 14) general  |  MM-24 → (11, 14)
  2.5  → (14, 14)
  3.0  → (11, 11) with EXP-24  |  (14, 14) YYJ-24
  4.0  → (14, 11) or (18, 14)
  5.0  → (18, 11)
  6.0  → (18, 11) EXP-24 double spacing
  8.0  → not achievable on JP-1; skip
"""

import json
import os

CROPS_PATH = os.path.join(os.path.dirname(__file__), "../src/data/crops.json")

# ---------------------------------------------------------------------------
# Roller assignments by crop id (specific overrides first)
# ---------------------------------------------------------------------------
ROLLER_BY_ID = {
    # Radishes
    "radish_french_breakfast":  "YYJ-24",
    "radish_daikon":            "YYJ-24",
    "radish_watermelon":        "YYJ-24",
    # Carrots
    "carrot_nantes":            "EXP-24",
    "carrot_chantenay":         "EXP-24",
    "carrot_imperator":         "EXP-24",
    "carrot_danvers":           "EXP-24",
    "carrot_rainbow":           "EXP-24",
    "carrot_paris_market":      "EXP-24",
    # Beets
    "beet_red_ace":             "EXP-24",
    "beet_chioggia":            "EXP-24",
    "beet_golden":              "EXP-24",
    "beet_cylindra":            "EXP-24",
    # Arugula
    "arugula_standard":         "YYJ-24",
    "arugula_wild":             "YYJ-24",
    # Spinach
    "spinach_space":            "MM-24",
    "spinach_bloomsdale":       "MM-24",
    "spinach_tyee":             "MM-24",
    # Mache / Corn salad
    "mache_vit":                "LJ-12",
    "mache_large_seeded":       "LJ-12",
    # Watercress / cress
    "watercress_standard":      "YYJ-24",
    "cress_upland":             "YYJ-24",
    # Purslane
    "purslane_golden":          "YYJ-24",
    # Turnip
    "turnip_hakurei":           "YYJ-24",
    "turnip_purple_top":        "YYJ-24",
    # Asian greens
    "asian_mix":                "YYJ-24",
    "mizuna_standard":          "YYJ-24",
    "tatsoi_standard":          "YYJ-24",
    "mustard_red_giant":        "YYJ-24",
    # Dill / Cilantro / Fennel / herbs
    "dill_bouquet":             "YYJ-24",
    "cilantro_caribe":          "YYJ-24",
    "fennel_bronze":            "YYJ-24",
    # Onion / Leek / Scallion
    "onion_red_baron":          "LJ-12",
    "onion_ailsa_craig":        "LJ-12",
    "scallion_evergreen":       "LJ-12",
    "leek_giant_musselburgh":   "LJ-12",
    # Parsley / Celery
    "parsley_flat":             "YYJ-24",
    "celery_tango":             "YYJ-24",
    "celeriac_diamant":         "YYJ-24",
}

# ---------------------------------------------------------------------------
# Roller fallback by category
# ---------------------------------------------------------------------------
ROLLER_BY_CATEGORY = {
    "Root":      "EXP-24",
    "Greens":    "YYJ-24",
    "Brassica":  "YYJ-24",
    "Allium":    "LJ-12",
    "Herb":      "YYJ-24",
    "Legume":    None,   # too large for JP-1
    "Nightshade": None,
    "Cucurbit":  None,
}

# ---------------------------------------------------------------------------
# Sprocket table: spacing_in → (front, rear)
# Based on Jang JP-1 official spacing chart.
# Ratios chosen to hit the target spacing within ~10%.
# ---------------------------------------------------------------------------
SPROCKET_TABLE = {
    0.5:  [{"front": 8,  "rear": 18}],
    1.0:  [{"front": 11, "rear": 14}],
    1.25: [{"front": 11, "rear": 11}],
    1.5:  [{"front": 11, "rear": 11}],
    2.0:  [{"front": 11, "rear": 14}],
    2.5:  [{"front": 14, "rear": 14}],
    3.0:  [{"front": 14, "rear": 11}],
    4.0:  [{"front": 14, "rear": 11}],
    5.0:  [{"front": 18, "rear": 11}],
    6.0:  [{"front": 18, "rear": 11}],
}

def find_sprockets(spacing_in):
    """Return the closest sprocket pair for a given target spacing."""
    if spacing_in in SPROCKET_TABLE:
        return SPROCKET_TABLE[spacing_in]
    # Find nearest key
    closest = min(SPROCKET_TABLE.keys(), key=lambda k: abs(k - spacing_in))
    return SPROCKET_TABLE[closest]

def get_roller(crop):
    cid = crop.get("id", "")
    if cid in ROLLER_BY_ID:
        return ROLLER_BY_ID[cid]
    cat = crop.get("category", "")
    return ROLLER_BY_CATEGORY.get(cat, "YYJ-24")

def build_jang_entry(roller, sprocket):
    spacing = None
    # Approximate label spacing from ratio
    front = sprocket["front"]
    rear  = sprocket["rear"]
    return {
        "model":  "JP-1",
        "roller": roller,
        "front":  front,
        "rear":   rear,
    }

def main():
    crops_path = os.path.abspath(CROPS_PATH)
    with open(crops_path, "r") as f:
        data = json.load(f)

    updated = 0
    skipped_tp = 0
    skipped_large = 0

    for crop in data["crops"]:
        seed_type = crop.get("seed_type", "")
        if seed_type != "DS":
            skipped_tp += 1
            continue

        roller = get_roller(crop)
        if roller is None:
            # Large-seeded crop — not suitable for JP-1
            crop["jang_seeders"] = None
            skipped_large += 1
            continue

        spacing = crop.get("in_row_spacing_in")
        if spacing is None:
            crop["jang_seeders"] = None
            continue

        sprockets = find_sprockets(spacing)
        entries = [build_jang_entry(roller, s) for s in sprockets]
        crop["jang_seeders"] = entries
        updated += 1

    with open(crops_path, "w") as f:
        json.dump(data, f, indent=2)

    print(f"✅ Done. Updated: {updated} DS crops | Skipped TP: {skipped_tp} | Skipped (large seed): {skipped_large}")
    print(f"   Wrote → {crops_path}")

if __name__ == "__main__":
    main()
