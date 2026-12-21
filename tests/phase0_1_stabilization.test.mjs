import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import worker from '../workers/climate-worker/src/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
async function test(name, fn) {
    await fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
}

console.log('Running Phase 0 & 1 — Stabilization & Security tests...');

// ─── Phase 0: Repo Hygiene & Assets ──────────────────────────────────────────
await test('Phase 0: dist 2/ and public/_redirects 2 are untracked and .gitignore has exact dist 2/', () => {
    const trackedDist2 = execSync('git ls-files "dist 2"', { cwd: ROOT, encoding: 'utf8' }).trim();
    assert.equal(trackedDist2, '', 'dist 2/ must not have tracked files');
    const trackedRedir2 = execSync('git ls-files "public/_redirects 2"', { cwd: ROOT, encoding: 'utf8' }).trim();
    assert.equal(trackedRedir2, '', 'public/_redirects 2 must not be tracked');
    const gitignore = read('.gitignore').split(/\r?\n/);
    assert.ok(gitignore.includes('dist 2/'), '.gitignore must contain exact "dist 2/"');
    assert.equal(gitignore.includes('dist*/'), false, '.gitignore must not use broad "dist*/"');
});

await test('Phase 0: assets/icon.png exists with valid PNG magic bytes', () => {
    const iconPath = path.join(ROOT, 'assets/icon.png');
    assert.ok(fs.existsSync(iconPath), 'assets/icon.png must exist');
    const buf = fs.readFileSync(iconPath);
    assert.ok(buf.length > 8);
    assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

// ─── Phase 1A: Canonical Plan ID & Recoverable Persistence ───────────────────
await test('Phase 1A: LocationScreen mints one canonicalPlanId shared across local, DB, and nav', () => {
    const src = read('src/screens/LocationScreen.js');
    assert.ok(src.includes('const canonicalPlanId = `plan_${Date.now()}_'));
    assert.ok(src.includes('createLocalPlan(planName, farmProfile._raw, canonicalPlanId)'));
    assert.ok(src.includes('savePlanId(canonicalPlanId)'));
    assert.ok(src.includes('id: canonicalPlanId,'));
    const navMatches = src.match(/planId:\s*canonicalPlanId/g) || [];
    assert.ok(navMatches.length >= 2, 'Both try and catch navigation must pass canonicalPlanId');

    const dbSrc = read('src/services/database.js');
    const idHonors = dbSrc.match(/const id = data\?\.id \|\|/g) || [];
    assert.equal(idHonors.length, 2, 'Both webDB.createFarmPlan and SQLite createFarmPlan must honor data.id');
});

await test('Phase 1A: persistence.js enforces readback verification, safe migration, parent-first delete, and guarded storage', () => {
    const src = read('src/services/persistence.js');
    assert.ok(src.includes('function _writeVerified(key, serialized)'));
    assert.ok(src.includes('if (readback !== serialized)'));
    assert.ok(src.includes('if (!_savePlans(plans))'));
    assert.ok(src.includes('if (!_saveBlocks(updatedBlocks))'));
    // deleteFarmPlan must remove parent plan BEFORE removing child blocks/beds
    const delFnStart = src.indexOf('export function deleteFarmPlan(');
    assert.ok(delFnStart > 0);
    const delFnEnd = src.indexOf('\nexport function loadBlocksForPlan(', delFnStart);
    const delFn = src.slice(delFnStart, delFnEnd > delFnStart ? delFnEnd : delFnStart + 4000);
    const rmParentIdx = delFn.indexOf('if (!_savePlans(remainingPlans)) {');
    const rmChildIdx = delFn.indexOf('_removeItem(`acrelogic_block_beds_${b.id}`)');
    assert.ok(rmParentIdx > 0 && rmChildIdx > rmParentIdx, 'Parent plan must be removed before child bed storage');
    assert.ok(delFn.includes('_removeItem(`acrelogic_obstacles_${planId}`)'));
    assert.ok(delFn.includes('if (_getItem(KEYS.PLAN_ID) === planId)'));
    // loadBlocksForPlan returns empty for falsy planId
    assert.ok(src.includes('export function loadBlocksForPlan(planId) {\n    if (!planId) return [];'));
    // deleteBlock uses _removeItem instead of unguarded localStorage.removeItem
    const delBlockStart = src.indexOf('export function deleteBlock(');
    const delBlock = src.slice(delBlockStart, delBlockStart + 350);
    assert.equal(delBlock.includes('localStorage.removeItem'), false);
    assert.ok(delBlock.includes('_removeItem(`acrelogic_block_beds_${blockId}`)'));
    // Verify refactored helpers do not make raw localStorage.(getItem|setItem|removeItem) calls
    const refactoredFns = [
        'loadActualHarvests', 'saveActualHarvest', 'updateActualHarvestDate', 'deleteActualHarvest',
        'saveRevenueGoal', 'loadRevenueGoal', 'loadRotationHistory', 'saveSeasonSnapshot',
        'clearRotationHistory', 'deleteBlock', 'migrateBlocksToDefaultPlan', 'loadPlanCrops', 'savePlanCrops',
    ];
    for (const fnName of refactoredFns) {
        const start = src.indexOf(`export function ${fnName}(`);
        assert.ok(start >= 0, `Missing ${fnName}`);
        const end = src.indexOf('\nexport function ', start + 1);
        const body = (end > start ? src.slice(start, end) : src.slice(start))
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/\/\/.*$/gm, '');
        assert.equal(
            /localStorage\.(getItem|setItem|removeItem)/.test(body),
            false,
            `${fnName} must use guarded _getItem/_setItem/_removeItem`
        );
    }
});

// ─── Phase 1B: Strict Plan Isolation ─────────────────────────────────────────
await test('Phase 1B: Empty plans stay empty across Yield, Dashboard, GardenHealth, SeedOrder, Journal, Forecast', () => {
    const yieldSrc = read('src/screens/YieldSummaryScreen.js');
    assert.ok(yieldSrc.includes('const baseBlocks = planId ? loadBlocksForPlan(planId) : [];'));
    assert.equal(yieldSrc.includes('if (!baseBlocks.length) baseBlocks = loadBlocks();'), false);

    const dashSrc = read('src/screens/DashboardScreen.js');
    assert.ok(dashSrc.includes('loadBlocksForPlan(activePlanId)'));
    assert.equal(dashSrc.includes("key?.startsWith('acrelogic_block_beds_')"), false);
    assert.ok(dashSrc.includes('animateTiming(fadeAnim, { toValue: 1, duration: DURATION.fade }, reducedMotion)'));
    assert.ok(dashSrc.includes('fadeAnim.stopAnimation()'));
    assert.match(read('src/theme/motion.js'), /fade: 250,/);

    const healthSrc = read('src/screens/GardenHealthScreen.js');
    assert.ok(healthSrc.includes("import { getCrop } from '../services/cropCatalog';"));
    assert.equal(healthSrc.includes('getCropById'), false);
    assert.equal(healthSrc.includes("key?.startsWith('acrelogic_block_beds_')"), false);
    assert.ok(healthSrc.includes('Pest & Disease IPM Profiles Coming Soon'));

    const seedSrc = read('src/screens/SeedOrderScreen.js');
    assert.ok(seedSrc.includes('const activeBlocks = planId ? loadBlocksForPlan(planId) : [];'));

    const journalSrc = read('src/screens/FieldJournalScreen.js');
    assert.equal(journalSrc.includes('planId={activeBlockId}'), false);
    assert.ok(journalSrc.includes('planId={route?.params?.planId ?? null}'));

    const forecastSrc = read('src/screens/HarvestForecastScreen.js');
    assert.ok(forecastSrc.includes('planId={route?.params?.planId ?? farmProfile?.planId ?? null}'));
});

// ─── Phase 1C: Satellite Undo & P0 Fixes ─────────────────────────────────────
await test('Phase 1C: FarmSatelliteScreen snapshots/restores blockBeds and hardens map/stamp handlers', () => {
    const src = read('src/screens/FarmSatelliteScreen.js');
    assert.ok(src.includes('loadBlockBeds, saveBlockBeds'));
    assert.ok(src.includes('blockBeds[meta.blockId] = JSON.parse(JSON.stringify(beds));'));
    assert.ok(src.includes('saveBlockBeds(blockId, JSON.parse(JSON.stringify(snapBeds)));'));
    assert.ok(src.includes("map.on('error', (errEvt) => {"));
    assert.ok(src.includes("showToast('Cannot edit this block due to invalid geometry.', 'warn');\n                        return;"));
    assert.ok(src.includes('if (!ids || !ids[0]) return;'));
    assert.ok(src.includes('lastStampTouchTsRef'));
    assert.ok(src.includes("domEvent.type === 'click' && Date.now() - lastStampTouchTsRef.current < 450"));
    // pushHistory moved from raw clickHandler into confirmed stamp branch of confirmBlockName
    const clickIdx = src.indexOf('const clickHandler = (e) => {');
    const clickSnippet = src.slice(clickIdx, clickIdx + 400);
    assert.equal(clickSnippet.includes('pushHistory();'), false, 'clickHandler must not push history before modal confirmation');
    const confirmIdx = src.indexOf('} else if (pendingStamp) {');
    const confirmSnippet = src.slice(confirmIdx, confirmIdx + 250);
    assert.ok(confirmSnippet.includes('pushHistory();'), 'confirmBlockName must push history on confirmed stamp placement');
});

// ─── Phase 1D: Workspace, Family, Visual, Catalog P0 Fixes ───────────────────
await test('Phase 1D: BedWorkspace, FamilyPlanner, ModeSelect, FarmPlanList, VisualBedLayout, VegetableGrid P0 fixes', () => {
    const ws = read('src/screens/BedWorkspaceScreen.js');
    assert.ok(ws.includes('const isEditing = editingIdx === s._origIdx;'));
    assert.ok(ws.includes('editingIdx != null && editingIdx < currentSuccessions.length'));
    assert.ok(ws.includes('const s = currentSuccessions[editingIdx];'));
    assert.ok(ws.includes("onClose?.();\n                                                navigation?.navigate('VegetableGrid', { farmProfile, planId });"));
    const globalSaveIdx = ws.indexOf('saveBedSuccessions(bedSuccessions);');
    assert.ok(ws.slice(globalSaveIdx - 80, globalSaveIdx).includes('if (singleBedMode) return;'));

    const fp = read('src/screens/FamilyPlannerScreen.js');
    assert.ok(fp.includes('Array.isArray(parsed.supported)'));

    const ms = read('src/screens/ModeSelectScreen.js');
    assert.ok(/\bModal\b/.test(ms.slice(0, 800)), 'ModeSelectScreen must use 3-choice Modal');
    assert.ok(ms.includes('hasSavedFamilyDraft()'), 'ModeSelectScreen must detect partial and completed family drafts');
    assert.ok(ms.includes('Keep Existing') && ms.includes('Start Fresh') && ms.includes('Cancel'), 'ModeSelectScreen modal must offer Keep Existing, Start Fresh, and Cancel');
    assert.ok(ms.includes("freshStart: Date.now()"), 'ModeSelectScreen Start Fresh must pass freshStart token');

    const fpl = read('src/screens/FarmPlanListScreen.js');
    assert.ok(/\bAlert\b/.test(fpl.slice(0, 800)), 'FarmPlanListScreen must import Alert');
    assert.ok(fpl.includes("Alert.alert('Delete Farm Plan?'"));

    const vbl = read('src/screens/VisualBedLayoutScreen.js');
    assert.ok(/\bAlert\b/.test(vbl.slice(0, 1200)), 'VisualBedLayoutScreen must import Alert');
    assert.equal(vbl.includes('else onClearAll();'), false, 'Clear Map must never clear on cancel');
    assert.ok(vbl.includes('e.changedTouches?.[0] ?? e.touches?.[0] ?? e'));
    // The original empty array must never replace a saved garden on mount.
    // A later user-initiated clear creates a different empty array and must save.
    assert.match(vbl, /const initialBedsRef = useRef\(beds\)/);
    assert.match(vbl, /if \(route\?\.params\?\.bedPlanJson \|\| beds === initialBedsRef\.current\) return;\s*saveBedLayout\(\{ beds, spaceJson: route\?\.params\?\.spaceJson, orientation: route\?\.params\?\.orientation \}\);/);
    assert.equal(vbl.match(/\bsaveBedLayout\(/g)?.length, 1, 'All layout writes must pass the hydration and plan guards');
    assert.match(vbl, /if \(!route\?\.params\?\.clearOnLoad && saved\?\.beds\?\.length\)/);

    const vg = read('src/screens/VegetableGridScreen.js');
    assert.ok(vg.includes('dtm: c.dtm,'));
    assert.equal(vg.includes('dtm: c.dtm ? `${c.dtm}d` :'), false);
});

// ─── Phase 1E: Exports, Crash Recovery, PWA & Worker Hardening ───────────────
await test('Phase 1E: exportService & planExporter escaping, csv neutralization, native print, and image validation', () => {
    const exp = read('src/services/exportService.js');
    assert.ok(exp.includes('export function escHtml(val)'));
    assert.ok(exp.includes('export function csvEscape(val)'));
    assert.ok(exp.includes('/^[=+\\-@\\t\\r]/.test(str)'));
    assert.ok(exp.includes("str.includes('\\r')"));
    assert.ok(exp.includes('if (!win) {'));
    assert.ok(exp.includes('${escHtml(farmAddress)}'));
    assert.ok(exp.includes('${escHtml(entry.crop_name ?? \'\')}'));

    // Runtime check on extracted pure csvEscape & escHtml behavior
    const escMatch = exp.match(/export function escHtml\(val\)\s*\{[\s\S]*?\n\}/);
    const csvMatch = exp.match(/export function csvEscape\(val\)\s*\{[\s\S]*?\n\}/);
    assert.ok(escMatch && csvMatch);
    const escHtml = new Function('val', escMatch[0].replace(/^export function escHtml\(val\)\s*\{/, '').replace(/\}$/, ''));
    const csvEscape = new Function('val', csvMatch[0].replace(/^export function csvEscape\(val\)\s*\{/, '').replace(/\}$/, ''));
    assert.equal(escHtml('<script>alert("x\'&")</script>'), '&lt;script&gt;alert(&quot;x&#39;&amp;&quot;)&lt;/script&gt;');
    assert.equal(csvEscape('=CMD|"/c calc"!A0'), '"\'=CMD|""/c calc""!A0"');
    assert.equal(csvEscape('+1+1'), "'+1+1");
    assert.equal(csvEscape('-2'), "'-2");
    assert.equal(csvEscape('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(csvEscape('line1\rline2'), '"line1\rline2"');

    const pe = read('src/services/planExporter.js');
    assert.ok(pe.includes('const Print   = await import(\'expo-print\');'));
    assert.equal(pe.includes("(await import('expo-print')).default"), false);
    assert.ok(pe.includes('throw err;'));
    assert.ok(pe.includes('if (!res || !res.ok) return null;'));
    assert.ok(pe.includes("if (!ct.startsWith('image/')) return null;"));
    assert.ok(pe.includes("import CROP_IMAGES from '../data/cropImages';"));
    assert.ok(pe.includes('escHtml(item.cropName)'));
    assert.ok(pe.includes('escHtml(planResult.gardenProfile.address)'));
    // Guardrail intact
    assert.ok(pe.includes('Season Planting &amp; Spacing Plan'));
});

await test('Phase 1E: ErrorBoundary clears nav state, navigationSync validates routes, SW scopes cache deletion', () => {
    const eb = read('src/components/ErrorBoundary.js');
    assert.ok(eb.includes("localStorage.removeItem('acrelogic_nav_state');"));

    const ns = read('src/services/navigationSync.js');
    assert.ok(ns.includes('!Array.isArray(state.routes) || state.routes.length === 0'));
    assert.ok(ns.includes("typeof localStorage === 'undefined'"));

    const sw = read('pwa/sw.js');
    assert.ok(sw.includes("keys.filter(k => k.startsWith('acrelogic-') && k !== CACHE_NAME)"));
});

await test('Phase 1E: Worker AI endpoints reject disallowed Origin (403), bad Content-Type (415), and KV failure (503)', async () => {
    // 1. Disallowed browser Origin -> 403
    const reqEvilOrigin = new Request('https://acrelogic-climate-worker.adair-clark.workers.dev/ai-plan-generator', {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'test' }),
    });
    const res403 = await worker.fetch(reqEvilOrigin, { GOOGLE_API_KEY: 'dummy' }, {});
    assert.equal(res403.status, 403, 'Disallowed browser Origin must return 403');

    // 2. Allowed Origin with non-JSON Content-Type -> 415
    const reqBadCt = new Request('https://acrelogic-climate-worker.adair-clark.workers.dev/ai-plan-generator', {
        method: 'POST',
        headers: { Origin: 'https://acrelogic.pages.dev', 'Content-Type': 'text/plain' },
        body: 'not json',
    });
    const res415 = await worker.fetch(reqBadCt, { GOOGLE_API_KEY: 'dummy' }, {});
    assert.equal(res415.status, 415, 'Non-JSON Content-Type must return 415');

    // 3. Missing Origin (native client) + JSON + throwing KV -> 503 fail closed
    const failingKv = {
        async get() { throw new Error('KV quota exceeded'); },
        async put() { throw new Error('KV quota exceeded'); },
    };
    const reqNativeKvFail = new Request('https://acrelogic-climate-worker.adair-clark.workers.dev/ai-plan-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'test' }),
    });
    const res503 = await worker.fetch(reqNativeKvFail, { GOOGLE_API_KEY: 'dummy', ACRELOGIC_CACHE: failingKv }, {});
    assert.equal(res503.status, 503, 'KV rate-limit error must fail closed with 503');
});

console.log(`\nPhase 0 & 1 tests complete: ${passed} passed, 0 failed.`);
