import json
import copy

DATA_PATH = "/Users/adairclark/Desktop/AntiGravity/AcreLogic/src/data/crops.json"

with open(DATA_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)

crops = data["crops"]
changes = []

# Update Persian Cucumber
for c in crops:
    if c.get("id") == "cucumber_persian":
        c["name"] = "Persian Cucumber"
        c["variety"] = "Primary"
        changes.append("Updated Persian Cucumber")

# Clone a cucumber for Muncher and National Pickling
base_cucumber = next((c for c in crops if c.get("id") == "cucumber_marketmore"), None)
if base_cucumber:
    muncher = copy.deepcopy(base_cucumber)
    muncher["id"] = "cucumber_muncher"
    muncher["name"] = "Cucumber"
    muncher["variety"] = "Muncher"
    muncher["notes"] = "Smooth, tender-skinned burpless slicing cucumber. Also great for pickling when small."
    muncher["harvest_expectation"] = "90 lbs per 100ft"

    national_pickling = copy.deepcopy(base_cucumber)
    national_pickling["id"] = "cucumber_national_pickling"
    national_pickling["name"] = "Pickling Cucumber"
    national_pickling["variety"] = "National Pickling"
    national_pickling["notes"] = "Classic, high-yielding pickling cucumber. Crisp and blocky."
    national_pickling["harvest_expectation"] = "80 lbs per 100ft"

    crops.extend([muncher, national_pickling])
    changes.append("Added Muncher and National Pickling cucumbers")

data["crops"] = crops

with open(DATA_PATH, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)

for c in changes:
    print(f"✅ {c}")
