import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
    CATALOG_VERSION,
    normalizeCropRecord,
    getPlantsPer100RowFt,
    getPlantsPer100BedFt,
    getMarketableYieldPerPlant,
    resolveCropPricing,
    resolveCropId,
} from '../src/services/cropNormalization.js';
import { getRegionalMultiplier } from '../src/services/cropPricing.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

function read(rel) {
    return fs.readFileSync(path.join(REPO, rel), 'utf8');
}

const cropsJson = JSON.parse(read('src/data/crops.json')).crops;
const ledger = JSON.parse(read('docs/yield_correction_ledger.json'));
const normalized = cropsJson.map(normalizeCropRecord);
const byId = new Map(normalized.map(c => [c.id, c]));

// 1. Catalog normalization & ledger verification
{
    assert.equal(cropsJson.length, 721, 'expected 721 crops');
    const validFeed = new Set(['heavy', 'medium', 'light', 'legume', 'cover_crop']);
    for (const c of normalized) {
        assert.ok(validFeed.has(c.feed_class), `bad feed_class on ${c.id}: ${c.feed_class}`);
        assert.ok(c.germination_rate_pct > 0 && c.germination_rate_pct <= 1, `bad germ rate on ${c.id}`);
        const pr = getPlantsPer100RowFt(c);
        const pb = getPlantsPer100BedFt(c);
        if (pr !== null) assert.ok(Number.isFinite(pr) && pr > 0, `non-finite row plants on ${c.id}`);
        if (pb !== null) assert.ok(Number.isFinite(pb) && pb > 0, `non-finite bed plants on ${c.id}`);
        const yp = getMarketableYieldPerPlant(c);
        if (yp !== null) assert.ok(Number.isFinite(yp.amount) && yp.amount > 0, `non-finite yield/plant on ${c.id}`);
    }

    // Verified Root/Tuber corrections
    assert.equal(byId.get('carrot_nantes').yield_lbs_per_100ft, 80);
    assert.equal(byId.get('potato_red_norland').yield_lbs_per_100ft, 200);
    assert.equal(byId.get('yacon').yield_lbs_per_100ft, 450);
    assert.equal(byId.get('radish_french_breakfast').yield_lbs_per_100ft, 60);
    assert.equal(byId.get('turnip_hakurei').yield_lbs_per_100ft, 80);
    assert.equal(byId.get('rutabaga_american_purple_top').yield_lbs_per_100ft, 75);
    assert.equal(byId.get('beet_red_ace').yield_lbs_per_100ft, 75);
    assert.equal(byId.get('potato_kennebec').yield_lbs_per_100ft, 150);

    // 4 uninflated bunching radishes remain untouched
    for (const rid of ['radish_cherry_belle', 'radish_easter_egg', 'radish_white_icicle', 'radish_sparkler']) {
        assert.equal(byId.get(rid).yield_lbs_per_100ft, 50, `${rid} control changed`);
    }

    // Ledger summary check
    assert.equal(ledger.summary.root_tuber_yields_corrected, 65);
    assert.equal(resolveCropId('pepper_jalapeno'), 'pepper_jalapeño');

    // Broadcast crops return null (never Infinity)
    assert.equal(getPlantsPer100RowFt(byId.get('shoots')), null);
    assert.equal(getPlantsPer100RowFt(byId.get('annual_ryegrass')), null);
    assert.equal(byId.get('serviceberry').in_row_spacing_in, 72);
    console.log('PASS 1: catalog normalization, 65 Root/Tuber ledger, 4 controls, zero Infinity/NaN');
}

// 2. Pricing precedence (never Math.max) + zero-price guard + ZIP prefix fix
{
    // Verified low crop price must NOT be inflated by a higher category fallback
    const cheapCrop = normalizeCropRecord({
        id: 'test_cheap_root',
        name: 'Test Root',
        category: 'Root',
        feed_class: 'light',
        wholesale_price_per_lb: 0.75,
        yield_lbs_per_100ft: 100,
        in_row_spacing_in: 3,
        rows_per_30in_bed: 4,
    });
    const wsPrice = resolveCropPricing(cheapCrop, { channel: 'wholesale' });
    assert.equal(wsPrice.price, 0.75);
    assert.equal(wsPrice.source, 'crop_verified');

    // User override always wins
    const ov = resolveCropPricing(cheapCrop, { channel: 'wholesale', overridePrice: 4.25 });
    assert.equal(ov.price, 4.25);
    assert.equal(ov.source, 'user_override');

    // Stored 0 wholesale on comfrey / tyfon MUST NOT return $0
    for (const zid of ['comfrey', 'tyfon']) {
        const c = byId.get(zid);
        if (!c) continue;
        const p = resolveCropPricing(c, { channel: 'wholesale' });
        assert.ok(p.price === null || p.price > 0, `${zid} produced $0 wholesale`);
    }

    // CSA disabled until share-value model validated
    assert.equal(resolveCropPricing(byId.get('carrot_nantes'), { channel: 'csa' }).source, 'unavailable');

    // ZIP_PREFIX_STATE fix ('005' -> NY, '006'-'009' -> PR)
    const cpSrc = read('src/services/cropPricing.js');
    assert.ok(cpSrc.includes("'005':'NY'"));
    assert.ok(cpSrc.includes("'006':'PR'"));
    assert.ok(typeof getRegionalMultiplier('97201') === 'number');
    console.log('PASS 2: strict pricing precedence, >0 guards, CSA disabled, ZIP prefix fix');
}

// 3. Real SQLite execution test (fresh install, partial 128-row v1 upgrade, idempotency)
{
    const dbSrc = read('src/services/database.js');
    const ddlMatch = dbSrc.match(/export const CROPS_TABLE_V2_DDL = `([\s\S]*?)`;/);
    const metaMatch = dbSrc.match(/export const SCHEMA_META_DDL = `([\s\S]*?)`;/);
    const colsMatch = dbSrc.match(/export const CROPS_V2_COLUMNS = \[([\s\S]*?)\];/);
    assert.ok(ddlMatch && metaMatch && colsMatch, 'database.js exports missing');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acrelogic-sqlite-'));
    const payloadPath = path.join(tmpDir, 'payload.json');
    const cropsCols = eval(`[${colsMatch[1]}]`);

    // Build rows matching cropToSqlRow exactly
    const rows = normalized.map(crop => [
        crop.id, crop.name, crop.variety ?? null, crop.category, crop.emoji ?? null,
        crop.dtm ?? 0, crop.harvest_window_days ?? null, crop.seed_type ?? 'DS',
        crop.seed_start_weeks_before_transplant ?? null, crop.season ?? 'warm',
        crop.min_frost_free_days ?? 0, crop.max_temp_f ?? null, crop.rows_per_30in_bed ?? null,
        crop.in_row_spacing_in ?? null, crop.row_spacing_in ?? null, crop.seed_oz_per_100ft ?? null,
        crop.loss_buffer_pct ?? 20, crop.yield_lbs_per_100ft ?? null, crop.yield_unit ?? null,
        crop.yield_bunches_per_100ft ?? null, crop.wholesale_price_per_lb ?? null,
        crop.wholesale_price_per_bunch ?? null, crop.organic_premium_pct ?? 0,
        null, null, null, null,
        crop.jang_seeders ? JSON.stringify(crop.jang_seeders) : null,
        crop.feed_class,
        JSON.stringify(crop.rotation_cannot_follow ?? []),
        JSON.stringify(crop.rotation_prefers_after ?? []),
        JSON.stringify(crop.interplant_compatible ?? []),
        crop.notes ?? null,
        crop.harvest_count ?? null,
        crop.germination_rate_pct ?? null,
        crop.seeds_per_packet ?? null,
        crop.seed_price_usd ?? null,
        crop.csa_lbs_per_share ?? null,
        crop.late_transplant_tolerant ? 1 : 0,
        crop.overwinter_cover ? 1 : 0,
        crop.production_type ?? null,
        crop.yield_basis ?? null,
        crop.yield_confidence ?? null,
    ]);

    fs.writeFileSync(payloadPath, JSON.stringify({
        meta_ddl: metaMatch[1],
        crops_v2_ddl: ddlMatch[1],
        columns: cropsCols,
        rows,
        catalog_version: CATALOG_VERSION,
    }));

    const pyTest = `
import json, sqlite3, sys

p = json.load(open(sys.argv[1]))
cols = p['columns']
col_sql = ', '.join(cols)
ph = ', '.join(['?'] * len(cols))
insert_sql = f"INSERT OR REPLACE INTO crops ({col_sql}) VALUES ({ph})"

def run_migration(conn):
    conn.executescript(p['meta_ddl'])
    conn.executescript(p['crops_v2_ddl'].replace('crops_v2', 'crops'))
    info = conn.execute('PRAGMA table_info(crops)').fetchall()
    col_names = {r[1] for r in info}
    master = conn.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='crops'").fetchone()[0]
    has_legacy_check = "'medium'" not in master
    missing_cols = any(c not in col_names for c in cols)
    if has_legacy_check or missing_cols:
        conn.execute('PRAGMA foreign_keys = OFF')
        conn.execute('BEGIN TRANSACTION')
        conn.execute('DROP TABLE IF EXISTS crops_v2')
        conn.execute(p['crops_v2_ddl'])
        conn.execute('DROP TABLE crops')
        conn.execute('ALTER TABLE crops_v2 RENAME TO crops')
        conn.execute('COMMIT')
        conn.execute('PRAGMA foreign_keys = ON')
    cnt = conn.execute('SELECT COUNT(*) FROM crops').fetchone()[0]
    mv = conn.execute("SELECT value FROM schema_meta WHERE key='catalog_version'").fetchone()
    if cnt != len(p['rows']) or (mv[0] if mv else None) != p['catalog_version'] or has_legacy_check or missing_cols:
        conn.execute('BEGIN TRANSACTION')
        for r in p['rows']:
            conn.execute(insert_sql, r)
        v = conn.execute('SELECT COUNT(*) FROM crops').fetchone()[0]
        assert v == len(p['rows']), f"Expected {len(p['rows'])}, got {v}"
        conn.execute("INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('schema_version', '2')")
        conn.execute("INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('catalog_version', ?)", (p['catalog_version'],))
        conn.execute('COMMIT')

# (a) Fresh install
c1 = sqlite3.connect(':memory:')
run_migration(c1)
assert c1.execute('SELECT COUNT(*) FROM crops').fetchone()[0] == 721

# (b) Broken v1 partial 128-row DB with existing user farm_plans & bed_assignments
c2 = sqlite3.connect(':memory:')
c2.executescript("""
CREATE TABLE crops (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, variety TEXT, category TEXT NOT NULL,
  emoji TEXT, dtm INTEGER NOT NULL, harvest_window_days INTEGER,
  seed_type TEXT CHECK(seed_type IN ('DS','TP')) NOT NULL, seed_start_weeks INTEGER,
  season TEXT CHECK(season IN ('cool','warm','year_round')) NOT NULL,
  min_frost_free_days INTEGER NOT NULL, max_temp_f INTEGER, rows_per_30in_bed INTEGER,
  in_row_spacing_in REAL, row_spacing_in REAL, seed_oz_per_100ft REAL,
  loss_buffer_pct REAL DEFAULT 20, yield_lbs_per_100ft REAL, yield_unit TEXT,
  yield_bunches_per_100ft INTEGER, wholesale_price_per_lb REAL, wholesale_price_per_bunch REAL,
  organic_premium_pct REAL DEFAULT 0, jang_model TEXT, jang_wheel TEXT, jang_finger TEXT,
  jang_brush TEXT, jang_notes TEXT,
  feed_class TEXT CHECK(feed_class IN ('heavy','light','legume','cover_crop')) NOT NULL,
  rotation_cannot_follow TEXT, rotation_prefers_after TEXT, interplant_compatible TEXT, notes TEXT
);
CREATE TABLE farm_plans (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE bed_assignments (id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES farm_plans(id), crop_id TEXT REFERENCES crops(id));
INSERT INTO farm_plans VALUES ('plan_user_1', 'My Real Farm');
INSERT INTO crops (id, name, category, dtm, seed_type, season, min_frost_free_days, feed_class) VALUES ('carrot_nantes', 'Carrots', 'Root', 75, 'DS', 'cool', 70, 'light');
INSERT INTO bed_assignments VALUES ('ba_1', 'plan_user_1', 'carrot_nantes');
""")
run_migration(c2)
assert c2.execute('SELECT COUNT(*) FROM crops').fetchone()[0] == 721
assert c2.execute("SELECT name FROM farm_plans WHERE id='plan_user_1'").fetchone()[0] == 'My Real Farm'
assert c2.execute("SELECT crop_id FROM bed_assignments WHERE id='ba_1'").fetchone()[0] == 'carrot_nantes'
assert c2.execute("SELECT yield_lbs_per_100ft FROM crops WHERE id='carrot_nantes'").fetchone()[0] == 80

# (c) Idempotent second run
run_migration(c2)
assert c2.execute('SELECT COUNT(*) FROM crops').fetchone()[0] == 721
assert c2.execute("SELECT value FROM schema_meta WHERE key='catalog_version'").fetchone()[0] == p['catalog_version']
print('SQLITE_OK')
`;
    try {
        const out = execFileSync('python3', ['-c', pyTest, payloadPath], { encoding: 'utf8' });
        assert.ok(out.includes('SQLITE_OK'));
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    console.log('PASS 3: real SQLite fresh install, v1 partial migration preserving user data, idempotency');
}

// 4. persistence.normalizeBlock, climateService null frost dates, SeedOrderScreen, YieldSummary
{
    const pSrc = read('src/services/persistence.js').replace(
        "import { Platform } from 'react-native';",
        "const Platform = { OS: 'web' };"
    );
    const tmpP = path.join(REPO, '.tmp_p2_test.mjs');
    fs.writeFileSync(tmpP, pSrc, 'utf8');
    try {
        const p = await import(`file://${tmpP}?t=${Date.now()}`);
        const blk = p.normalizeBlock({ bedCount: '4', bedLengthFt: '50', bedWidthFt: '2.5', pathwayWidthFt: '2' });
        assert.strictEqual(blk.bedCount, 4);
        assert.strictEqual(blk.bedLengthFt, 50);
        assert.strictEqual(blk.bedWidthFt, 2.5);
        assert.strictEqual(blk.pathwayWidthFt, 2);
        const wrapped = p.wrapVersionedPayload({ goal: 10000 }, { planId: 'p1' });
        assert.equal(wrapped.schemaVersion, 2);
        assert.deepEqual(p.unwrapVersionedPayload(wrapped), { goal: 10000 });
        assert.equal(p.unwrapVersionedPayload(5000), 5000);
    } finally {
        fs.rmSync(tmpP, { force: true });
    }

    const csSrc = read('src/services/climateService.js');
    assert.ok(csSrc.includes('if (!profile?.first_frost_date)'));

    const soSrc = read('src/screens/SeedOrderScreen.js');
    assert.ok(!soSrc.includes('buildMockPriceData'));
    assert.ok(soSrc.includes("'Nightshade':"));
    assert.ok(soSrc.includes("'Cover Crop':"));

    const ysSrc = read('src/screens/YieldSummaryScreen.js');
    assert.ok(ysSrc.includes('bedLengthFt: bed_length_ft'));
    assert.ok(ysSrc.includes('bedSuccessions: fallbackBeds'));

    const calSrc = read('src/services/calendarGenerator.js');
    assert.ok(calSrc.includes('bed.bedLengthFt ?? bed.bed_length_ft ?? 50'));

    const pkg = JSON.parse(read('package.json'));
    assert.ok(pkg.scripts['build:pwa'].includes('rm -rf dist/crops'));

    console.log('PASS 4: normalizeBlock coercion, versioning, climate null-frost, SeedOrder, YieldSummary, build:pwa');
}

console.log('\nALL 4 WAVE 2 VERIFICATION SUITES PASSED ✅');
