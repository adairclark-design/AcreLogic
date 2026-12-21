import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { purchaseGroups } from '../src/utils/planPurchases.js';
import { Colors } from '../src/theme/planColors.js';
import { getRetailPrice } from '../src/services/cropPricing.js';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const crops = [
    { cropId: 'leek_giant_musselburgh', seedType: 'TP', plantsNeeded: 58, germRate: 0.75 },
    { cropId: 'shallots_ambition', seedType: 'TP', plantsNeeded: 32, germRate: 0.92 },
];
const { groups, packets, specialty, total } = purchaseGroups(crops);
assert.deepEqual(groups.map(([name]) => name), ['Start indoors', 'Buy as starts']);
assert.equal(packets, 1);
assert.equal(specialty[0].count, 32);
assert.equal(specialty[0].specs.unit, 'sets');
assert.equal(specialty[0].total.toFixed(2), '191.68');
assert.equal(total.toFixed(2), '195.17');
assert.deepEqual([0.8, 1.2].map(k => (total * k).toFixed(2)), ['156.14', '234.20']);
const [leek, shallot] = crops.map(c => getRetailPrice(c.cropId, 'Allium', '97219'));
assert.equal((13 * leek + 6 * shallot).toFixed(2), '141.75');
assert.equal((19 * leek + 10 * shallot).toFixed(2), '214.25');
assert.equal(purchaseGroups([]).total, 0);
const direct = purchaseGroups([{ cropId: 'fixture', seedType: 'DS', plantsNeeded: 26,
    germRate: 0.8, seeds_per_packet: 30, seed_price_usd: 4 }]);
assert.equal(direct.packets, 2);
assert.equal(direct.total, 8);
assert.equal(direct.groups[0][0], 'Direct sow');
assert.equal(purchaseGroups([crops[1]]).packets, 0);

const files = ['CategorySidebar', 'ActionCalendar', 'PlantingPlan', 'SeedShoppingList', 'YieldForecast',
    'PlanCropCard', 'SharedCropCard', 'ui/PlanLayout', 'ui/PlanToolbar', 'ui/CropPhoto']
    .map(name => 'src/components/' + name + '.js');
files.push('src/screens/FamilyPlannerScreen.js');
for (const file of files) {
    const src = read(file);
    assert.doesNotMatch(src, /#[a-f\d]{3,8}\b|\brgba?\(|\bhsla?\(|\p{Extended_Pictographic}/iu, file);
    assert.doesNotMatch(src, /\bLayoutAnimation\b|\.emoji\b/, file);
    for (const [, key] of src.matchAll(/\b(?:C|Colors)\.(\w+)/g)) {
        assert.ok(Object.hasOwn(Colors, key), file + ' missing color ' + key);
    }
}
for (const name of ['FamilyPlanner', 'GardenSpacePlanner']) {
    assert.match(read('src/screens/' + name + 'Screen.js'), /<PlantingPlan\b/);
}
assert.ok(read('src/components/ui/CropPhoto.js').includes("width: '100%', height: '100%'"));
assert.ok(fs.existsSync(path.join(root, 'assets/acrelogic-mark.png')));
const sw = read('pwa/sw.js');
assert.ok(sw.includes('const cacheKey = isBundledFont ? url.pathname : request'));
assert.ok(sw.includes('caches.match(cacheKey)') && sw.includes('cachePutSafe(event, cacheKey, res)'));
console.log('Planting plan checks passed · purchase quantities, regional estimates, shared reports and visual tokens');
