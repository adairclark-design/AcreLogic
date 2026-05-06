import json
import os

DB_PATH = 'src/data/crops.json'

def get_jang_configs(crop_name, category):
    name = crop_name.lower()
    cat = category.lower()

    if 'carrot' in name:
        return [{ "model": "JP-1", "roller": "X-24", "front": 11, "rear": 13, "label": "Spacing: 1\"" }]
    elif 'radish' in name or 'daikon' in name or 'salanova' in name:
        return [
            { "model": "JP-1", "roller": "YYJ-24", "front": 11, "rear": 11, "label": "Spacing: 1.5\"" },
            { "model": "JP-1", "roller": "XY-24", "front": 11, "rear": 11, "label": "Spacing: 1.25\"" }
        ]
    elif 'spinach' in name:
        return [{ "model": "JP-1", "roller": "MM-24", "front": 11, "rear": 14, "label": "Spacing: 2\"" }]
    elif 'arugula' in name or 'mustard' in name or 'cress' in name or 'mix' in name:
        return [
            { "model": "JP-1", "roller": "YYJ-24", "front": 14, "rear": 11, "label": "Dense (Salad Mix)" },
            { "model": "JP-1", "roller": "XY-24", "front": 11, "rear": 11, "label": "Spaced (Full Size)" }
        ]
    elif 'beet' in name or 'chard' in name:
        return [{ "model": "JP-1", "roller": "G-12", "front": 11, "rear": 14, "label": "Spacing: 2.5\"" }]
    elif 'turnip' in name or 'rutabaga' in name:
        return [{ "model": "JP-1", "roller": "YYJ-24", "front": 11, "rear": 14, "label": "Spacing: 2\"" }]
    elif 'cilantro' in name or 'dill' in name or 'mache' in name or 'mâche' in name:
        return [{ "model": "JP-1", "roller": "LJ-12", "front": 11, "rear": 14, "label": "Spacing: 2\"" }]
    elif 'scallion' in name or 'onion' in name or 'garlic' in name or 'leek' in name:
        return [{ "model": "JP-1", "roller": "F-24", "front": 11, "rear": 14, "label": "Spacing: 2\"" }]
    else:
        # Generic JP-1 generic fallback
        return [{ "model": "JP-1", "roller": "YYJ-24", "front": 11, "rear": 14, "label": "Generic" }]

def main():
    with open(DB_PATH, 'r') as f:
        data = json.load(f)
    
    crops = data.get('crops', data)
    updated = 0
    
    for crop in crops:
        if 'jang_seeder' in crop:
            old_seeder = crop['jang_seeder']
            del crop['jang_seeder']
            
            if old_seeder and isinstance(old_seeder, dict):
                if old_seeder.get('model') == 'broadcast':
                    crop['jang_seeders'] = [{ "model": "broadcast", "label": "Hand / Spreader" }]
                else:
                    crop['jang_seeders'] = get_jang_configs(crop['name'], crop.get('category', ''))
                updated += 1
            else:
                crop['jang_seeders'] = None

    with open(DB_PATH, 'w') as f:
        json.dump(data, f, indent=2)

    print(f"Successfully migrated {updated} crops to jang_seeders array schema.")

if __name__ == '__main__':
    main()
