import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeReverseRevenuePlan } from '../src/services/reverseRevenueEngine.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running Wave 4 — Reverse-Engineer Revenue UI & Integration tests...');

test('MarketModeSelectScreen and RevenuePlannerScreen exist and are registered in AppNavigator', () => {
  const nav = read('src/navigation/AppNavigator.js');
  assert.ok(fs.existsSync(path.join(ROOT, 'src/screens/MarketModeSelectScreen.js')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/screens/RevenuePlannerScreen.js')));
  assert.ok(nav.includes('name="MarketModeSelector"'));
  assert.ok(nav.includes('name="RevenuePlanner"'));
});

test('RoleSelectScreen acts as unified Quick-Start hub routing directly to RevenuePlanner and FarmDesigner', () => {
  const src = read('src/screens/RoleSelectScreen.js');
  assert.ok(src.includes('QuickLocationBar'), 'Must embed QuickLocationBar');
  assert.ok(src.includes("navigation.navigate('RevenuePlanner'"));
  assert.ok(src.includes("navigation.navigate('FarmDesigner'"));
  assert.ok(src.includes("navigation.navigate('FarmPlanList')"));
  assert.ok(src.includes("navigation.navigate('Location')"));
});

test('FarmPlanListScreen replaces dead Existing Plans card with live Revenue Goal card', () => {
  const src = read('src/screens/FarmPlanListScreen.js');
  assert.equal(src.includes('title="Existing Plans"'), false);
  assert.ok(src.includes('title="Revenue Goal"'));
  assert.ok(src.includes("navigation.navigate('RevenuePlanner')"));
});

test('GlobalNavBar includes Revenue Goal tab and tolerates null planId/farmProfile', () => {
  const src = read('src/components/GlobalNavBar.js');
  assert.ok(src.includes("route: 'RevenuePlanner'"));
  assert.ok(src.includes('planId: planId ?? null'));
  assert.ok(src.includes('farmProfile: farmProfile ?? null'));
});

test('YieldSummaryScreen includes shortcut to RevenuePlanner', () => {
  const src = read('src/screens/YieldSummaryScreen.js');
  assert.ok(src.includes("navigation.navigate('RevenuePlanner'"));
});

test('planExporter exports exportRevenuePlan with minimal planting/spacing HTML and zero bed diagrams', () => {
  const src = read('src/services/planExporter.js');
  assert.ok(src.includes('export async function exportRevenuePlan('));
  assert.ok(src.includes('export function buildRevenuePlanHTML('));
  assert.ok(src.includes('Season Planting &amp; Spacing Plan'));
  assert.ok(src.includes('In-Row Spacing'));
  assert.ok(src.includes('Row Spacing'));
  assert.ok(src.includes('Planting Dates / Waves'));
  assert.ok(src.includes('Estimate Only'));

  // Extract & execute HTML builder check via static check for XSS escaping and no bed diagram
  const fnStart = src.indexOf('export function buildRevenuePlanHTML');
  const fnEnd = src.indexOf('// ─── Public exports');
  const fnBody = src.slice(fnStart, fnEnd);
  assert.ok(fnBody.includes('escHtml('), 'buildRevenuePlanHTML must escape HTML strings');
  assert.equal(/bed-diagram|bedLayout|bedWidthFt|bedCount/i.test(fnBody), false, 'PDF must NOT contain bed diagrams or forced bed counts');
});

test('persistence exports versioned revenue draft helpers while preserving scalar acrelogic_revenue_goal', () => {
  const src = read('src/services/persistence.js');
  assert.ok(src.includes("REVENUE_PLAN_DRAFT: 'acrelogic_revenue_plan'"));
  assert.ok(src.includes('export function saveRevenuePlanDraft('));
  assert.ok(src.includes('export function loadRevenuePlanDraft('));
  assert.ok(src.includes('export function clearRevenuePlanDraft('));
  assert.ok(src.includes('wrapVersionedPayload('));
  assert.ok(src.includes('unwrapVersionedPayload('));
  assert.ok(src.includes('saveRevenueGoal('));
  assert.ok(src.includes('loadRevenueGoal()'));
});

test('RevenuePlannerScreen enforces MVP defaults, creator guardrail, and clean Farm Designer handoff', () => {
  const src = read('src/screens/RevenuePlannerScreen.js');
  assert.ok(src.includes('computeReverseRevenuePlan('));
  assert.ok(src.includes('getRevenueEligibleCrops({ includeFlowers: false })'));
  assert.ok(src.includes("id: 'farmers_market'"));
  assert.ok(src.includes("id: 'wholesale'"));
  assert.equal(/id:\s*['"]csa['"]/.test(src), false, 'CSA channel must remain disabled in UI');
  assert.ok(src.includes("useState(false)") && src.includes('showOptionalTools'), 'Optional tools must default collapsed');
  assert.ok(src.includes('showFineTune'), 'Fine-tune mix & prices accordion must exist');
  assert.ok(src.includes('createFarmPlan(') && src.includes('savePlanCrops('), 'Farm Designer handoff must create/resolve planId and save crops');
  assert.equal(src.includes('2026-01-15'), false, 'Must NEVER invent Jan 15 growing window');
  assert.equal(src.includes('2026-12-15'), false, 'Must NEVER invent Dec 15 growing window');
});

test('end-to-end sample 7-crop RevenuePlanner payload computes valid primaryPlan', () => {
  const crops = JSON.parse(read('src/data/crops.json')).crops;
  const seven = [
    'carrot_nantes', 'lettuce_buttercrunch', 'tomato_cherokee_purple',
    'broccoli_belstar', 'basil_genovese', 'radish_french_breakfast', 'beet_detroit_dark_red',
  ].filter(id => crops.some(c => c.id === id));
  const res = computeReverseRevenuePlan({
    targetRevenueDollars: 30000,
    selectedCropIds: seven,
    crops,
    strategy: 'balanced',
    channel: 'farmers_market',
    climate: { climateState: 'frost_defined', lastSpringFrost: '2026-04-15', firstFallFrost: '2026-10-15' },
  });
  assert.equal(res.status, 'ok');
  assert.equal(res.allocatedRevenueCents, 3000000);
  assert.ok(res.primaryPlan.length >= 5);
  for (const row of res.primaryPlan) {
    assert.ok(row.totalPlants > 0 && Number.isInteger(row.totalPlants));
    assert.ok(row.inRowSpacingIn > 0 && row.rowSpacingIn > 0);
    assert.ok(row.plantingDates.length >= 1);
  }
});

console.log(`\nWave 4 PASSED: ${passed}/${passed} tests`);
