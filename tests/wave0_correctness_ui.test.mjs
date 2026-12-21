/**
 * Wave 0 — Correctness & UI Regression Contracts
 * Verifies all P0/P1 visual-upgrade-v1 prerequisite fixes landed cleanly.
 */
import { Colors } from '../src/theme/colors.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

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

console.log('\nWave 0 — Correctness & Regression Contracts');

await test('BedMapScreen removes candidates[0] substitution, fixes stale drop closure, and persists beds', () => {
    const src = read('src/screens/BedMapScreen.js');
    assert.equal(src.includes('?? candidates[0]'), false, 'BedMap must never silently substitute another crop');
    assert.ok(src.includes('forceIncludeCropId: cropToPlant.id'), 'BedMap must pass forceIncludeCropId');
    assert.ok(src.includes('persistBedMap'), 'BedMap must persist block/workspace beds');
    assert.ok(src.includes('handleBedPress = useCallback(async (bedNum, cropOverride = null)'), 'BedMap handleBedPress must accept cropOverride to avoid stale drop state');
});

await test('ModeSelectScreen guards partial drafts with 3-choice Modal and preserves data on Cancel', () => {
    const src = read('src/screens/ModeSelectScreen.js');
    assert.ok(src.includes('hasSavedFamilyDraft'), 'Must check saved or partial drafts');
    assert.ok(src.includes('acrelogic_family_planner_gardenProfile'), 'Must check gardenProfile draft');
    assert.ok(src.includes('acrelogic_family_planner_selectedIds'), 'Must check selectedIds draft');
    assert.ok(src.includes('acrelogic_family_planner_familySize'), 'Must check familySize draft');
    assert.ok(src.includes('Keep Existing') && src.includes('Start Fresh') && src.includes('Cancel'));
    assert.ok(src.includes('onRequestClose={handleCancelModal}'), 'Hardware back must cancel safely');
    assert.ok(src.includes('freshStart: Date.now()'), 'Start Fresh must send freshStart token');
});

await test('FamilyPlannerScreen handles freshStart reset, Infinity limit, and default food filter without dropping saved flowers', () => {
    const src = read('src/screens/FamilyPlannerScreen.js');
    assert.ok(src.includes('route?.params?.freshStart'), 'Must watch freshStart route param');
    assert.ok(src.includes('Number.isFinite(limits.maxCropsSelected)'), 'Must never render /Infinity crops');
    assert.ok(src.includes('isFlowerFilterActive || c.category !== \'Flower\' || selectedIds.has(c.id)'), 'Must exclude flowers by default unless filtered or already selected');
});

await test('BedWorkspaceScreen destructures onLongPress and fixes filter chip contrast on pale mint', () => {
    const src = read('src/screens/BedWorkspaceScreen.js');
    assert.ok(src.includes('const BedRow = ({ bedNumber, successions, onPress, onLongPress,'), 'BedRow must destructure onLongPress');
    const styleIdx = src.indexOf('filterSection:');
    const styleSlice = src.slice(styleIdx, styleIdx + 1200);
    assert.equal(styleSlice.includes("color: 'rgba(255,255,255,"), false, 'Filter chips on #F1F8F1 must not use white text');
    assert.equal(styleSlice.includes('color: Colors.cream'), false, 'Active filter chip label on #E1EFE0 must not use cream text');
});

await test('SuccessScreen, SharedCropCard, FarmSatelliteScreen, and QuickShopModal fixes', () => {
    const ss = read('src/screens/SuccessScreen.js');
    assert.ok(ss.includes('BETA_MODE && getActiveTier() === TIER.PREMIUM'));
    assert.match(ss, /betaAccess\s*\? '[^']*unlimited acreage/i);
    assert.doesNotMatch(ss, /You're Upgraded|route\.params|setActiveTier\(/i);
    assert.match(ss, /Payment unconfirmed/);

    const scc = read('src/components/SharedCropCard.js');
    assert.equal(scc.includes('❌️ Cool'), false, 'Must not render red X emoji for cool season');
    assert.match(scc, /crop.season === 'cool'[\s\S]*?<BotanicalIcon name="wind"[\s\S]*?>Cool<\/Text>/);

    const sat = read('src/screens/FarmSatelliteScreen.js');
    for (const [, name] of sat.matchAll(/\bColors\.(\w+)/g)) {
        assert.ok(Object.hasOwn(Colors, name), 'Undefined satellite color ' + name);
    }
    assert.equal(sat.includes("color: 'rgba(255,255,255,0.45)', fontSize: 10"), false);
    assert.equal(sat.includes("drawZIndexLink: { fontSize: 11, color: '#81C784'"), false);

    const qs = read('src/components/QuickShopModal.js');
    assert.ok(qs.includes("'noopener,noreferrer'"), 'window.open must set noopener,noreferrer');
    assert.ok(qs.includes('disclaimerText:'), 'QuickShopModal must define styles.disclaimerText');
});

await test('FarmDesignerScreen removes dead Reset/FAB and adds empty-state CTAs', () => {
    const fd = read('src/screens/FarmDesignerScreen.js');
    assert.equal(fd.includes('⟲ Reset'), false, 'Dead Reset button must be removed');
    assert.equal(fd.includes('🛠 Tools'), false, 'Dead Tools FAB must be removed');
    assert.ok(fd.includes('emptyActionsRow'), 'Empty state must include inline CTAs');
});

await test('YieldSummaryScreen, YieldForecast, and SeedOrderScreen UI correctness', () => {
    const ys = read('src/screens/YieldSummaryScreen.js');
    assert.ok(ys.includes('<ActionMenu title="Export farm data"') && ys.includes('variant="plan" icon="download"'), 'Export menu must use the primary plan action');
    for (const action of ['handleExportPDF', 'handleExportExcel', 'handleExportCalendarCSV', 'handleExportYieldCSV']) {
        assert.ok(ys.includes('action: ' + action), 'Export menu must expose ' + action);
    }
    assert.ok(ys.includes('paddingBottom: 96'), 'scrollContent must clear floating AI button');
    assert.ok(ys.includes('Object.entries(yieldData?.byBed ?? {}).some(([, list]) => list.length > 0)'), 'Must guard Harvest Plan by Bed header');

    const yf = read('src/components/YieldForecast.js');
    assert.equal(yf.includes('Tap to see retail value'), false);
    assert.ok(yf.includes('Estimated retail value · sorted by projected harvest'));

    const so = read('src/screens/SeedOrderScreen.js');
    assert.ok(so.includes('[...item.plantingDays]'), 'Must not mutate plantingDays array in render');
    assert.ok(so.includes('} DS / {'), 'Must space DS / TP counter');
    assert.equal(so.includes('Tap a row to see'), false, 'Must remove stale Tap a row hint');
});

await test('BlockDetailScreen flattens nested Modal, FieldJournal consumes prefill once, LinearGradient honors locations', () => {
    const bd = read('src/screens/BlockDetailScreen.js');
    const modalCount = (bd.match(/<Modal\b/g) || []).length;
    const cropModalIdx = bd.indexOf('const CropDetailModal');
    const cropModalSlice = bd.slice(cropModalIdx, bd.indexOf('const modStyles'));
    assert.equal((cropModalSlice.match(/<Modal\b/g) || []).length, 1, 'CropDetailModal must render exactly one non-nested Modal');
    assert.ok(modalCount >= 1);

    const fj = read('src/screens/FieldJournalScreen.js');
    assert.ok(fj.includes('route?.params?.initialText'), 'FieldJournal must handle initialText prefill');
    assert.ok(fj.includes('route?.params?.initialBedTag'), 'FieldJournal must handle initialBedTag prefill');
    assert.ok(fj.includes('initialText: undefined, initialBedTag: undefined'), 'FieldJournal must clear consumed prefill params');

    const lg = read('src/components/LinearGradient.web.js');
    assert.ok(lg.includes('locations'), 'LinearGradient web shim must honor locations stops');
    assert.ok(lg.includes("color === 'transparent' ? Colors.transparent : color"));
    assert.equal(Colors.transparent, 'rgba(0,0,0,0)', 'LinearGradient must normalize transparent stops');
});

console.log(`\nWave 0 Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
