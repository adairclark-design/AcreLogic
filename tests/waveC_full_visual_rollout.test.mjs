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

await test('Spatial screens use semantic colors and text or vector controls', () => {
    const routes = [
        'FarmDesignerScreen', 'BlockSetupWizard', 'BlockDetailScreen', 'BedWorkspaceScreen',
        'BedMapScreen', 'BedDesignerSetupScreen', 'VisualBedLayoutScreen', 'FarmCanvasScreen',
        'FarmSatelliteScreen',
    ];
    const files = routes.map(name => 'src/screens/' + name + '.js');
    for (const rel of [...files, 'src/components/ui/Spatial.js']) {
        const code = stripComments(read(rel));
        assert.doesNotMatch(code, /#[a-f\d]{6}(?:[a-f\d]{2})?\b/i, rel);
        assert.doesNotMatch(code, /[\u{1F300}-\u{1FAFF}]/u, rel);
    }
    const css = read('scripts/pwa-inject.js');
    const rule = css.match(/\.mapboxgl-ctrl-group button\s*\{([^}]*)\}/)?.[1] ?? '';
    for (const axis of ['width', 'height']) {
        assert.match(rule, new RegExp('min-' + axis + ':\\s*48px'));
    }
});

await test('All 21 Wave C screens adopt bundled typography, semantic surfaces, and ban LayoutAnimation', () => {
    for (const rel of WAVE_C_SCREENS) {
        const src = read(rel);
        const code = stripComments(src);
        assert.ok(
            src.includes('FontFamily') || src.includes('TypeScale'),
            `${rel} must use FontFamily or TypeScale`
        );
        assert.ok(
            src.includes('Colors.canvas') || src.includes('Colors.surface') ||
            (src.includes('<EntryPage ') && src.includes("from '../components/ui/Entry'") &&
                /page: \{[^}]*backgroundColor: C.canvas/.test(read('src/components/ui/Entry.js'))) ||
            (src.includes('style={m.page}') && src.includes("from '../components/ui/Market'") &&
                /page: \{[^}]*backgroundColor: C.canvas/.test(read('src/components/ui/Market.js'))),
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
    assert.ok(src.includes('input:focus, input:focus-visible, textarea:focus, textarea:focus-visible'), 'Must include input:focus-visible refinement');
    assert.ok(src.includes('outline: none !important;'), 'Must suppress sharp inner input outline');
    assert.ok(src.includes('focus-within:has(> input:focus-visible)'), 'Must preserve accessible outer focus ring');
});

await test('Wave D QA fixes: null farmProfile safe in aiAdvisorService & GlobalNavBar compact at <1180px', () => {
    const ai = read('src/services/aiAdvisorService.js');
    assert.ok(ai.includes('farmProfile?.address ?? null'), 'getStarterQuestions must tolerate null farmProfile');
    const widget = read('src/components/AIAdvisorWidget.js');
    assert.ok(widget.includes('const safeProfile = farmProfile && typeof farmProfile === \'object\' ? farmProfile : {};'));
    const nav = read('src/components/GlobalNavBar.js');
    assert.ok(nav.includes('const isCompact = width < 1180;'), 'GlobalNavBar must use compact mode below 1180px to avoid 960px collisions');
    const fp = read('src/screens/FamilyPlannerScreen.js');
    assert.ok(fp.includes('width < 520'), 'FamilyPlannerScreen header must wrap cleanly on narrow mobile viewports');
});

await test('No missing theme/UI/RN imports across all src/components and src/screens', () => {
    const SYMBOLS = ['Typography', 'Shadows', 'Dimensions', 'Radius', 'Spacing', 'Colors', 'FontFamily', 'TypeScale', 'Elevation', 'DURATION', 'EASING', 'NATIVE_DRIVER', 'animateTiming', 'useReducedMotion', 'BotanicalIcon', 'ActionButton', 'SurfaceCard', 'ResponsiveGrid', 'StepProgressRail', 'ScreenHeader', 'ScreenContainer', 'ConfirmationModal'];
    const walk = (dir) => {
        const out = [];
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) out.push(...walk(p));
            else if (e.name.endsWith('.js') || e.name.endsWith('.jsx')) out.push(p);
        }
        return out;
    };
    const missing = [];
    for (const full of [...walk(path.join(ROOT, 'src/screens')), ...walk(path.join(ROOT, 'src/components'))]) {
        const rel = path.relative(ROOT, full);
        if (rel === 'src/components/ui/index.js') continue;
        const src = fs.readFileSync(full, 'utf8');
        const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
        const imported = new Set();
        for (const m of src.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"][^'"]+['"]/g)) {
            m[1].split(',').forEach(s => { const part = s.trim().split(/\s+as\s+/); imported.add((part[1] || part[0]).trim()); });
        }
        for (const m of src.matchAll(/import\s+([A-Za-z0-9_$]+)(?:\s*,\s*\{([^}]+)\})?\s+from\s+/g)) {
            imported.add(m[1]);
            if (m[2]) m[2].split(',').forEach(s => { const part = s.trim().split(/\s+as\s+/); imported.add((part[1] || part[0]).trim()); });
        }
        for (const sym of SYMBOLS) {
            if (imported.has(sym)) continue;
            if (new RegExp('\\b(const|let|var|function|class|export\\s+(?:const|let|var|function|class))\\s+' + sym + '\\b').test(code)) continue;
            if (new RegExp('(?<![.\\w$])' + sym + '(?=[\\s.(\\[\\/,;})])').test(code)) missing.push(`${rel}: ${sym}`);
        }
    }
    assert.deepEqual(missing, [], `Missing imports found:\n${missing.join('\n')}`);
});

console.log(`\nWave C Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
