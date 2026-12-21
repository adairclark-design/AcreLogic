/**
 * Wave C — Full Visual Rollout Verification
 * Confirms all 21 remaining screens adopt bundled typography & semantic
 * parchment/surface tokens, zero LayoutAnimation calls remain in code,
 * SeedShoppingList & YieldForecast measure container width via onLayout,
 * BedMapScreen uses useWindowDimensions, and pwa-inject.js styles input focus.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

const WAVE_C_SCREENS = [
    // Shard 1 — Entry & Gardener
    'src/screens/FarmPlanListScreen.js',
    'src/screens/EditFarmProfileScreen.js',
    'src/screens/PricingScreen.js',
    'src/screens/SuccessScreen.js',
    'src/screens/FamilyPlannerScreen.js',
    'src/screens/GardenSpacePlannerScreen.js',
    'src/screens/BedDesignerSetupScreen.js',
    // Shard 2 — Ops, Journal & Yield
    'src/screens/DashboardScreen.js',
    'src/screens/GardenHealthScreen.js',
    'src/screens/CropCalendarScreen.js',
    'src/screens/SeedOrderScreen.js',
    'src/screens/FieldJournalScreen.js',
    'src/screens/YieldSummaryScreen.js',
    'src/screens/HarvestForecastScreen.js',
    // Shard 3 — Farm Designer & Beds
    'src/screens/FarmDesignerScreen.js',
    'src/screens/BlockSetupWizard.js',
    'src/screens/BlockDetailScreen.js',
    'src/screens/BedWorkspaceScreen.js',
    'src/screens/BedMapScreen.js',
    'src/screens/VisualBedLayoutScreen.js',
    'src/screens/FarmCanvasScreen.js',
];

let passed = 0;
let failed = 0;

async function test(name, fn) {
    try {
        await fn();
        passed++;
        console.log(`  PASS  ${name}`);
    } catch (err) {
        failed++;
        console.error(`  FAIL  ${name}\n        ${err.message}`);
    }
}

console.log('\nWave C — Full Visual Rollout');

await test('All 21 Wave C screens adopt bundled typography, semantic surfaces, and ban LayoutAnimation', () => {
    for (const rel of WAVE_C_SCREENS) {
        const src = read(rel);
        const code = stripComments(src);
        assert.ok(
            src.includes('FontFamily') || src.includes('TypeScale'),
            `${rel} must use FontFamily or TypeScale`
        );
        assert.ok(
            src.includes('Colors.canvas') || src.includes('Colors.surface'),
            `${rel} must use Colors.canvas or Colors.surface`
        );
        assert.equal(
            code.includes('LayoutAnimation'),
            false,
            `${rel} must not use LayoutAnimation`
        );
    }
});

await test('SeedShoppingList and YieldForecast measure actual container width via onLayout', () => {
    for (const rel of ['src/components/SeedShoppingList.js', 'src/components/YieldForecast.js']) {
        const src = read(rel);
        assert.ok(src.includes('onLayout'), `${rel} must measure container width via onLayout`);
        assert.equal(src.includes('useWindowDimensions'), false, `${rel} must not size grids from raw viewport width`);
        assert.equal(src.includes('Dimensions.get'), false, `${rel} must not use Dimensions.get`);
    }
});

await test('BedMapScreen uses useWindowDimensions instead of module-init Dimensions.get', () => {
    const src = read('src/screens/BedMapScreen.js');
    assert.ok(src.includes('useWindowDimensions()'), 'BedMapScreen must call useWindowDimensions()');
    assert.equal(src.includes('Dimensions.get'), false, 'BedMapScreen must not call Dimensions.get');
});

await test('scripts/pwa-inject.js refines input:focus-visible inside rounded wrappers', () => {
    const src = read('scripts/pwa-inject.js');
    assert.ok(src.includes('input:focus-visible, textarea:focus-visible'), 'Must include input:focus-visible refinement');
    assert.ok(src.includes('box-shadow: inset'), 'Must use clean inset focus ring on inputs');
});

console.log(`\nWave C Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
