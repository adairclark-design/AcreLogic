import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Colors } from '../src/theme/planColors.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function lum(hex) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const ch = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}
function ratio(fg, bg) {
    const a = lum(fg);
    const b = lum(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// 1. BedMapScreen hydrates persisted successions & blocks writes when missingBlock
{
    const src = read('src/screens/BedMapScreen.js');
    assert.ok(src.includes('loadBlockBeds(match.id)'), 'BedMapScreen must hydrate block beds from storage');
    assert.ok(src.includes('loadSavedPlan()'), 'BedMapScreen must hydrate workspace successions from loadSavedPlan()');
    assert.ok(src.includes('if (!hydrated || missingBlock) return;'), 'BedMapScreen must block writes when unhydrated or missingBlock');
    assert.ok(src.includes('if (missingBlock)'), 'BedMapScreen must render recovery view when block is missing');
    assert.ok(src.includes('Block not found'), 'BedMapScreen recovery message missing');
    assert.ok(src.includes('if (hydrated && !missingBlock && hasChanges)'), 'handleSaveAndBack must avoid overwriting unchanged/unhydrated state');
    console.log('PASS 1: BedMapScreen direct-open hydration & missing-block write guard');
}

// 2. BlockDetailScreen resolves blockId from storage & renders non-editable recovery UI
{
    const src = read('src/screens/BlockDetailScreen.js');
    assert.ok(src.includes('const targetBlockId = routeBlockId ?? navBlock?.id ?? null;'), 'BlockDetailScreen must support blockId route param');
    assert.ok(src.includes('const resolveBlockFromStorage = useCallback'), 'BlockDetailScreen must resolve live block strictly from storage');
    assert.equal(src.includes('setLiveBlock(fresh ?? navBlock)'), false, 'BlockDetailScreen must not fall back to stale navBlock snapshot');
    assert.ok(src.includes('Block not found'), 'BlockDetailScreen must show recovery UI instead of blank screen or editable placeholder');
    console.log('PASS 2: BlockDetailScreen live blockId resolution & missing-block recovery');
}

// 3. URL as single source of truth on web, object param stripping & navigationSync pruning
{
    const nav = read('src/navigation/AppNavigator.js');
    const sync = read('src/services/navigationSync.js');
    const logo = read('src/components/HomeLogoButton.js');
    const entry = read('src/components/ui/Entry.js');
    assert.ok(nav.includes('clearNavigationState()'), 'AppNavigator must clear stale acrelogic_nav_state on web');
    assert.ok(nav.includes("onStateChange={Platform.OS === 'web' ? undefined : saveNavigationState}"), 'AppNavigator must not save web nav state');
    assert.ok(nav.includes('scalarStringify'), 'LINKING_CONFIG must strip non-scalar object params from URLs');
    for (const key of ['farmProfile', 'block', 'bedSuccessions', 'initialProfile']) {
        assert.ok(nav.includes(`'${key}'`), `LINKING_CONFIG must omit ${key} from web query string`);
    }
    assert.ok(sync.includes('export const clearNavigationState ='), 'navigationSync must export clearNavigationState');
    assert.ok(sync.includes("activeRoute?.name === 'BlockDetail'"), 'navigationSync must prune deleted BlockDetail routes');
    assert.ok(logo.includes("navigation.navigate('Hero')"), 'HomeLogoButton must navigate directly to Hero');
    assert.ok(entry.includes("navigation.navigate('Hero')"), 'Brand logo must navigate directly to Hero');
    for (const screen of ['src/screens/FamilyPlannerScreen.js', 'src/screens/GardenSpacePlannerScreen.js']) {
        const s = read(screen);
        assert.equal(s.includes('navigation.popToTop()'), false, `${screen} must not use popToTop() for Home`);
        assert.ok(s.includes("navigation.navigate('Hero')"), `${screen} Home handler must navigate directly to Hero`);
    }
    console.log('PASS 3: Web URL single source of truth, clearNavigationState, scalar stringify & Hero links');
}

// 4. All 24 BedMapScreen CROP_COLORS + chip metadata pass WCAG AA (>= 4.5:1)
{
    const src = read('src/screens/BedMapScreen.js');
    const block = src.match(/const CROP_COLORS = \[([\s\S]*?)\];/);
    assert.ok(block, 'CROP_COLORS array missing');
    const pairs = [...block[1].matchAll(/bg:\s*Colors\.(\w+),\s*text:\s*Colors\.(\w+)/g)];
    assert.equal(pairs.length, 24, `Expected 24 CROP_COLORS entries, found ${pairs.length}`);
    for (let i = 0; i < pairs.length; i++) {
        const [, bgKey, fgKey] = pairs[i];
        const r = ratio(Colors[fgKey], Colors[bgKey]);
        assert.ok(r >= 4.5, `BedMap CROP_COLORS[${i}] ${fgKey} on ${bgKey} = ${r.toFixed(2)}:1 (< 4.5:1)`);
        const metaR = ratio(Colors.textPrimary, Colors[bgKey]);
        assert.ok(metaR >= 4.5, `BedMap chip meta textPrimary on ${bgKey} = ${metaR.toFixed(2)}:1 (< 4.5:1)`);
        const tileNumR = ratio(Colors[fgKey], Colors.surface);
        assert.ok(tileNumR >= 4.5, `BedMap BedTile number ${fgKey} on surface = ${tileNumR.toFixed(2)}:1 (< 4.5:1)`);
    }
    assert.ok(src.includes('styles.bedChipMeta, { color: Colors.textPrimary }'), 'bedChipMeta must use Colors.textPrimary');
    console.log('PASS 4: All 24 BedMap CROP_COLORS + chip metadata + BedTile numbers >= 4.5:1');
}

// 5. All 6 BedWorkspace GANTT_COLORS + gap label + VisualBedLayout CELL_COLORS pass contrast
{
    const ws = read('src/screens/BedWorkspaceScreen.js');
    const ganttBlock = ws.match(/const GANTT_COLORS = \[([\s\S]*?)\];/);
    assert.ok(ganttBlock, 'GANTT_COLORS array missing');
    const pairs = [...ganttBlock[1].matchAll(/bg:\s*Colors\.(\w+),\s*text:\s*Colors\.(\w+)/g)];
    assert.equal(pairs.length, 6, `Expected 6 GANTT_COLORS entries, found ${pairs.length}`);
    for (let i = 0; i < pairs.length; i++) {
        const [, bgKey, fgKey] = pairs[i];
        const r = ratio(Colors[fgKey], Colors[bgKey]);
        assert.ok(r >= 4.5, `GANTT_COLORS[${i}] ${fgKey} on ${bgKey} = ${r.toFixed(2)}:1 (< 4.5:1)`);
    }
    const gapR = ratio(Colors.textSecondary, Colors.inset);
    assert.ok(gapR >= 4.5, `Inactive gap label textSecondary on inset = ${gapR.toFixed(2)}:1 (< 4.5:1)`);
    assert.ok(ws.includes('activeTarget ? Colors.successText : Colors.textSecondary'), 'Inactive gap label must use Colors.textSecondary');
    assert.ok(ws.includes('shelterBtnTextActive: { color: Colors.textInverse }'), 'shelterBtnTextActive must use Colors.textInverse');

    const vbl = read('src/screens/VisualBedLayoutScreen.js');
    assert.ok(vbl.includes('const TEXT_COLOR     = Colors.textPrimary;'), 'VisualBedLayout TEXT_COLOR must be Colors.textPrimary');
    const cellBlock = vbl.match(/const CELL_COLORS = \[([\s\S]*?)\];/);
    assert.ok(cellBlock, 'CELL_COLORS array missing');
    const cellKeys = [...cellBlock[1].matchAll(/Colors\.(\w+)/g)].map(m => m[1]);
    assert.ok(cellKeys.length >= 8, 'CELL_COLORS must contain valid entries');
    for (const key of cellKeys) {
        const r = ratio(Colors.textPrimary, Colors[key]);
        assert.ok(r >= 4.5, `VisualBedLayout textPrimary on ${key} = ${r.toFixed(2)}:1 (< 4.5:1)`);
    }
    console.log('PASS 5: BedWorkspace Gantt lanes, gap label, shelterBtnTextActive & VisualBedLayout cells >= 4.5:1');
}

// 6. Canonical '/' offline shell, redirect rejection & SW content-hash cache versioning
{
    const sw = read('pwa/sw.js');
    const inject = read('scripts/pwa-inject.js');
    const smoke = read('scripts/release-smoke.cjs');
    assert.ok(sw.includes("const CACHE_NAME = 'acrelogic-v7';"), 'sw.js must bump to acrelogic-v7');
    assert.equal(sw.includes("'/index.html'"), false, 'sw.js must not cache or fall back to redirected /index.html');
    assert.ok(sw.includes('!res.redirected'), 'sw.js must reject redirected responses');
    assert.ok(sw.includes("if (url.pathname === '/')"), 'sw.js must only overwrite root cache on / navigation');
    assert.equal(inject.includes("'/index.html'"), false, 'pwa-inject.js must omit redirected /index.html from SHELL_ASSETS');
    assert.ok(inject.includes('swHash'), 'pwa-inject.js must include SW content hash in CACHE_NAME');
    assert.ok(smoke.includes('308'), 'release-smoke.cjs must simulate Cloudflare /index.html -> / 308 redirect');
    assert.ok(smoke.includes("'#0A211D'"), 'release-smoke.cjs must assert Glasshouse theme-color #0A211D');
    console.log('PASS 6: Canonical / offline shell, redirect rejection, v7 SW hash & 308 smoke test');
}

// 7. Mobile StampPanel clearance, Dashboard CTA & Reverse Revenue guardrail
{
    const sat = read('src/screens/FarmSatelliteScreen.js');
    assert.ok(sat.includes('bottom: 72'), 'StampPanel must clear Mapbox bottom-left ScaleControl on mobile');
    assert.ok(sat.includes('left: 68'), 'StampPanel must clear left-side Mapbox Draw controls on 320px/landscape');
    assert.ok(sat.includes('viewportHeight - 250'), 'StampPanel must cap maxHeight cleanly on 320px/landscape');
    const dash = read('src/screens/DashboardScreen.js');
    assert.ok(dash.includes('validFarmPlan'), 'Dashboard must validate activePlanId against loadFarmPlans()');
    const rev = read('src/screens/RevenuePlannerScreen.js');
    assert.ok(rev.includes('Total Plants') && rev.includes('Plant Spacing') && rev.includes('Row Spacing') && rev.includes('Planting Dates/Waves'));
    console.log('PASS 7: Mobile StampPanel clearance, Dashboard validFarmPlan CTA & Reverse Revenue guardrail');
}

console.log('\nALL 7 GLASSHOUSE HARDENING CHECKS PASSED');
