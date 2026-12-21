import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import workerModule, {
    isAllowedOrigin,
    isValidCoord,
    percentileMonthDay,
    classifySolarIrradiance,
    computeFrostDatesFromDaily,
} from '../workers/climate-worker/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

function read(rel) {
    return fs.readFileSync(path.join(REPO, rel), 'utf8');
}

// 1. P0 Safety: toxic skullcap.jpg removed; replaced by verified skullcap.png (Wave 3C)
{
    const cropImages = read('src/data/cropImages.js');
    assert.ok(!fs.existsSync(path.join(REPO, 'assets/crops/skullcap.jpg')), 'toxic assets/crops/skullcap.jpg must be deleted');
    assert.ok(!/['"]skullcap['"]\s*:\s*require\([^)]*skullcap\.jpg/.test(cropImages), 'toxic skullcap.jpg must not be mapped');
    assert.ok(fs.existsSync(path.join(REPO, 'assets/crops/skullcap.png')), 'verified skullcap.png replacement must exist');
    assert.ok(/['"]skullcap['"]\s*:\s*require\([^)]*skullcap\.png/.test(cropImages), 'verified skullcap.png must be mapped');
    console.log('PASS 1: toxic skullcap.jpg removed and verified skullcap.png mapped');
}

// 2. Navigation routes, BlockSetupWizard, UpgradeModal hooks, tierLimits fullPdf
{
    const fp = read('src/screens/FamilyPlannerScreen.js');
    assert.ok(!/navigate\(['"]ModeSelect['"]\)/.test(fp), 'dead ModeSelect route found');
    assert.ok(!/navigate\(['"]RoleSelect['"]\)/.test(fp), 'dead RoleSelect route found');
    assert.ok(/navigate\(['"]ModeSelector['"]\)/.test(fp));
    assert.ok(/navigate\(['"]RoleSelector['"]\)/.test(fp));

    const fd = read('src/screens/FarmDesignerScreen.js');
    assert.ok(!/existingBlock:\s*contextMenuBlock/.test(fd), 'FarmDesignerScreen still passes existingBlock');
    assert.ok(/block:\s*contextMenuBlock/.test(fd));

    const bsw = read('src/screens/BlockSetupWizard.js');
    assert.ok(bsw.includes('geometryNeedsRevalidation'));
    assert.ok(bsw.includes('dimsUnchanged'));

    const um = read('src/components/UpgradeModal.js');
    const hookIdx = um.indexOf('useRef(');
    const betaReturnIdx = um.indexOf('if (BETA_MODE) return null;');
    assert.ok(hookIdx > 0 && betaReturnIdx > hookIdx, 'UpgradeModal must return after hooks');

    const tl = read('src/services/tierLimits.js');
    assert.ok(tl.includes('fullPdf:'), 'tierLimits.getUpgradePrompt must include fullPdf');
    console.log('PASS 2: routes, BlockSetupWizard, UpgradeModal hooks, tierLimits.fullPdf');
}

// 3. FarmSatelliteScreen immediate crash/race/style fixes
{
    const sat = read('src/screens/FarmSatelliteScreen.js');
    assert.ok(!/setAllowOverlap\s*\(\s*false\s*\)/.test(sat), 'undefined setAllowOverlap(false) must be removed');
    assert.ok(!sat.includes('Colors.offWhite'), 'undefined Colors.offWhite must be removed');
    assert.ok(sat.includes('setAllowDrawOverlap(false)'));
    assert.ok(sat.includes("if (Platform.OS !== 'web' || typeof window === 'undefined') return;"));
    const refDecl = sat.indexOf('const activeFeatureIdRef = useRef(activeFeatureId);');
    const autoSave = sat.indexOf('// Autosave map UI preferences');
    assert.ok(refDecl > 0 && autoSave > refDecl, 'activeFeatureIdRef must be declared before autosave useEffect');
    console.log('PASS 3: FarmSatelliteScreen crash, race, web-guard & Colors.offWhite fixes');
}

// 4. Billing safety & dev tools gating
{
    const app = read('App.js');
    assert.ok(app.includes("typeof __DEV__ !== 'undefined' && __DEV__"));
    const ms = read('src/screens/ModeSelectScreen.js');
    assert.ok(ms.includes("typeof __DEV__ !== 'undefined' && __DEV__"));
    const ps = read('src/screens/PricingScreen.js');
    assert.ok(!ps.includes('buy.stripe.com/test_'), 'test Stripe Payment Links must be removed');
    assert.ok(!ps.includes("setItem('acrelogic_pending_tier'"), 'pre-checkout pending tier write must be removed');
    const ss = read('src/screens/SuccessScreen.js');
    assert.ok(!ss.includes('setActiveTier('), 'SuccessScreen must not call setActiveTier from client URL/storage');
    const nav = read('src/navigation/AppNavigator.js');
    assert.ok(!nav.includes("return 'Success'"), 'AppNavigator must not auto-route to Success from client flags');
    console.log('PASS 4: billing safety & dev-tool gating');
}

// 5. Persistence multi-plan isolation test (mocked localStorage)
{
    const store = new Map();
    globalThis.localStorage = {
        get length() { return store.size; },
        key: (i) => Array.from(store.keys())[i] ?? null,
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
    };

    // Transpile persistence.js lightly by stripping the react-native Platform import
    const pSrc = read('src/services/persistence.js').replace(
        "import { Platform } from 'react-native';",
        "const Platform = { OS: 'web' };"
    );
    const tmpMod = path.join(REPO, '.tmp_persistence_test.mjs');
    fs.writeFileSync(tmpMod, pSrc, 'utf8');
    try {
        const p = await import(`file://${tmpMod}?t=${Date.now()}`);
        // Identical bed names across farms must not mix new logs or discard old ones.
        localStorage.setItem('acrelogic_journal_entries', JSON.stringify([
            { id: 'legacy', text: 'unassigned' },
            { id: 'other', planId: 'planB', bedTag: 'North - Bed 1', text: 'second' },
        ]));
        const note = p.saveJournalEntry({ planId: 'planA', bedTag: 'North - Bed 1', text: 'first' });
        assert.deepEqual(p.loadJournalEntries('planA').map(e => e.text), ['first', 'unassigned']);
        assert.deepEqual(p.loadJournalEntries('planB').map(e => e.text), ['unassigned', 'second']);
        p.deleteJournalEntry(note.id);
        assert.deepEqual(p.loadJournalEntries().map(e => e.id), ['legacy', 'other']);
        p.saveActualHarvest({ planId: 'planA', bedNum: 1, cropName: 'Leeks', actualLbs: 8 });
        assert.equal(p.loadActualHarvests('planA')[0].actualLbs, 8);
        assert.deepEqual(p.loadActualHarvests('planB'), []);
        assert.equal(p.loadActualHarvests().length, 1);

        // Seed 2 plans, blocks, beds, plan crops, polygons, prefs, revenue goal, active tier
        p.saveFarmProfile({ address: 'Draft' });
        p.saveBedSuccessions({ 1: [] });
        p.saveRevenueGoal(25000);
        localStorage.setItem('acrelogic_active_tier', 'premium');

        localStorage.setItem('acrelogic_farm_plans', JSON.stringify([
            { id: 'planA', name: 'Farm A' },
            { id: 'planB', name: 'Farm B' },
        ]));
        localStorage.setItem('acrelogic_farm_blocks', JSON.stringify([
            { id: 'blkA1', planId: 'planA', name: 'A1' },
            { id: 'blkB1', planId: 'planB', name: 'B1' },
        ]));
        localStorage.setItem('acrelogic_block_beds_blkA1', JSON.stringify({ 1: { successions: [] } }));
        localStorage.setItem('acrelogic_block_beds_blkB1', JSON.stringify({ 1: { successions: [{ crop_id: 'carrot_nantes' }] } }));
        p.savePlanCrops('planA', ['kale_red_russian']);
        p.savePlanCrops('planB', ['carrot_nantes']);
        localStorage.setItem('acrelogic_block_polygons', JSON.stringify({ blkA1: { type: 'Polygon' }, blkB1: { type: 'Polygon' } }));
        localStorage.setItem('AcreLogic_Map_Preferences', JSON.stringify({ blkA1: { isPosLocked: true }, blkB1: { isPosLocked: false } }));

        // clearActivePlan MUST preserve both plans, blocks, revenue goal, active tier
        p.clearActivePlan();
        assert.equal(localStorage.getItem('acrelogic_farm_profile'), null);
        assert.equal(localStorage.getItem('acrelogic_revenue_goal'), '25000');
        assert.equal(localStorage.getItem('acrelogic_active_tier'), 'premium');
        assert.equal(JSON.parse(localStorage.getItem('acrelogic_farm_plans')).length, 2);
        assert.equal(JSON.parse(localStorage.getItem('acrelogic_farm_blocks')).length, 2);

        // deleteFarmPlan('planA') MUST remove planA + its artifacts, leaving planB intact
        p.deleteFarmPlan('planA');
        assert.deepEqual(JSON.parse(localStorage.getItem('acrelogic_farm_plans')).map(x => x.id), ['planB']);
        assert.deepEqual(JSON.parse(localStorage.getItem('acrelogic_farm_blocks')).map(x => x.id), ['blkB1']);
        assert.equal(localStorage.getItem('acrelogic_block_beds_blkA1'), null);
        assert.ok(localStorage.getItem('acrelogic_block_beds_blkB1'));
        assert.equal(localStorage.getItem('acrelogic_plan_crops_planA'), null);
        assert.deepEqual(JSON.parse(localStorage.getItem('acrelogic_plan_crops_planB')), ['carrot_nantes']);
        assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem('acrelogic_block_polygons'))), ['blkB1']);
        assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem('AcreLogic_Map_Preferences'))), ['blkB1']);

        // resetApplicationData(false) is a no-op; resetApplicationData(true) clears app keys
        assert.equal(p.resetApplicationData(false), false);
        assert.ok(localStorage.getItem('acrelogic_farm_plans'));
        assert.equal(p.resetApplicationData(true), true);
        assert.equal(localStorage.getItem('acrelogic_farm_plans'), null);
        assert.equal(localStorage.getItem('acrelogic_plan_crops_planB'), null);
    } finally {
        fs.rmSync(tmpMod, { force: true });
    }
    console.log('PASS 5: persistence multi-plan isolation & non-destructive clearActivePlan');
}

// 6. Service Worker syntax & hardening
{
    execFileSync('node', ['--check', path.join(REPO, 'pwa/sw.js')]);
    const sw = read('pwa/sw.js');
    assert.ok(sw.includes("const CACHE_NAME = 'acrelogic-v7';"));
    assert.ok(sw.includes('url.origin !== self.location.origin'));
    assert.ok(sw.includes('res.ok'));
    assert.ok(sw.includes("res.type === 'basic'"));
    assert.ok(sw.includes('const clone = res.clone();'));
    assert.ok(sw.includes('event.waitUntil('));
    console.log('PASS 6: pwa/sw.js v6 syntax & caching guards');
}

// 7. Climate Worker syntax, CORS, validation, Southern Hemisphere frosts, day-31, solar -999
{
    execFileSync('node', ['--check', path.join(REPO, 'workers/climate-worker/src/index.js')]);
    assert.equal(isAllowedOrigin('https://acrelogic.pages.dev'), true);
    assert.equal(isAllowedOrigin('https://abc123.acrelogic-preview.pages.dev'), true);
    assert.equal(isAllowedOrigin('http://localhost:8081'), true);
    assert.equal(isAllowedOrigin('https://evil.example.com'), false);

    assert.equal(isValidCoord(45.52, -122.68), true);
    assert.equal(isValidCoord(NaN, -122.68), false);
    assert.equal(isValidCoord(95, 0), false);

    // Day-31 preservation
    assert.equal(percentileMonthDay(['2024-03-31', '2025-03-31'], 0.5, 2026), '2026-03-31');

    // Solar -999 fill guard & truthful labels
    assert.deepEqual(classifySolarIrradiance(-999), { sun_exposure: 'Unknown', solar_kwh_per_m2_day: null });
    assert.equal(classifySolarIrradiance(6.0).sun_exposure, 'High Solar Irradiance');
    assert.equal(classifySolarIrradiance(3.0).sun_exposure, 'Low Solar Irradiance');

    // Southern Hemisphere frost dates (Melbourne-like: spring frost Aug 20, fall frost May 15)
    const dates = ['2025-05-15', '2025-08-20'];
    const temps = [30, 30];
    const sh = computeFrostDatesFromDaily(dates, temps, -37.8, 2026, 2025);
    assert.equal(sh.climate_state, 'frost_defined');
    assert.equal(sh.last_frost_date, '2026-08-20');
    assert.equal(sh.first_frost_date, '2026-05-15');
    assert.ok(sh.frost_free_days > 250 && sh.frost_free_days < 280, `unexpected SH frost_free_days=${sh.frost_free_days}`);

    // HTTP NaN coord check returns 400
    const badRes = await workerModule.fetch(
        new Request('https://example.workers.dev/farm-profile?lat=NaN&lon=-122.68'),
        {},
        { waitUntil: () => {} }
    );
    assert.equal(badRes.status, 400);

    // Unauthorized cross-origin OPTIONS returns 403
    const evilOpt = await workerModule.fetch(
        new Request('https://example.workers.dev/ai-advisor', {
            method: 'OPTIONS',
            headers: { Origin: 'https://evil.example.com' },
        }),
        {},
        { waitUntil: () => {} }
    );
    assert.equal(evilOpt.status, 403);
    console.log('PASS 7: climate worker hardening, SH frost, day-31, solar -999, NaN 400, CORS 403');
}

console.log('\nALL 7 WAVE 1 REGRESSION CHECKS PASSED ✅');
