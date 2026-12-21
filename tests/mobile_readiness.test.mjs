import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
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

console.log('\nMobile Readiness — Waves M1–M3 Regression Suite');

await test('FarmSatelliteScreen Mapbox Draw filters use pure legacy syntax + Wake Lock + Crosshair + GPS undo', () => {
    const sat = read('src/screens/FarmSatelliteScreen.js');
    const filterMatches = [...sat.matchAll(/filter:\s*(\[[^\n]+\])/g)];
    assert.ok(filterMatches.length >= 9, `Expected >=9 filter expressions, found ${filterMatches.length}`);
    for (const m of filterMatches) {
        assert.equal(
            /\[\s*'get'\s*,/.test(m[1]),
            false,
            `Mixed v3 expression inside legacy Mapbox Draw filter: ${m[1]}`
        );
    }
    assert.ok(sat.includes("filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'mode', 'static'], ['!=', 'user_isBlock', 'true']]"));
    assert.ok(sat.includes('navigator.wakeLock'), 'GPS Walk must request Screen Wake Lock');
    assert.ok(sat.includes('visibilitychange'), 'GPS Walk must re-acquire Wake Lock on visibilitychange');
    assert.ok(sat.includes('undoLastPoint'), 'GPS Walk must wire undoLastPoint');
    assert.ok(sat.includes('gps-live-pos'), 'GPS Walk must render live position dot & accuracy ring');
    assert.ok(sat.includes('mode-crosshair-draw'), 'Phone Draw mode must expose Crosshair draw toggle');
});

await test('BedWorkspaceScreen mounts sharedCoverageModal in both paths, avoids inline OuterWrap, and uses 100dvh', () => {
    const bw = read('src/screens/BedWorkspaceScreen.js');
    const modalMounts = (bw.match(/\{sharedCoverageModal\}/g) || []).length;
    assert.ok(modalMounts >= 2, `Expected >=2 {sharedCoverageModal} mounts, found ${modalMounts}`);
    assert.equal(bw.includes('const OuterWrap ='), false, 'OuterWrap must not be declared inline inside SuccessionDrawer');
    assert.equal(bw.includes("'100vh'"), false, 'BedWorkspaceScreen must use 100dvh, not 100vh');
    assert.ok(bw.includes("'100dvh'"));
});

await test('GlobalNavBar exposes all 7 NAV_TABS, 44x44 icon targets, and <768px bottom tab bar', () => {
    const nav = read('src/components/GlobalNavBar.js');
    for (const tab of ['Farm Layout', 'Crops', 'Seeds', 'Calendar', 'Journal', 'Yield', 'Revenue Goal']) {
        assert.ok(nav.includes(tab), `GlobalNavBar missing tab ${tab}`);
    }
    assert.ok(nav.includes('NAV_TABS.map((tab) =>'), 'Overflow menu must map all NAV_TABS');
    assert.ok(/iconBtn:\s*\{[^}]*width:\s*44[^}]*height:\s*44/s.test(nav), 'iconBtn must be 44x44');
    assert.ok(nav.includes('BOTTOM_NAV_ITEMS'), 'GlobalNavBar must define BOTTOM_NAV_ITEMS');
    assert.ok(nav.includes('bottomNavBar'), 'GlobalNavBar must render bottomNavBar on phones');
    assert.ok(nav.includes('useIsFocused'), 'GlobalNavBar must gate bottom tab bar portal on useIsFocused()');
});

await test('AppNavigator configures linking={LINKING_CONFIG}', () => {
    const appNav = read('src/navigation/AppNavigator.js');
    assert.ok(appNav.includes('const LINKING_CONFIG ='), 'Must define LINKING_CONFIG');
    assert.ok(appNav.includes('linking={LINKING_CONFIG}'), 'Must pass linking prop to NavigationContainer');
});

await test('scripts/pwa-inject.js and pwa/sw.js configure mobile CSS guards and cache-first hashed assets', () => {
    const pwa = read('scripts/pwa-inject.js');
    assert.ok(pwa.includes('overscroll-behavior-y: contain'));
    assert.ok(pwa.includes('touch-action: manipulation'));
    assert.ok(pwa.includes('@media (pointer: coarse)'));
    assert.ok(pwa.includes('font-size: 16px !important'));
    assert.ok(pwa.includes('dist/sw.js'), 'pwa-inject must inject precache manifest into dist/sw.js');

    execFileSync('node', ['--check', path.join(ROOT, 'pwa/sw.js')]);
    const sw = read('pwa/sw.js');
    assert.ok(sw.includes("const CACHE_NAME = 'acrelogic-v7';"));
    assert.ok(sw.includes("url.pathname.startsWith('/_expo/static/')"));
    assert.ok(sw.includes("url.pathname.startsWith('/assets/assets/fonts/')"));
});

await test('GardenSpacePlannerScreen gates useFocusEffect on freshStart and avoids flex:0 collapse', () => {
    const gs = read('src/screens/GardenSpacePlannerScreen.js');
    assert.ok(gs.includes('freshStart'), 'GardenSpacePlanner must only reset on freshStart');
    assert.equal(
        /dimLabelStacked:\s*\{[^}]*flex:\s*0\b/.test(gs),
        false,
        'dimLabelStacked must use flexGrow/flexShrink/flexBasis: auto, not flex: 0'
    );
    assert.ok(gs.includes("flexBasis: 'auto'"));
});

await test('aiAdvisorService and climateService use AbortController timeouts', () => {
    const ai = read('src/services/aiAdvisorService.js');
    assert.ok(ai.includes('AbortController'), 'aiAdvisorService must use AbortController');
    const cl = read('src/services/climateService.js');
    assert.ok(cl.includes('AbortController'), 'climateService must use AbortController');
    assert.equal(/fetch\([^)]*timeout:\s*\d+/.test(cl), false, 'climateService must not pass unsupported fetch timeout option');
});

await test('planExporter and exportService drop Google Fonts @import, share/defer revoke, and lazy-load xlsx', () => {
    const pe = read('src/services/planExporter.js');
    assert.equal(pe.includes('fonts.googleapis.com'), false, 'planExporter must not import Google Fonts');
    assert.ok(pe.includes('navigator.share'), 'planExporter must support Web Share API fallback');
    assert.ok(pe.includes('setTimeout(() => URL.revokeObjectURL(url), 15000)'));

    const ex = read('src/services/exportService.js');
    assert.ok(ex.includes('navigator.share'), 'exportService must support Web Share API fallback');
    assert.ok(ex.includes('setTimeout(() => URL.revokeObjectURL(url), 15000)'));
    assert.ok(ex.includes("await import('xlsx')"), 'exportService must lazy-load xlsx');
    assert.ok(ex.includes('name="viewport"'), 'exportService PDF HTML must include viewport meta');
});

await test('persistence.js handles QuotaExceededError and exports JSON backup helpers', () => {
    const p = read('src/services/persistence.js');
    assert.ok(p.includes('QuotaExceededError'), 'persistence.js must detect QuotaExceededError');
    assert.ok(p.includes('export function exportAllDataJson()'));
    assert.ok(p.includes('export function importAllDataJson('));
    assert.ok(p.includes('export function saveSharedLocation('));
    assert.ok(p.includes('export function loadSharedLocation()'));
    assert.equal(p.includes('thirtyDays'), false, 'hasSavedPlan must not expire plans after 30 days');
});

await test('Unified Quick-Start Hub embeds QuickLocationBar, 4 modes, 3-choice draft modal, and skipLocationStep', () => {
    const qlb = read('src/components/QuickLocationBar.js');
    assert.ok(qlb.includes('fontSize: 16'), 'QuickLocationBar input must use 16px to prevent iOS zoom');
    assert.ok(qlb.includes('fetchFarmProfileByCoords'), 'QuickLocationBar must support GPS lookup');
    assert.ok(qlb.includes('/^\\d{5}$/'), 'QuickLocationBar must auto-resolve 5-digit ZIP codes');
    assert.ok(qlb.includes('saveSharedLocation'), 'QuickLocationBar must persist shared location');

    const rs = read('src/screens/RoleSelectScreen.js');
    assert.ok(rs.includes('<QuickLocationBar'));
    for (const label of ['Feed My Family', 'Plan My Garden', 'Revenue Goal', 'Full Farm Designer']) {
        assert.ok(rs.includes(label), `RoleSelectScreen missing mode card: ${label}`);
    }
    assert.ok(rs.includes('Keep Existing') && rs.includes('Start Fresh') && rs.includes('Cancel'));
    assert.ok(rs.includes('skipLocationStep: true'));

    const fp = read('src/screens/FamilyPlannerScreen.js');
    assert.ok(fp.includes('skipLocationStep') && fp.includes('initialProfile'));
    const gs = read('src/screens/GardenSpacePlannerScreen.js');
    assert.ok(gs.includes('skipLocationStep') && gs.includes('initialProfile'));
});

console.log(`\nMobile Readiness Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
