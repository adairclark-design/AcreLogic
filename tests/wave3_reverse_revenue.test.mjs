import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeReverseRevenuePlan,
  parseLocalDate,
  addLocalDays,
  diffLocalDays,
  distributeIntegerByWeights,
} from '../src/services/reverseRevenueEngine.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const rawCrops = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/crops.json'), 'utf8')).crops;

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running Wave 3A — Reverse-Engineer Revenue Engine tests...');

// 1. Property-based exact cent sum & integer plants invariant across 50 random cases
test('50 randomized cases satisfy exact cent sum, integer plants, wave sum, and creator guardrail', () => {
  const pool = [
    'carrot_nantes',
    'lettuce_buttercrunch',
    'tomato_cherokee_purple',
    'broccoli_belstar',
    'basil_genovese',
    'radish_french_breakfast',
    'garlic_music',
    'pepper_california_wonder',
    'zucchini_black_beauty',
    'beet_detroit_dark_red',
    'kale_lacinato',
    'scallion_evergreen',
  ].filter(id => rawCrops.some(c => c.id === id));

  assert.ok(pool.length >= 7, 'Need at least 7 test crops in catalog');

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  for (let i = 0; i < 50; i++) {
    const count = 1 + Math.floor(rand() * Math.min(12, pool.length));
    const shuffled = [...pool].sort(() => rand() - 0.5);
    const selected = shuffled.slice(0, count);
    const target = Math.round((50 + rand() * 249950) * 100) / 100;
    const strategy = rand() < 0.5 ? 'balanced' : 'space_efficient';
    const channel = rand() < 0.5 ? 'farmers_market' : 'wholesale';

    // Apply random locks including edge cases
    const lockedWeights = {};
    if (i % 5 === 0) {
      // All locked
      selected.forEach(id => { lockedWeights[id] = 0.05 + rand() * 0.5; });
    } else if (i % 5 === 1 && selected.length >= 2) {
      // 1 unlocked
      selected.slice(0, -1).forEach(id => { lockedWeights[id] = 0.1; });
    } else if (i % 5 === 2 && selected.length >= 2) {
      // Zero-weight lock
      lockedWeights[selected[0]] = 0;
    } else if (i % 5 === 3 && selected.length >= 3) {
      // Excess lock > 100%
      selected.slice(0, 2).forEach(id => { lockedWeights[id] = 0.7; });
    }

    const plan = computeReverseRevenuePlan({
      targetRevenueDollars: target,
      selectedCropIds: selected,
      crops: rawCrops,
      strategy,
      channel,
      lockedWeights,
      climate: {
        climateState: 'frost_defined',
        lastSpringFrost: '2026-04-15',
        firstFallFrost: '2026-10-15',
      },
    });

    if (plan.primaryPlan.length > 0) {
      const targetCents = Math.round(target * 100);
      assert.equal(plan.targetRevenueCents, targetCents);
      assert.equal(plan.allocatedRevenueCents, targetCents, `Case ${i}: allocated cents must equal target cents`);

      const detailSum = plan.primaryPlan.reduce((s, item) => s + plan.detailsByCrop[item.cropId].allocatedRevenueCents, 0);
      assert.equal(detailSum, targetCents, `Case ${i}: per-crop cents must sum exactly to target`);

      let projSum = 0;
      for (const item of plan.primaryPlan) {
        assert.ok(Number.isInteger(item.totalPlants) && item.totalPlants >= 0);
        assert.ok(Number.isFinite(item.inRowSpacingIn) && item.inRowSpacingIn > 0);
        assert.ok(Number.isFinite(item.rowSpacingIn) && item.rowSpacingIn > 0);

        const waveSum = item.plantingDates.reduce((s, w) => s + w.plantsInWave, 0);
        assert.equal(waveSum, item.totalPlants, `Case ${i}: wave sum must equal totalPlants for ${item.cropId}`);

        const d = plan.detailsByCrop[item.cropId];
        assert.equal(d.projectedRevenueCents, item.totalPlants * d.expectedRevenuePerPlantCents);
        projSum += d.projectedRevenueCents;

        // Creator guardrail: NO bed counts, NO revenue fields on primaryPlan items
        const allowedKeys = new Set(['cropId', 'cropName', 'variety', 'category', 'totalPlants', 'inRowSpacingIn', 'rowSpacingIn', 'plantingDates']);
        for (const k of Object.keys(item)) {
          assert.ok(allowedKeys.has(k), `Unexpected non-minimal key "${k}" on primaryPlan`);
        }
      }
      assert.equal(plan.projectedRevenueCents, projSum);
      assert.equal(plan.isEstimateOnly, true);
    }
  }
});

// 2. Zero feasible cycles when dtm > windowDays
test('zero feasible cycles when crop dtm exceeds growing window', () => {
  const synthCrops = [
    {
      id: 'slow_crop',
      name: 'Slow Crop',
      category: 'Nightshade',
      dtm: 120,
      harvest_window_days: 30,
      in_row_spacing_in: 24,
      rows_per_30in_bed: 1,
      row_spacing_in: 36,
      yield_lbs_per_100ft: 100,
      yield_unit: 'lbs',
      harvest_expectation: '100 lbs per 100ft',
      wholesale_price_per_lb: 3.0,
      germination_rate_pct: 85,
    },
    {
      id: 'fast_crop',
      name: 'Fast Radish',
      category: 'Root',
      dtm: 28,
      harvest_window_days: 14,
      in_row_spacing_in: 2,
      rows_per_30in_bed: 4,
      row_spacing_in: 12,
      yield_lbs_per_100ft: 50,
      yield_unit: 'lbs',
      harvest_expectation: '50 lbs per 100ft',
      wholesale_price_per_lb: 2.5,
      germination_rate_pct: 90,
      supports_succession: true,
      succession_interval_days: 14,
    },
  ];

  const plan = computeReverseRevenuePlan({
    targetRevenueDollars: 1000,
    selectedCropIds: ['slow_crop', 'fast_crop'],
    crops: synthCrops,
    channel: 'wholesale',
    climate: {
      climateState: 'frost_defined',
      lastSpringFrost: '2026-05-01',
      firstFallFrost: '2026-07-30', // 90-day window
    },
  });

  assert.equal(plan.detailsByCrop.slow_crop.status, 'infeasible');
  assert.equal(plan.detailsByCrop.slow_crop.waves.length, 0);
  assert.equal(plan.detailsByCrop.slow_crop.allocatedRevenueCents, 0);
  assert.equal(plan.primaryPlan.length, 1);
  assert.equal(plan.primaryPlan[0].cropId, 'fast_crop');
  assert.equal(plan.allocatedRevenueCents, 100000);
});

// 3. Calendar edge cases: Southern Hemisphere crossing Dec 31, leap year, prior-year indoor start, unknown & frost_free
test('handles Southern Hemisphere Dec 31 crossing, Feb 29 leap year, prior-year indoor start, unknown & frost_free', () => {
  assert.deepEqual(parseLocalDate('2028-02-29'), { y: 2028, m: 2, d: 29 });
  assert.equal(parseLocalDate('2026-02-29'), null);
  assert.equal(addLocalDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addLocalDays('2028-02-28', 2), '2028-03-01');
  assert.equal(addLocalDays('2026-01-31', 1), '2026-02-01');
  assert.equal(diffLocalDays('2026-10-15', '2027-04-15'), 182);

  // Prior-year indoor start & Southern Hemisphere crossing Dec 31
  const synth = [{
    id: 'early_pepper',
    name: 'Pepper',
    category: 'Nightshade',
    dtm: 75,
    indoor_start_weeks: 8,
    planting_method: 'transplant',
    in_row_spacing_in: 18,
    row_spacing_in: 24,
    yield_lbs_per_100ft: 120,
    yield_unit: 'lbs',
    harvest_expectation: '120 lbs',
    wholesale_price_per_lb: 3.0,
    germination_rate_pct: 80,
  }];

  const shPlan = computeReverseRevenuePlan({
    targetRevenueDollars: 2000,
    selectedCropIds: ['early_pepper'],
    crops: synth,
    climate: {
      climateState: 'frost_defined',
      lastSpringFrost: '2026-10-15',
      firstFallFrost: '2027-04-15',
    },
  });
  const shWave = shPlan.detailsByCrop.early_pepper.waves[0];
  assert.ok(shWave.plantDate.startsWith('2026-10-'), `Expected Oct 2026 plantDate, got ${shWave.plantDate}`);
  assert.ok(shWave.harvestStartDate.startsWith('2027-01-'), `Expected Jan 2027 harvestStartDate, got ${shWave.harvestStartDate}`);

  // Prior-year indoor start (Jan planting minus 8 weeks => Nov prior year)
  const pyPlan = computeReverseRevenuePlan({
    targetRevenueDollars: 1000,
    selectedCropIds: ['early_pepper'],
    crops: synth,
    climate: {
      climateState: 'frost_defined',
      lastSpringFrost: '2026-01-10',
      firstFallFrost: '2026-10-10',
    },
  });
  assert.ok(pyPlan.detailsByCrop.early_pepper.waves[0].indoorStartDate.startsWith('2025-11-'));

  // Unknown climate => relative schedule (NO invented Jan 15 - Dec 15!)
  const unkPlan = computeReverseRevenuePlan({
    targetRevenueDollars: 1000,
    selectedCropIds: ['early_pepper'],
    crops: synth,
    climate: { climateState: 'unknown' },
  });
  assert.equal(unkPlan.isRelativeSchedule, true);
  assert.equal(unkPlan.primaryPlan[0].plantingDates[0].plantDate, null);
  assert.ok(unkPlan.primaryPlan[0].plantingDates[0].label.startsWith('Week '));

  // Frost-free without custom window => relative schedule + explicit warning
  const ffPlan = computeReverseRevenuePlan({
    targetRevenueDollars: 1000,
    selectedCropIds: ['early_pepper'],
    crops: synth,
    climate: { climateState: 'frost_free' },
  });
  assert.equal(ffPlan.isRelativeSchedule, true);
  assert.ok(ffPlan.warnings.some(w => w.toLowerCase().includes('frost-free')));
});

// 4. Pricing precedence, $0 stored prices, CSA rejection
test('enforces strict price precedence, blocks CSA, and guards $0 stored prices', () => {
  assert.throws(
    () => computeReverseRevenuePlan({
      targetRevenueDollars: 5000,
      selectedCropIds: ['carrot_nantes'],
      crops: rawCrops,
      channel: 'csa',
    }),
    /CSA channel is disabled/
  );

  const overrideLow = computeReverseRevenuePlan({
    targetRevenueDollars: 1000,
    selectedCropIds: ['carrot_nantes'],
    crops: rawCrops,
    channel: 'farmers_market',
    priceOverrides: { carrot_nantes: 1.25 },
    climate: { climateState: 'frost_defined', lastSpringFrost: '2026-04-01', firstFallFrost: '2026-10-01' },
  });
  assert.equal(overrideLow.detailsByCrop.carrot_nantes.priceSource, 'user_override');
  assert.equal(overrideLow.detailsByCrop.carrot_nantes.effectivePrice, 1.25);

  // Zero-price crops (comfrey/tyfon) must never produce $0/NaN revenue per plant
  const zeroCheckIds = ['comfrey', 'tyfon'].filter(id => rawCrops.some(c => c.id === id));
  if (zeroCheckIds.length > 0) {
    const zp = computeReverseRevenuePlan({
      targetRevenueDollars: 1000,
      selectedCropIds: zeroCheckIds,
      crops: rawCrops,
      climate: { climateState: 'frost_defined', lastSpringFrost: '2026-04-01', firstFallFrost: '2026-10-01' },
    });
    for (const item of zp.primaryPlan) {
      const d = zp.detailsByCrop[item.cropId];
      assert.ok(Number.isFinite(d.expectedRevenuePerPlantCents) && d.expectedRevenuePerPlantCents > 0);
    }
  }
});

// 5. Vegetative & purchased starts bypass seed germination
test('vegetative crops and purchased starts bypass seed germination', () => {
  const synth = [
    {
      id: 'garlic_test',
      name: 'Garlic',
      category: 'Allium',
      planting_method: 'clove',
      dtm: 90,
      in_row_spacing_in: 6,
      row_spacing_in: 12,
      yield_lbs_per_100ft: 40,
      yield_unit: 'lbs',
      harvest_expectation: '40 lbs',
      wholesale_price_per_lb: 6.0,
      germination_rate_pct: 50, // should be IGNORED for vegetative cloves
    },
    {
      id: 'tomato_test',
      name: 'Tomato',
      category: 'Nightshade',
      planting_method: 'transplant',
      dtm: 75,
      in_row_spacing_in: 24,
      row_spacing_in: 36,
      yield_lbs_per_100ft: 150,
      yield_unit: 'lbs',
      harvest_expectation: '150 lbs',
      wholesale_price_per_lb: 3.0,
      germination_rate_pct: 50,
    },
  ];

  const plan = computeReverseRevenuePlan({
    targetRevenueDollars: 1000,
    selectedCropIds: ['garlic_test', 'tomato_test'],
    crops: synth,
    channel: 'wholesale',
    startMethodOverrides: { tomato_test: 'purchased_starts' },
    climate: { climateState: 'frost_defined', lastSpringFrost: '2026-04-01', firstFallFrost: '2026-10-01' },
  });

  assert.equal(plan.detailsByCrop.garlic_test.seedsToSow, null);
  assert.ok(plan.detailsByCrop.garlic_test.startsOrPropagulesNeeded > 0);
  assert.equal(plan.detailsByCrop.tomato_test.seedsToSow, null);
  assert.ok(plan.detailsByCrop.tomato_test.startsOrPropagulesNeeded > 0);
});

// 6. Conservative mode (-20% yield) increases plant count ~25% while keeping allocatedRevenueCents identical
test('conservative mode increases required plants without changing allocated revenue', () => {
  const base = computeReverseRevenuePlan({
    targetRevenueDollars: 5000,
    selectedCropIds: ['carrot_nantes'],
    crops: rawCrops,
    conservativeMode: false,
    climate: { climateState: 'frost_defined', lastSpringFrost: '2026-04-01', firstFallFrost: '2026-10-01' },
  });
  const cons = computeReverseRevenuePlan({
    targetRevenueDollars: 5000,
    selectedCropIds: ['carrot_nantes'],
    crops: rawCrops,
    conservativeMode: true,
    climate: { climateState: 'frost_defined', lastSpringFrost: '2026-04-01', firstFallFrost: '2026-10-01' },
  });

  assert.equal(base.allocatedRevenueCents, cons.allocatedRevenueCents);
  const ratio = cons.primaryPlan[0].totalPlants / base.primaryPlan[0].totalPlants;
  assert.ok(ratio > 1.2 && ratio < 1.32, `Expected ~1.25x plants in conservative mode, got ${ratio.toFixed(3)}`);
});

// 7. Peak concurrent occupancy on overlapping waves
test('computes peak concurrent plants accurately for overlapping succession waves', () => {
  const synth = [{
    id: 'overlapping_greens',
    name: 'Overlapping Greens',
    category: 'Greens',
    dtm: 45,
    harvest_window_days: 30,
    supports_succession: true,
    succession_interval_days: 14,
    in_row_spacing_in: 6,
    row_spacing_in: 12,
    yield_lbs_per_100ft: 60,
    yield_unit: 'lbs',
    harvest_expectation: '60 lbs',
    wholesale_price_per_lb: 4.0,
    germination_rate_pct: 90,
  }];

  const plan = computeReverseRevenuePlan({
    targetRevenueDollars: 2000,
    selectedCropIds: ['overlapping_greens'],
    crops: synth,
    channel: 'wholesale',
    climate: { climateState: 'frost_defined', lastSpringFrost: '2026-04-01', firstFallFrost: '2026-08-01' },
  });
  const d = plan.detailsByCrop.overlapping_greens;
  assert.ok(d.waves.length >= 3, `Expected >= 3 waves, got ${d.waves.length}`);
  const avgPerWave = d.waves.reduce((s, w) => s + w.plantsInWave, 0) / d.waves.length;
  assert.ok(d.peakConcurrentPlants > avgPerWave * 1.5, `Peak concurrent (${d.peakConcurrentPlants}) must reflect overlapping waves (avg ${avgPerWave})`);
});

// 8. distributeIntegerByWeights unit check
test('distributeIntegerByWeights sums exactly to target integer', () => {
  const dist = distributeIntegerByWeights(100001, [1, 1, 1]);
  assert.equal(dist.reduce((s, x) => s + x, 0), 100001);
  assert.deepEqual(dist, [33334, 33334, 33333]);
});

console.log(`\nWave 3A PASSED: ${passed}/${passed} tests`);
