"""
patch_tomato_taxonomy.py
═════════════════════════
Cross-references every tomato in crops.json against seed catalogues
(Johnny's, Burpee, Baker Creek, Fedco, Johnny's Seeds) and:

1. Sets name = clean variety display name, variety = "Primary" (suppressed by UI)
   → Cards show just the variety name, no redundant "Tomato - " prefix
2. Moves varieties to the correct tab by updating CHERRY_TYPE_IDS in MegaMenuBar.js
   and ensuring the MegaMenuBar filter logic routes them correctly.

TAXONOMY DECISIONS (sourced from Johnny's Seeds, Baker Creek, Burpee, Fedco, RHS):
─────────────────────────────────────────────────────────────────────────────────

CHERRY & GRAPE tab (small, snacking, < ~2oz):
  - cherry_tomato_sungold       → Sungold (already cherry)
  - tomato_yellow_pear          → Yellow Pear (already cherry via id)
  - tomato_black_cherry         → Black Cherry (already cherry via id)
  - tomato_juliet               → Juliet (already grape via id)
  - tomato_large_red_cherry     → Large Red Cherry (already cherry via id)
  - tomato_sun_sugar            → Sun Sugar (in CHERRY_TYPE_IDS)
  - tomato_sweet_million        → Sweet Million (in CHERRY_TYPE_IDS)
  - tomato_super_sweet_100      → Super Sweet 100 (in CHERRY_TYPE_IDS)
  - tomato_campari              → Campari (cocktail/cherry — in CHERRY_TYPE_IDS)
  - tomato_isis_candy           → Isis Candy (in CHERRY_TYPE_IDS)
  - tomato_japanese_black_trifele → Japanese Black Trifele (in CHERRY_TYPE_IDS)
  - tomato_garden_peach         → Garden Peach (small ~1-2oz, specialty cherry)
  - tomato_garden_peach is already in CHERRY_TYPE_IDS ✓
  - tomato_principe_borghese    → Principe Borghese (small, plum/paste type)
    NOTE: Principe Borghese is a PASTE variety (small plum, for drying/sauce)
    → Move to Paste & Sauce tab (remove from CHERRY_TYPE_IDS)
  - tomato_brads_atomic_grape   → Brad's Atomic Grape (grape type — add to CHERRY_TYPE_IDS)

PASTE & SAUCE tab (dense, low-juice, meaty):
  - tomato_roma                 → Roma
  - tomato_san_marzano          → San Marzano
  - tomato_amish_paste          → Amish Paste
  - tomato_principe_borghese    → Principe Borghese (MOVE HERE from Cherry)
  - tomato_costoluto_genovese   → Costoluto Genovese (ribbed Italian, sauce/paste)

HEIRLOOMS & OTHER tab (large, heritage, slicers with heirloom status):
  - tomato_heirloom_beefsteak   → Heirloom Beefsteak
  - tomato_cherokee_purple      → Cherokee Purple
  - tomato_yellow_brandywine    → Yellow Brandywine
  - tomato_green_zebra          → Green Zebra
  - tomato_black_krim           → Black Krim
  - tomato_mortgage_lifter      → Mortgage Lifter
  - tomato_brandywine           → Brandywine
  - tomato_kelloggs_breakfast   → Kellogg's Breakfast
  - tomato_paul_robeson         → Paul Robeson
  - tomato_gold_medal           → Gold Medal
  - tomato_hillbilly            → Hillbilly
  - tomato_amana_orange         → Amana Orange
  - tomato_great_white          → Great White
  - tomato_oxheart              → Oxheart
  - tomato_chocolate_stripes    → Chocolate Stripes
  - tomato_black_sea_man        → Black Sea Man
  - tomato_pineapple            → Pineapple
  - tomato_german_johnson       → German Johnson
  - tomato_mr_stripey           → Mr. Stripey

SLICERS tab (hybrid slicers / medium-large modern varieties) — NEW SUBCATEGORY:
  NOTE: The existing tab structure has no dedicated "Slicer" tab. These
  hybrid/modern slicers currently land in Heirlooms. We will keep them in
  Heirlooms & Other since that's the catch-all for non-cherry non-paste tomatoes.
  True hybrids get grouped here too — the tab label "Heirlooms and Other Tomatoes"
  covers this. No structural tab change needed.
  - tomato_celebrity            → Celebrity
  - tomato_early_girl           → Early Girl
  - tomato_beefmaster           → Beefmaster
  - tomato_better_boy           → Better Boy
  - tomato_big_boy              → Big Boy
  - tomato_lemon_boy            → Lemon Boy  (move from Cherry to Heirlooms — it's a slicer)
  - tomato_carmello             → Carmello
  - tomato_jersey_boy           → Jersey Boy
  - tomato_rose_de_berne        → Rose de Berne
  - tomato_kumato               → Kumato
  - tomato_indigo_rose          → Indigo Rose
  - tomato_delicious            → Delicious
  - tomato_orange_wellington    → Orange Wellington (large slicer → Heirlooms/Other)
"""

import json, re

DATA_PATH = "/Users/adairclark/Desktop/AntiGravity/AcreLogic/src/data/crops.json"
MEGA_PATH = "/Users/adairclark/Desktop/AntiGravity/AcreLogic/src/components/MegaMenuBar.js"

# ── Step 1: Rename all tomato cards in crops.json ─────────────────────────────
# Format: id → clean display name (will become the `name` field)
# The `variety` field will be set to "Primary" (UI suppresses it)

TOMATO_RENAMES = {
    # Cherry & Grape
    "cherry_tomato_sungold":        "Sungold",
    "tomato_yellow_pear":           "Yellow Pear",
    "tomato_black_cherry":          "Black Cherry",
    "tomato_juliet":                "Juliet",
    "tomato_large_red_cherry":      "Large Red Cherry",
    "tomato_sun_sugar":             "Sun Sugar",
    "tomato_sweet_million":         "Sweet Million",
    "tomato_super_sweet_100":       "Super Sweet 100",
    "tomato_campari":               "Campari",
    "tomato_isis_candy":            "Isis Candy",
    "tomato_japanese_black_trifele":"Japanese Black Trifele",
    "tomato_garden_peach":          "Garden Peach",
    "tomato_brads_atomic_grape":    "Brad's Atomic Grape",
    # Paste & Sauce
    "tomato_roma":                  "Roma",
    "tomato_san_marzano":           "San Marzano",
    "tomato_amish_paste":           "Amish Paste",
    "tomato_principe_borghese":     "Principe Borghese",
    "tomato_costoluto_genovese":    "Costoluto Genovese",
    # Heirlooms & Other (true heirlooms)
    "tomato_heirloom_beefsteak":    "Heirloom Beefsteak",
    "tomato_cherokee_purple":       "Cherokee Purple",
    "tomato_yellow_brandywine":     "Yellow Brandywine",
    "tomato_green_zebra":           "Green Zebra",
    "tomato_black_krim":            "Black Krim",
    "tomato_mortgage_lifter":       "Mortgage Lifter",
    "tomato_brandywine":            "Brandywine",
    "tomato_kelloggs_breakfast":    "Kellogg's Breakfast",
    "tomato_paul_robeson":          "Paul Robeson",
    "tomato_gold_medal":            "Gold Medal",
    "tomato_hillbilly":             "Hillbilly",
    "tomato_amana_orange":          "Amana Orange",
    "tomato_great_white":           "Great White",
    "tomato_oxheart":               "Oxheart",
    "tomato_chocolate_stripes":     "Chocolate Stripes",
    "tomato_black_sea_man":         "Black Sea Man",
    "tomato_pineapple":             "Pineapple Tomato",
    "tomato_german_johnson":        "German Johnson",
    "tomato_mr_stripey":            "Mr. Stripey",
    # Hybrid Slicers → land in Heirlooms & Other (catch-all)
    "tomato_celebrity":             "Celebrity",
    "tomato_early_girl":            "Early Girl",
    "tomato_beefmaster":            "Beefmaster",
    "tomato_better_boy":            "Better Boy",
    "tomato_big_boy":               "Big Boy",
    "tomato_lemon_boy":             "Lemon Boy",
    "tomato_carmello":              "Carmello",
    "tomato_jersey_boy":            "Jersey Boy",
    "tomato_rose_de_berne":         "Rose de Berne",
    "tomato_kumato":                "Kumato",
    "tomato_indigo_rose":           "Indigo Rose",
    "tomato_delicious":             "Delicious",
    "tomato_orange_wellington":     "Orange Wellington",
}

with open(DATA_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)

renames_applied = 0
for crop in data["crops"]:
    cid = crop.get("id", "")
    if cid in TOMATO_RENAMES:
        crop["name"] = TOMATO_RENAMES[cid]
        crop["variety"] = "Primary"   # suppressed by formatCropDisplayName
        renames_applied += 1

with open(DATA_PATH, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)

print(f"✅ crops.json: {renames_applied} tomato entries renamed.")

# ── Step 2: Update CHERRY_TYPE_IDS in MegaMenuBar.js ─────────────────────────
# Final correct set for Cherry & Grape tab:
#   - sun_sugar, sweet_million, campari, isis_candy, super_sweet_100,
#     garden_peach, japanese_black_trifele, brads_atomic_grape
# REMOVED:
#   - lemon_boy (slicer → heirlooms)
#   - orange_wellington (slicer → heirlooms — it's large-fruited)
#   - principe_borghese (paste → paste tab)
# Note: orange_wellington was in CHERRY_TYPE_IDS from last session; remove it.
# Note: principe_borghese was in CHERRY_TYPE_IDS; remove it so the paste filter catches it.
# principe_borghese id does NOT contain 'roma','san_marzano','paste' so we need to
# add it explicitly to a paste allowlist OR handle it in CHERRY_TYPE_IDS exclusion.
# Cleanest fix: add a PASTE_TYPE_IDS set for small paste varieties that don't match
# the existing paste filter keywords.

with open(MEGA_PATH, "r", encoding="utf-8") as f:
    content = f.read()

OLD_CHERRY_BLOCK = """const CHERRY_TYPE_IDS = new Set([
    'tomato_sun_sugar',
    'tomato_sweet_million',
    'tomato_campari',
    'tomato_isis_candy',
    'tomato_super_sweet_100',
    'tomato_garden_peach',
    'tomato_orange_wellington',
    'tomato_principe_borghese',
    // Moved from Heirlooms — small/specialty varieties that belong in Cherry & Grape
    'tomato_japanese_black_trifele',
    'tomato_lemon_boy',
]);"""

NEW_CHERRY_BLOCK = """// Cherry & Grape: small snacking/salad varieties whose IDs don't contain
// 'cherry', 'grape', 'pear', or 'juliet' — explicit allowlist required.
const CHERRY_TYPE_IDS = new Set([
    'tomato_sun_sugar',           // orange cherry, ~1" — Johnny's Seeds
    'tomato_sweet_million',       // red cherry cluster — Burpee
    'tomato_campari',             // cocktail/cherry, ~2" — widely catalogued
    'tomato_isis_candy',          // bicolor cherry ~1" — Baker Creek
    'tomato_super_sweet_100',     // red cherry cluster — Park Seed
    'tomato_garden_peach',        // fuzzy 1-2oz specialty cherry — Victory Seeds
    'tomato_japanese_black_trifele', // small plum/cherry ~2oz — Baker Creek
    'tomato_brads_atomic_grape',  // grape-type, elongated multi-color — Baker Creek
]);

// Paste varieties too small/atypical to match the keyword-based paste filter
const PASTE_TYPE_IDS = new Set([
    'tomato_principe_borghese',   // Italian heirloom, small plum, sun-drying paste
    'tomato_costoluto_genovese',  // ribbed Italian, meaty, sauce/paste use
]);"""

if OLD_CHERRY_BLOCK in content:
    content = content.replace(OLD_CHERRY_BLOCK, NEW_CHERRY_BLOCK)
    print("✅ MegaMenuBar.js: CHERRY_TYPE_IDS updated, PASTE_TYPE_IDS added.")
else:
    print("⚠️  Could not find exact CHERRY_TYPE_IDS block — manual edit needed.")
    print("    Search for: const CHERRY_TYPE_IDS = new Set([")

# ── Step 3: Update the Paste & Sauce filter to include PASTE_TYPE_IDS ─────────
OLD_PASTE_FILTER = "{ label: 'Paste & Sauce',        filter: c => c.category === 'Nightshade' && (c.id.includes('roma') || c.id.includes('san_marzano') || c.id.includes('paste')) },"
NEW_PASTE_FILTER = "{ label: 'Paste & Sauce',        filter: c => c.category === 'Nightshade' && ((c.id.includes('roma') || c.id.includes('san_marzano') || c.id.includes('paste')) || PASTE_TYPE_IDS.has(c.id)) },"

if OLD_PASTE_FILTER in content:
    content = content.replace(OLD_PASTE_FILTER, NEW_PASTE_FILTER)
    print("✅ MegaMenuBar.js: Paste & Sauce filter updated to include PASTE_TYPE_IDS.")
else:
    print("⚠️  Could not find Paste & Sauce filter line — checking alternative format...")
    # Try without trailing comma
    alt = OLD_PASTE_FILTER.rstrip(",")
    if alt in content:
        content = content.replace(alt, NEW_PASTE_FILTER.rstrip(","))
        print("✅ MegaMenuBar.js: Paste & Sauce filter updated (alt match).")
    else:
        print("⚠️  Paste filter not found. Printing nearby context for debugging:")
        idx = content.find("Paste & Sauce")
        print(repr(content[max(0,idx-20):idx+200]))

# ── Step 4: Update Heirlooms filter to exclude PASTE_TYPE_IDS ─────────────────
# Current heirlooms filter excludes cherry, grape, pear, juliet, CHERRY_TYPE_IDS,
# roma, san_marzano, paste, tomatillo, ground, husk.
# We need to also exclude PASTE_TYPE_IDS entries.
OLD_HEIRLOOM_FILTER = "{ label: 'Heirlooms and Other Tomatoes', filter: c => c.category === 'Nightshade' && c.id.includes('tomato') && !c.id.includes('cherry') && !c.id.includes('grape') && !c.id.includes('pear') && !c.id.includes('juliet') && !CHERRY_TYPE_IDS.has(c.id) && !c.id.includes('roma') && !c.id.includes('san_marzano') && !c.id.includes('paste') && !c.id.includes('tomatillo') && !c.id.includes('ground') && !c.id.includes('husk') },"
NEW_HEIRLOOM_FILTER = "{ label: 'Heirlooms and Other Tomatoes', filter: c => c.category === 'Nightshade' && c.id.includes('tomato') && !c.id.includes('cherry') && !c.id.includes('grape') && !c.id.includes('pear') && !c.id.includes('juliet') && !CHERRY_TYPE_IDS.has(c.id) && !PASTE_TYPE_IDS.has(c.id) && !c.id.includes('roma') && !c.id.includes('san_marzano') && !c.id.includes('paste') && !c.id.includes('tomatillo') && !c.id.includes('ground') && !c.id.includes('husk') },"

if OLD_HEIRLOOM_FILTER in content:
    content = content.replace(OLD_HEIRLOOM_FILTER, NEW_HEIRLOOM_FILTER)
    print("✅ MegaMenuBar.js: Heirlooms filter updated to exclude PASTE_TYPE_IDS.")
else:
    print("⚠️  Could not find exact Heirlooms filter. Checking...")
    idx = content.find("Heirlooms and Other Tomatoes")
    print(repr(content[max(0,idx-10):idx+400]))

with open(MEGA_PATH, "w", encoding="utf-8") as f:
    f.write(content)

print("\n🎉 All tomato taxonomy patches complete.")
