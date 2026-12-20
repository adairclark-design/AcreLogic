import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
    parseLocalDate,
    formatLocalDate,
    addLocalDays,
    diffLocalDays,
    todayLocalIso,
} from '../src/utils/dateUtils.js';
import {
    SHELTER_CONFIG,
    getShelterSpringOffset,
    getShelterFallExtension,
    buildEffectiveProfile,
} from '../src/services/shelterConfig.js';
import { getGrowthStage } from '../src/services/growthStageService.js';
import { computeReverseRevenuePlan } from '../src/services/reverseRevenueEngine.js';
import { normalizeCropRecord } from '../src/services/cropNormalization.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const rawCrops = JSON.parse(read('src/data/crops.json')).crops;

let passed = 0;
async function test(name, fn) {
    await fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
}

console.log('Running Phase 2 — Persistence, SQLite v3, DateUtils, Shelter & Calendar tests...');

// ─── 1. Real SQLite v2 → v3 block_id migration + cross-block isolation ───────
await test('SQLite v3: migrates v2 tables preserving legacy rows and keeps Block A & Block B bed 1 slot 1 distinct', () => {
    const dbSrc = read('src/services/database.js');
    assert.ok(dbSrc.includes("export const SQLITE_SCHEMA_VERSION = '3';"));
    assert.ok(dbSrc.includes('let _dbPromise = null;'));
    assert.ok(dbSrc.includes('PRAGMA foreign_keys = ON;'));
    assert.ok(dbSrc.includes('async function migrateBlockScopedTables(db)'));

    const ddlBed = dbSrc.match(/export const BED_ASSIGNMENTS_V3_DDL = `([\s\S]*?)`;/)[1];
    const ddlCal = dbSrc.match(/export const CALENDAR_ENTRIES_V3_DDL = `([\s\S]*?)`;/)[1];
    const ddlYld = dbSrc.match(/export const YIELD_ESTIMATES_V3_DDL = `([\s\S]*?)`;/)[1];

    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(`
        CREATE TABLE schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE crops (id TEXT PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE farm_plans (id TEXT PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE bed_assignments (
            id TEXT PRIMARY KEY,
            plan_id TEXT NOT NULL REFERENCES farm_plans(id) ON DELETE CASCADE,
            bed_number INTEGER NOT NULL,
            succession_slot INTEGER NOT NULL DEFAULT 1,
            crop_id TEXT REFERENCES crops(id),
            start_date TEXT,
            end_date TEXT,
            UNIQUE(plan_id, bed_number, succession_slot)
        );
        CREATE TABLE calendar_entries (
            id TEXT PRIMARY KEY,
            plan_id TEXT NOT NULL REFERENCES farm_plans(id) ON DELETE CASCADE,
            bed_number INTEGER NOT NULL,
            entry_date TEXT NOT NULL,
            action TEXT NOT NULL,
            crop_id TEXT REFERENCES crops(id)
        );
        CREATE TABLE yield_estimates (
            id TEXT PRIMARY KEY,
            plan_id TEXT NOT NULL REFERENCES farm_plans(id) ON DELETE CASCADE,
            bed_number INTEGER NOT NULL,
            crop_id TEXT REFERENCES crops(id),
            succession_slot INTEGER
        );
    `);

    db.prepare('INSERT INTO crops (id, name) VALUES (?, ?)').run('carrot_nantes', 'Carrot');
    db.prepare('INSERT INTO crops (id, name) VALUES (?, ?)').run('beet_chioggia', 'Beet');
    db.prepare('INSERT INTO farm_plans (id, name) VALUES (?, ?)').run('plan_1', 'Test Farm');
    db.prepare('INSERT INTO bed_assignments (id, plan_id, bed_number, succession_slot, crop_id) VALUES (?, ?, ?, ?, ?)')
        .run('legacy_bed_1', 'plan_1', 1, 1, 'carrot_nantes');

    // Run exact v3 migration pattern
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN TRANSACTION;');
    db.exec(ddlBed.replace('CREATE TABLE IF NOT EXISTS bed_assignments', 'CREATE TABLE bed_assignments_v3'));
    db.exec("INSERT INTO bed_assignments_v3 (id, plan_id, bed_number, succession_slot, crop_id, block_id) SELECT id, plan_id, bed_number, succession_slot, crop_id, '' FROM bed_assignments;");
    db.exec('DROP TABLE bed_assignments;');
    db.exec('ALTER TABLE bed_assignments_v3 RENAME TO bed_assignments;');

    db.exec(ddlCal.replace('CREATE TABLE IF NOT EXISTS calendar_entries', 'CREATE TABLE calendar_entries_v3'));
    db.exec('DROP TABLE calendar_entries;');
    db.exec('ALTER TABLE calendar_entries_v3 RENAME TO calendar_entries;');

    db.exec(ddlYld.replace('CREATE TABLE IF NOT EXISTS yield_estimates', 'CREATE TABLE yield_estimates_v3'));
    db.exec('DROP TABLE yield_estimates;');
    db.exec('ALTER TABLE yield_estimates_v3 RENAME TO yield_estimates;');
    db.exec('COMMIT;');
    db.exec('PRAGMA foreign_keys = ON;');

    // Legacy row preserved with block_id = ''
    const legacyRow = db.prepare('SELECT block_id, crop_id FROM bed_assignments WHERE id = ?').get('legacy_bed_1');
    assert.equal(legacyRow.block_id, '');
    assert.equal(legacyRow.crop_id, 'carrot_nantes');

    // Insert Block A & Block B BOTH at bed 1, slot 1
    const ins = db.prepare('INSERT OR REPLACE INTO bed_assignments (id, plan_id, block_id, bed_number, succession_slot, crop_id) VALUES (?, ?, ?, ?, ?, ?)');
    ins.run('bed_plan_1_blockA_1_1', 'plan_1', 'blockA', 1, 1, 'carrot_nantes');
    ins.run('bed_plan_1_blockB_1_1', 'plan_1', 'blockB', 1, 1, 'beet_chioggia');

    const rows = db.prepare('SELECT block_id, crop_id FROM bed_assignments WHERE plan_id = ? AND bed_number = 1 AND succession_slot = 1 ORDER BY block_id').all('plan_1');
    assert.equal(rows.length, 3, 'Legacy, Block A, and Block B must all coexist');
    assert.deepEqual(
        rows.map(r => [r.block_id, r.crop_id]),
        [['', 'carrot_nantes'], ['blockA', 'carrot_nantes'], ['blockB', 'beet_chioggia']]
    );

    const fkErrors = db.prepare('PRAGMA foreign_key_check;').all();
    assert.equal(fkErrors.length, 0, 'Zero foreign key violations after v3 migration');
    db.close();
});

// ─── 2. Atomic crops rebuild + seed invariant ────────────────────────────────
await test('SQLite v3: crops rebuild and seed happen inside one single transaction', () => {
    const dbSrc = read('src/services/database.js');
    const fnStart = dbSrc.indexOf('async function migrateAndSeedCrops(db)');
    const fnEnd = dbSrc.indexOf('async function migrateBlockScopedTables(db)');
    const fn = dbSrc.slice(fnStart, fnEnd);
    const beginMatches = fn.match(/BEGIN TRANSACTION;/g) || [];
    const commitMatches = fn.match(/COMMIT;/g) || [];
    assert.equal(beginMatches.length, 1, 'rebuild + seed must share one single BEGIN TRANSACTION');
    assert.equal(commitMatches.length, 1, 'rebuild + seed must share one single COMMIT');
    assert.ok(fn.indexOf('ALTER TABLE crops_v2 RENAME TO crops;') < fn.indexOf('INSERT OR REPLACE INTO schema_meta'));
});

// ─── 3. dateUtils.js DST, leap day & Southern Hemisphere ─────────────────────
await test('dateUtils: handles DST, leap year 2028-02-29, impossible 2026-02-29, and Dec 31 crossing', () => {
    assert.deepEqual(parseLocalDate('2028-02-29'), { y: 2028, m: 2, d: 29 });
    assert.equal(parseLocalDate('2026-02-29'), null);
    assert.equal(addLocalDays('2026-03-07', 2), '2026-03-09'); // US spring-forward DST weekend
    assert.equal(addLocalDays('2026-11-01', 1), '2026-11-02'); // US fall-back DST weekend
    assert.equal(diffLocalDays('2026-03-07', '2026-03-09'), 2);
    assert.equal(diffLocalDays('2026-12-20', '2027-01-10'), 21);
    assert.equal(formatLocalDate(parseLocalDate('2028-02-29')), '2028-02-29');
    assert.equal(todayLocalIso(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

// ─── 4. climateService.js Southern Hemisphere & frost-free invariants ────────
await test('climateService: Southern Hemisphere Dec-Feb is warm, frost-free preserves null frost dates', () => {
    const src = read('src/services/climateService.js');
    assert.ok(src.includes("import {\n    parseLocalDate,\n    addLocalDays,\n    diffLocalDays,\n    todayLocalIso,\n} from '../utils/dateUtils';"));
    assert.ok(src.includes('if (month === 12 || month <= 2) return \'warm\';'));
    assert.ok(src.includes('last_frost_date: lastFrost'));
    assert.equal(src.includes('raw.last_frost_date ?? `${new Date().getFullYear()}-04-15`'), false);
    assert.equal(src.includes('raw.first_frost_date ?? `${new Date().getFullYear()}-10-15`'), false);

    // Execute extracted pure getSeasonClass
    const fnMatch = src.match(/export function getSeasonClass\(dateStr, lat\)\s*\{[\s\S]*?\n\}/);
    assert.ok(fnMatch);
    const getSeasonClass = new Function(
        'parseLocalDate', 'dateStr', 'lat',
        fnMatch[0].replace(/^export function getSeasonClass\(dateStr, lat\)\s*\{/, '').replace(/\}$/, '')
    );
    assert.equal(getSeasonClass(parseLocalDate, '2026-01-15', -33.8), 'warm');
    assert.equal(getSeasonClass(parseLocalDate, '2026-07-15', -33.8), 'cool');
    assert.equal(getSeasonClass(parseLocalDate, '2026-07-15', 45.5), 'warm');
    assert.equal(getSeasonClass(parseLocalDate, '2026-01-15', 45.5), 'cool');
});

// ─── 5. growthStageService.js 100% boundary fix ──────────────────────────────
await test('growthStageService: pct === 100 and 100.5 return Harvest Now (never Germinating)', () => {
    const s100 = getGrowthStage({ crop_id: 'x', name: 'Carrot', start_date: '2026-05-01', dtm: 50 }, '2026-06-20');
    assert.equal(s100.badge, '🚨 Harvest Now');
    assert.equal(s100.urgent, true);

    const s1005 = getGrowthStage({ crop_id: 'x', name: 'Tomato', start_date: '2026-05-01', dtm: 200 }, '2026-11-18');
    assert.equal(s1005.badge, '🚨 Harvest Now');
    assert.equal(s1005.urgent, true);

    const s90 = getGrowthStage({ crop_id: 'x', name: 'Beet', start_date: '2026-05-01', dtm: 100 }, '2026-07-30');
    assert.equal(s90.badge, '🔜 Almost Ready');
    assert.equal(s90.urgent, false);
});

// ─── 6. reverseRevenueEngine.js custom window + indoor lead time ─────────────
await test('reverseRevenueEngine: custom window keeps exact Apr 15 start for carrot/beet/tomato', () => {
    const findCrop = (needle) => rawCrops.find(c => c.id.includes(needle));
    const fixtures = [findCrop('carrot_nantes'), findCrop('beet_chioggia'), findCrop('tomato_sungold') || findCrop('tomato')].filter(Boolean);
    assert.ok(fixtures.length >= 2);
    const result = computeReverseRevenuePlan({
        targetRevenueDollars: 5000,
        selectedCropIds: fixtures.map(c => c.id),
        crops: fixtures,
        climate: {
            climateState: 'frost_defined',
            customWindowStart: '2026-04-15',
            customWindowEnd: '2026-10-15',
        },
    });
    for (const row of result.primaryPlan) {
        assert.equal(row.plantingDates[0].plantDate, '2026-04-15', `${row.cropName} must plant on exact custom start 2026-04-15`);
    }
});

await test('reverseRevenueEngine: revenue-eligible crops with seed_start_weeks_before_transplant > 0 emit indoorStartDate', () => {
    const normalized = rawCrops.map(normalizeCropRecord).filter(Boolean);
    const eligibleTp = normalized.filter(c =>
        c.production_type !== 'cover_crop' &&
        c.production_type !== 'cut_flower' &&
        c.production_type !== 'vegetative' &&
        c.yield_confidence !== 'unknown' &&
        Number(c.seed_start_weeks_before_transplant) > 0 &&
        Number(c.dtm) > 0 &&
        Number(c.dtm) <= 180
    );
    assert.ok(eligibleTp.length >= 50, `Expected >=50 eligible transplant crops, found ${eligibleTp.length}`);

    let indoorProduced = 0;
    let sampled = 0;
    for (const crop of eligibleTp.slice(0, 60)) {
        const res = computeReverseRevenuePlan({
            targetRevenueDollars: 2000,
            selectedCropIds: [crop.id],
            crops: [crop],
            climate: { climateState: 'custom', customWindowStart: '2026-04-15', customWindowEnd: '2026-10-15' },
        });
        if (res.primaryPlan.length > 0) {
            sampled += 1;
            const w = res.primaryPlan[0].plantingDates[0];
            if (w.indoorStartDate) indoorProduced += 1;
        }
    }
    assert.ok(sampled > 0);
    assert.equal(indoorProduced, sampled, 'Every sampled transplant crop with lead weeks must emit indoorStartDate');

    // Purchased starts must bypass indoor seeding date
    const startsRes = computeReverseRevenuePlan({
        targetRevenueDollars: 2000,
        selectedCropIds: [eligibleTp[0].id],
        crops: [eligibleTp[0]],
        climate: { climateState: 'custom', customWindowStart: '2026-04-15', customWindowEnd: '2026-10-15' },
        startMethodOverrides: { [eligibleTp[0].id]: 'purchased_starts' },
    });
    if (startsRes.primaryPlan.length > 0) {
        assert.equal(startsRes.primaryPlan[0].plantingDates[0].indoorStartDate, null);
    }
});

// ─── 7. shelterConfig + successionEngine + BedWorkspace + BlockDetail + AI ───
await test('shelterConfig: single-source offsets & idempotent buildEffectiveProfile prevent double-extension', () => {
    assert.equal(getShelterSpringOffset('none'), 0);
    assert.equal(getShelterSpringOffset('rowCover'), -7);
    assert.equal(getShelterSpringOffset('greenhouse'), -21);
    assert.equal(getShelterFallExtension('greenhouse'), 21);
    assert.equal(SHELTER_CONFIG.rowCover.totalExtensionDays, 14);
    assert.equal(SHELTER_CONFIG.greenhouse.totalExtensionDays, 42);

    const base = { frost_free_days: 170, last_frost_date: '2026-04-15', first_frost_date: '2026-10-02' };
    const once = buildEffectiveProfile(base, 'greenhouse');
    assert.equal(once.frost_free_days, 212);
    assert.equal(once.last_frost_date, '2026-03-25');
    assert.equal(once.first_frost_date, '2026-10-23');
    assert.equal(once._shelterApplied, 'greenhouse');

    // Applying again is idempotent (no double-extension)
    const twice = buildEffectiveProfile(once, 'greenhouse');
    assert.equal(twice.frost_free_days, 212);
    assert.equal(twice.last_frost_date, '2026-03-25');

    // Frost-free profile preserves null frost dates
    const ff = buildEffectiveProfile({ frost_free_days: 365, last_frost_date: null, first_frost_date: null, is_frost_free: true }, 'rowCover');
    assert.equal(ff.last_frost_date, null);
    assert.equal(ff.first_frost_date, null);
});

await test('successionEngine, BedWorkspace, BlockDetail, and AIPlanGeneratorModal honor single-source shelter & strict matching', () => {
    const se = read('src/services/successionEngine.js');
    assert.ok(se.includes("const alreadyExtended = Boolean(farmProfile?._shelterApplied && farmProfile._shelterApplied !== 'none');"));
    assert.ok(se.includes('if (forceIncludeCropId)'));
    assert.ok(se.includes('const best = candidates.find(c => c.fits) ?? null;'));
    assert.equal(se.includes('candidates.find(c => c.fits) ?? candidates[0]'), false);
    assert.ok(se.includes('if (Number(farmProfile?.lat) < 0)'));

    const ws = read('src/screens/BedWorkspaceScreen.js');
    assert.ok(ws.includes('buildSharedEffectiveProfile(profile, shelterType, activeYear)'));
    assert.equal(ws.includes("type === 'greenhouse' ? -42 : type === 'rowCover' ? -14 : 0"), false);
    assert.ok(ws.includes('getShelterSpringOffset(shelterType) - getShelterSpringOffset(prevShelter)'));

    const bd = read('src/screens/BlockDetailScreen.js');
    assert.ok(bd.includes('getShelterSpringOffset(type) - getShelterSpringOffset(prevShelter)'));

    const ai = read('src/components/AIPlanGeneratorModal.js');
    assert.equal(ai.includes('.slice(0, 4)'), false, 'Ambiguous 4-char prefix match must be removed');
    assert.equal(ai.includes('?? candidates[0]'), false, 'AI modal must not silently substitute candidates[0]');
});

// ─── 8. seedPriceStore canonical ID keying & farm_total scoping ──────────────
await test('seedPriceStore keys by canonical cropId; persistence & FarmSatelliteScreen scope farm boundary by planId', () => {
    const sps = read('src/services/seedPriceStore.js');
    assert.ok(sps.includes('const canonicalId = resolveCropId(item.cropId);'));
    assert.equal(sps.includes('nameToId[item.name]'), false);

    const pers = read('src/services/persistence.js');
    assert.ok(pers.includes("export function getFarmBoundaryKey(planId)"));
    assert.ok(pers.includes('if (scopedBoundaryKey !== \'farm_total\') keysToClean.add(scopedBoundaryKey);'));

    const sat = read('src/screens/FarmSatelliteScreen.js');
    assert.ok(sat.includes('const farmKey = getFarmBoundaryKey(planId);'));
    assert.ok(sat.includes('savePolygon(farmKeyRef.current,'));
    assert.ok(sat.includes('const savedBoundary = polygons[farmKeyRef.current]'));
});

console.log(`\nPhase 2 tests complete: ${passed} passed, 0 failed.`);
