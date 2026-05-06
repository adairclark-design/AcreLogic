"""
patch_crop_yields.py
Deterministic patch: reduce yield_lbs_per_100ft and yield_bunches_per_100ft
by 66% (divide by 3) for specified crops in src/data/crops.json.

Schema: data = { "crops": [ { "id": "...", ... }, ... ] }
"""

import json
import os

# --- Configuration ---
CROPS_JSON_PATH = os.path.join(
    os.path.dirname(__file__),
    "..", "src", "data", "crops.json"
)

# Crops to patch: map crop id -> list of yield fields to reduce by 66%
# Add additional entries here without touching the main logic.
YIELD_REDUCTIONS = {
    "radish_french_breakfast": [
        "yield_lbs_per_100ft",
        "yield_bunches_per_100ft",
    ],
    "turnip_hakurei": [
        "yield_lbs_per_100ft",
        "yield_bunches_per_100ft",
    ],
    # --- Extend below if other crops need the same treatment ---
    # "example_crop_id": ["yield_lbs_per_100ft"],
}

DIVISOR = 3  # 66% reduction = divide by 3


def patch_crops(data: dict) -> dict:
    """
    Locate crops by 'id' field in data['crops'] list and apply yield reductions.
    Returns a summary of what was patched and what was not found.
    """
    patched = []
    not_found = list(YIELD_REDUCTIONS.keys())  # start with all; remove as found

    crops_list = data.get("crops", [])
    if not isinstance(crops_list, list):
        raise ValueError("Expected data['crops'] to be a list.")

    for crop in crops_list:
        crop_id = crop.get("id")
        if crop_id not in YIELD_REDUCTIONS:
            continue

        not_found.remove(crop_id)
        fields = YIELD_REDUCTIONS[crop_id]
        changes = {}

        for field in fields:
            if field in crop and crop[field] is not None:
                original = crop[field]
                reduced = round(original / DIVISOR, 2)
                crop[field] = reduced
                changes[field] = {"before": original, "after": reduced}

        if changes:
            patched.append({"crop": crop_id, "changes": changes})

    return {"patched": patched, "not_found": not_found}


def main():
    path = os.path.abspath(CROPS_JSON_PATH)
    print(f"Loading: {path}")

    if not os.path.exists(path):
        raise FileNotFoundError(f"crops.json not found at: {path}")

    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)

    summary = patch_crops(data)

    # Safe atomic write: write to temp then rename to avoid partial writes
    tmp_path = path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")  # POSIX trailing newline
    os.replace(tmp_path, path)

    print("\n✅ Patch complete.")
    for entry in summary["patched"]:
        print(f"\n  [{entry['crop']}]")
        for field, vals in entry["changes"].items():
            print(f"    {field}: {vals['before']} → {vals['after']}")

    if summary["not_found"]:
        print(f"\n⚠️  Crops NOT found in JSON: {summary['not_found']}")


if __name__ == "__main__":
    main()
