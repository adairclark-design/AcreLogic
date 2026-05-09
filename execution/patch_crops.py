"""
patch_crops.py
Deterministic patch script for crops.json.
Applies the following mutations:
 1. Fix variety name: cauliflower_snowball → "Snowball" (remove "/ Cheddar")
 2. Fix variety name: cherry_tomato_sungold → "Sungold" (remove "/ Sweet 100")
 3. Delete: chinese_cabbage
 4. Delete: bok_choy (Primary)
 5. Delete: bok_choy_joi_choi (Joi Choi / Bok Choy)
 6. Add: 2 new Brussels Sprouts varieties
 7. Add: 3 new Fingerling Potato varieties
"""

import json, copy, sys

DATA_PATH = "/Users/adairclark/Desktop/AntiGravity/AcreLogic/src/data/crops.json"

with open(DATA_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)

crops = data["crops"]
before_count = len(crops)
changes = []

# ── 1. Fix Snowball variety name ──────────────────────────────────────────────
for c in crops:
    if c.get("id") == "cauliflower_snowball" or (
        c.get("name") == "Cauliflower" and c.get("variety") == "Snowball / Cheddar"
    ):
        c["variety"] = "Snowball"
        changes.append(f"Fixed variety: {c['id']} → 'Snowball'")

# ── 2. Fix Sungold variety name ───────────────────────────────────────────────
for c in crops:
    if c.get("id") == "cherry_tomato_sungold":
        c["variety"] = "Sungold"
        changes.append(f"Fixed variety: {c['id']} → 'Sungold'")

# ── 3-5. Delete specific crop IDs ─────────────────────────────────────────────
DELETE_IDS = {"chinese_cabbage", "bok_choy", "bok_choy_joi_choi"}
crops_filtered = [c for c in crops if c.get("id") not in DELETE_IDS]
for did in DELETE_IDS:
    if any(c["id"] == did for c in crops):
        changes.append(f"Deleted crop: {did}")
crops = crops_filtered

# ── 6. Add 2 new Brussels Sprouts varieties ───────────────────────────────────
# Find the original brussels_sprouts entry to clone its agronomic profile
base_brussels = next((c for c in crops if c.get("id") == "brussels_sprouts"), None)
if base_brussels:
    new_brussels = [
        {**copy.deepcopy(base_brussels),
         "id": "brussels_sprouts_long_island",
         "variety": "Long Island Improved",
         "image_url": "brussels_sprouts_long_island",
         "notes": "Classic heirloom variety. Compact 18-24 inch plants, very uniform firm sprouts. Widely grown for over 100 years."},
        {**copy.deepcopy(base_brussels),
         "id": "brussels_sprouts_diablo",
         "variety": "Diablo",
         "image_url": "brussels_sprouts_diablo",
         "notes": "High-yielding hybrid with excellent disease resistance. Uniform, smooth, tight sprouts. Great for cool climates."},
    ]
    crops.extend(new_brussels)
    changes.append("Added Brussels Sprouts: Long Island Improved, Diablo")

# ── 7. Add 3 new Fingerling Potato varieties ──────────────────────────────────
base_potato = next((c for c in crops if c.get("id") == "potato_fingerling"), None)
if base_potato:
    new_potatoes = [
        {**copy.deepcopy(base_potato),
         "id": "potato_fingerling_la_ratte",
         "variety": "La Ratte Fingerling",
         "image_url": "potato_fingerling_la_ratte",
         "notes": "French heirloom. Small, elongated, nutty and buttery flavored. Waxy texture. Considered one of the finest fingerlings."},
        {**copy.deepcopy(base_potato),
         "id": "potato_fingerling_rose_finn",
         "variety": "Rose Finn Apple Fingerling",
         "image_url": "potato_fingerling_rose_finn",
         "notes": "Pink-skinned, yellow-fleshed fingerling. Dense, waxy texture. Excellent flavor roasted or in salads. Long storage life."},
        {**copy.deepcopy(base_potato),
         "id": "potato_fingerling_purple_peruvian",
         "variety": "Purple Peruvian Fingerling",
         "image_url": "potato_fingerling_purple_peruvian",
         "notes": "Deep purple skin and flesh. Nutty, earthy flavor. High in antioxidants. Striking visual in dishes. Heirloom variety from the Andes."},
    ]
    crops.extend(new_potatoes)
    changes.append("Added Fingerling Potatoes: La Ratte, Rose Finn Apple, Purple Peruvian")

data["crops"] = crops
after_count = len(data["crops"])

with open(DATA_PATH, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)

print(f"✅ crops.json patched successfully.")
print(f"   Before: {before_count} crops | After: {after_count} crops | Delta: {after_count - before_count:+d}")
print("   Changes:")
for ch in changes:
    print(f"   • {ch}")
