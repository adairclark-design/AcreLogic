import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    CATALOG_VERSION,
    normalizeCropRecord,
    getMarketableYieldPerPlant,
    resolveCropPricing,
} from '../src/services/cropNormalization.js';
import {
    computeCropSeedRequirement,
    normalizeGerminationFraction,
} from '../src/services/seedRateCalculator.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const rawCrops = JSON.parse(read('src/data/crops.json')).crops;
const byId = new Map(rawCrops.map(c => [c.id, c]));
const ledger = JSON.parse(read('docs/yield_correction_ledger.json'));

let passed = 0;
function test(name, fn) {
    fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
}

console.log('Running Phase 3 & 4 — Agronomic Units, Seed Rate & CI tests...');

test('CATALOG_VERSION bumped to 2026.12.3 and all 14 inflated root bunch yields fixed & logged', () => {
    assert.equal(CATALOG_VERSION, '2026.12.3');
    assert.equal(byId.get('carrot_nantes').yield_bunches_per_100ft, 100);
    const beets = [
        'beet_chioggia', 'beet_cylindra', 'beet_bulls_blood', 'beet_early_wonder',
        'beet_red_ace', 'beet_avalanche', 'beet_boro', 'beet_kestrel',
        'beet_merlin', 'beet_robin', 'beet_subeto', 'beet_boldor', 'beet_crosby_egyptian',
    ];
    for (const id of beets) {
        assert.equal(byId.get(id).yield_bunches_per_100ft, 75, `${id} should be 75 bunches/100ft`);
    }
    assert.equal(ledger.bunch_yield_corrections.length, 14);
    assert.equal(ledger.summary.root_tuber_yields_corrected, 65);
});

test('Zero Root/Tuber/Allium bunched crops in crops.json exceed 1.0 bunch/plant on row_100ft basis', () => {
    const offenders = [];
    for (const c of rawCrops) {
        if (!['Root', 'Tuber', 'Allium'].includes(c.category)) continue;
        if (c.yield_unit !== 'bunches' || !(Number(c.yield_bunches_per_100ft) > 0)) continue;
        const sp = Number(c.in_row_spacing_in);
        if (!(sp > 0)) continue;
        const plantsRow = 1200 / sp;
        const bpp = Number(c.yield_bunches_per_100ft) / plantsRow;
        if (bpp > 1.0) offenders.push({ id: c.id, bpp });
    }
    assert.deepEqual(offenders, [], `Found implausible bunched roots: ${JSON.stringify(offenders)}`);
});

test('cropNormalization marks implausible >1 bunch/plant single-root crop as unknown confidence', () => {
    const badBeet = normalizeCropRecord({
        id: 'test_bad_beet',
        name: 'Bad Beet',
        category: 'Root',
        feed_class: 'light',
        yield_unit: 'bunches',
        yield_lbs_per_100ft: 75,
        yield_bunches_per_100ft: 938,
        in_row_spacing_in: 4,
        rows_per_30in_bed: 5,
        harvest_expectation: 'Reliable harvest',
    });
    assert.equal(badBeet.yield_confidence, 'unknown');
    assert.equal(getMarketableYieldPerPlant(badBeet), null);

    // Good normalized crop exposes explicit seed_rate_basis
    const goodCarrot = normalizeCropRecord(byId.get('carrot_nantes'));
    assert.equal(goodCarrot.seed_rate_basis, 'bed_100ft');
});

test('resolveCropPricing never applies $/lb prices to bunched crops', () => {
    const bunchedNoPrice = normalizeCropRecord({
        id: 'carrot_nantes', // exists in CROP_RETAIL_PRICES as $/lb!
        name: 'Carrot',
        category: 'Root',
        feed_class: 'light',
        yield_unit: 'bunches',
        yield_bunches_per_100ft: 100,
        wholesale_price_per_lb: 2.50,
        wholesale_price_per_bunch: null,
        in_row_spacing_in: 3,
        rows_per_30in_bed: 5,
    });
    const ws = resolveCropPricing(bunchedNoPrice, { channel: 'wholesale' });
    assert.equal(ws.unit, 'bunch');
    assert.equal(ws.source, 'category_estimate');
    assert.equal(ws.price, 2.50); // CATEGORY_WHOLESALE_BUNCH_ESTIMATE.Root, NOT $/lb wholesale

    const fm = resolveCropPricing(bunchedNoPrice, { channel: 'farmers_market' });
    assert.equal(fm.unit, 'bunch');
    assert.equal(fm.source, 'category_estimate');
    assert.equal(fm.price, 3.75); // 2.50 * 1.5, NOT CROP_RETAIL_PRICES.carrot_nantes ($/lb)
});

test('yieldCalculator respects yield_unit (no Math.max inflation across units)', () => {
    const src = read('src/services/yieldCalculator.js');
    assert.equal(src.includes('Math.max(revByLb, revByBunch)'), false);
    assert.ok(src.includes('succ.coverage_fraction ?? succ.coverage ?? 1.0'));
    assert.ok(src.includes('diffLocalDays(succ.start_date, succ.end_date)'));

    const match = src.match(/export function calculateRevenue\([\s\S]*?\n\}/);
    assert.ok(match);
    const calculateRevenue = new Function(
        'yieldLbs', 'yieldBunches', 'priceLb', 'priceBunch', 'yieldUnit',
        match[0].replace(/^export function calculateRevenue\([^\)]*\)\s*\{/, '').replace(/\}$/, '')
    );

    // 100ft carrot (lbs): 80 lbs * $2.50 = $200 (midpoint ~ $145–$160 after variance, NOT $3,535!)
    assert.equal(calculateRevenue(80, 100, 2.50, 3.00, 'lbs'), 200);
    // 100ft beet (bunches): 75 bunches * $3.25 = $243.75 (NOT $2,873!)
    assert.equal(calculateRevenue(75, 75, 2.50, 3.25, 'bunches'), 243.75);
});

test('seedRateCalculator unifies SeedOrderScreen and calendarGenerator across multi-row crops', () => {
    assert.equal(normalizeGerminationFraction(80), 0.8);
    assert.equal(normalizeGerminationFraction(0.8), 0.8);
    assert.equal(normalizeGerminationFraction(0), 0.8);

    const carrot = byId.get('carrot_nantes');
    const beet = byId.get('beet_chioggia');
    const arugula = byId.get('arugula_standard');

    const cReq = computeCropSeedRequirement(carrot, { bedLengthFt: 100, coverageFraction: 1.0 });
    const bReq = computeCropSeedRequirement(beet, { bedLengthFt: 100, coverageFraction: 1.0 });
    const aReq = computeCropSeedRequirement(arugula, { bedLengthFt: 100, coverageFraction: 1.0 });

    assert.equal(cReq.type, 'oz');
    assert.ok(Math.abs(cReq.val - 0.6) < 1e-6, `Expected carrot 0.6 oz, got ${cReq.val}`);
    assert.ok(Math.abs(bReq.val - 1.2) < 1e-6, `Expected beet 1.2 oz, got ${bReq.val}`);
    assert.ok(Math.abs(aReq.val - 0.6) < 1e-6, `Expected arugula 0.6 oz, got ${aReq.val}`);

    // Explicit row_100ft basis scales by rows_per_30in_bed
    const cRowReq = computeCropSeedRequirement(carrot, { bedLengthFt: 100, coverageFraction: 1.0, seedRateBasis: 'row_100ft' });
    assert.ok(Math.abs(cRowReq.val - 3.0) < 1e-6, `Expected row-basis carrot 3.0 oz, got ${cRowReq.val}`);

    // Consumers both import shared calculator
    const seedSrc = read('src/screens/SeedOrderScreen.js');
    assert.ok(seedSrc.includes("import { computeCropSeedRequirement } from '../services/seedRateCalculator';"));
    assert.ok(seedSrc.includes('succession.coverage_fraction ?? succession.coverage ?? 1.0'));

    const calSrc = read('src/services/calendarGenerator.js');
    assert.ok(calSrc.includes("import { computeCropSeedRequirement } from './seedRateCalculator';"));
});

test('Phase 4: GitHub Actions CI workflow exists and runs npm test + build:pwa', () => {
    const ci = read('.github/workflows/ci.yml');
    assert.ok(ci.includes('node-version: \'24\''));
    assert.ok(ci.includes('npm install --legacy-peer-deps'));
    assert.ok(ci.includes('npm test'));
    assert.ok(ci.includes('npm run build:pwa'));
    assert.ok(ci.includes('test ! -d dist/crops/crops'));
});

console.log(`\nPhase 3 & 4 tests complete: ${passed} passed, 0 failed.`);
