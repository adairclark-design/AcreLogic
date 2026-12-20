/**
 * AcreLogic Database Service — expo-sqlite
 * On native: full SQLite persistence.
 * On web: in-memory fallback (session only — for preview/demo use).
 */
import { Platform } from 'react-native';
import {
    CATALOG_VERSION,
    getAllCrops,
    getCrop,
    parseStringArray,
} from './cropCatalog';

export const SQLITE_SCHEMA_VERSION = '3';

export const SCHEMA_META_DDL = `
CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);`;

export const CROPS_TABLE_V2_DDL = `
CREATE TABLE IF NOT EXISTS crops_v2 (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  variety TEXT,
  category TEXT NOT NULL,
  emoji TEXT,
  dtm INTEGER NOT NULL,
  harvest_window_days INTEGER,
  seed_type TEXT CHECK(seed_type IN ('DS','TP')) NOT NULL,
  seed_start_weeks INTEGER,
  season TEXT CHECK(season IN ('cool','warm','year_round')) NOT NULL,
  min_frost_free_days INTEGER NOT NULL,
  max_temp_f INTEGER,
  rows_per_30in_bed INTEGER,
  in_row_spacing_in REAL,
  row_spacing_in REAL,
  seed_oz_per_100ft REAL,
  loss_buffer_pct REAL DEFAULT 20,
  yield_lbs_per_100ft REAL,
  yield_unit TEXT,
  yield_bunches_per_100ft INTEGER,
  wholesale_price_per_lb REAL,
  wholesale_price_per_bunch REAL,
  organic_premium_pct REAL DEFAULT 0,
  jang_model TEXT,
  jang_wheel TEXT,
  jang_finger TEXT,
  jang_brush TEXT,
  jang_notes TEXT,
  feed_class TEXT CHECK(feed_class IN ('heavy','medium','light','legume','cover_crop')) NOT NULL,
  rotation_cannot_follow TEXT,
  rotation_prefers_after TEXT,
  interplant_compatible TEXT,
  notes TEXT,
  harvest_count INTEGER,
  germination_rate_pct REAL,
  seeds_per_packet INTEGER,
  seed_price_usd REAL,
  csa_lbs_per_share REAL,
  late_transplant_tolerant INTEGER,
  overwinter_cover INTEGER,
  production_type TEXT,
  yield_basis TEXT,
  yield_confidence TEXT
);`;

export const CROPS_V2_COLUMNS = [
    'id', 'name', 'variety', 'category', 'emoji', 'dtm', 'harvest_window_days', 'seed_type',
    'seed_start_weeks', 'season', 'min_frost_free_days', 'max_temp_f', 'rows_per_30in_bed',
    'in_row_spacing_in', 'row_spacing_in', 'seed_oz_per_100ft', 'loss_buffer_pct',
    'yield_lbs_per_100ft', 'yield_unit', 'yield_bunches_per_100ft',
    'wholesale_price_per_lb', 'wholesale_price_per_bunch', 'organic_premium_pct',
    'jang_model', 'jang_wheel', 'jang_finger', 'jang_brush', 'jang_notes',
    'feed_class', 'rotation_cannot_follow', 'rotation_prefers_after',
    'interplant_compatible', 'notes',
    'harvest_count', 'germination_rate_pct', 'seeds_per_packet', 'seed_price_usd',
    'csa_lbs_per_share', 'late_transplant_tolerant', 'overwinter_cover',
    'production_type', 'yield_basis', 'yield_confidence',
];

export function cropToSqlRow(crop) {
    return [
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
    ];
}

// ─── Web In-Memory Store ──────────────────────────────────────────────────────
const _webStore = {
    farmPlans: {},
    bedAssignments: {},
    calendarEntries: {},
    yieldEstimates: {},
};

// ─── Web Fallback Implementations ─────────────────────────────────────────────
const webDB = {
    async getCropsForWindow(frostFreeDays, seasons = ['cool', 'warm'], excludeCategories = ['Cover Crop']) {
        return getAllCrops().filter(c =>
            c.min_frost_free_days <= frostFreeDays &&
            seasons.includes(c.season) &&
            !excludeCategories.includes(c.category)
        ).sort((a, b) => a.dtm - b.dtm);
    },
    async getCropById(id) {
        return getCrop(id);
    },
    async getSuccessionCandidates(previousCropId, remainingDays, seasonClass) {
        const prev = getCrop(previousCropId);
        if (!prev) return [];
        const prevCat = prev.category?.toLowerCase();
        return getAllCrops().filter(c => {
            const cannot = parseStringArray(c.rotation_cannot_follow);
            return (
                c.min_frost_free_days <= remainingDays &&
                c.season === seasonClass &&
                c.category !== 'Cover Crop' &&
                !cannot.includes(prevCat) &&
                !cannot.includes(prev.id)
            );
        });
    },
    async createFarmPlan(data) {
        const id = data?.id || `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        _webStore.farmPlans[id] = { id, ...data };
        return id;
    },
    async getFarmPlan(planId) { return _webStore.farmPlans[planId] ?? null; },
    async getLatestFarmPlan() { return Object.values(_webStore.farmPlans).slice(-1)[0] ?? null; },
    async updateFarmPlan(planId, updates) { _webStore.farmPlans[planId] = { ..._webStore.farmPlans[planId], ...updates }; },
    async saveBedAssignment(planId, bedNumber, slot, data) {
        const blockId = String(data?.block_id ?? data?.blockId ?? '');
        const id = `bed_${planId}_${blockId}_${bedNumber}_${slot}`;
        if (!_webStore.bedAssignments[planId]) _webStore.bedAssignments[planId] = {};
        _webStore.bedAssignments[planId][id] = { id, planId, block_id: blockId, bedNumber, slot, ...data };
        return id;
    },
    async getBedAssignments(planId) { return Object.values(_webStore.bedAssignments[planId] ?? {}); },
    async getBedSuccessions(planId, bedNumber, blockId = null) {
        return Object.values(_webStore.bedAssignments[planId] ?? {}).filter(b =>
            b.bedNumber === bedNumber && (blockId === null || (b.block_id ?? '') === String(blockId))
        );
    },
    async saveCalendarEntry(planId, entry) {
        const blockId = String(entry?.block_id ?? entry?.blockId ?? '');
        const id = `cal_${planId}_${blockId}_${entry.bed_number}_${entry.action}_${entry.entry_date}`;
        if (!_webStore.calendarEntries[planId]) _webStore.calendarEntries[planId] = {};
        _webStore.calendarEntries[planId][id] = { id, planId, block_id: blockId, ...entry };
    },
    async getCalendarEntries(planId) {
        return Object.values(_webStore.calendarEntries[planId] ?? {}).sort((a, b) => a.entry_date?.localeCompare(b.entry_date));
    },
    async saveYieldEstimate(planId, estimate) {
        const blockId = String(estimate?.block_id ?? estimate?.blockId ?? '');
        const id = `yield_${planId}_${blockId}_${estimate.bed_number}_${estimate.succession_slot}`;
        if (!_webStore.yieldEstimates[planId]) _webStore.yieldEstimates[planId] = {};
        _webStore.yieldEstimates[planId][id] = { id, planId, block_id: blockId, ...estimate };
    },
    async getYieldEstimates(planId) { return Object.values(_webStore.yieldEstimates[planId] ?? {}); },
};

// ─── SQLite v3 Block-Scoped DDLs (exported for migration tests) ───────────────
export const BED_ASSIGNMENTS_V3_DDL = `
CREATE TABLE IF NOT EXISTS bed_assignments (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES farm_plans(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL DEFAULT '',
  bed_number INTEGER NOT NULL,
  succession_slot INTEGER NOT NULL DEFAULT 1,
  crop_id TEXT REFERENCES crops(id),
  start_date TEXT,
  end_date TEXT,
  action TEXT,
  rows_used INTEGER,
  plants_count INTEGER,
  seed_amount_oz REAL,
  seed_amount_lbs REAL,
  seed_amount_label TEXT,
  jang_config TEXT,
  interplant_crop_id TEXT,
  interplant_plants_count INTEGER,
  notes TEXT,
  is_auto_generated INTEGER DEFAULT 0,
  user_verified INTEGER DEFAULT 0,
  UNIQUE(plan_id, block_id, bed_number, succession_slot)
);`;

export const CALENDAR_ENTRIES_V3_DDL = `
CREATE TABLE IF NOT EXISTS calendar_entries (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES farm_plans(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL DEFAULT '',
  bed_number INTEGER NOT NULL,
  bed_label TEXT,
  entry_date TEXT NOT NULL,
  action TEXT NOT NULL,
  crop_id TEXT REFERENCES crops(id),
  crop_name TEXT,
  crop_variety TEXT,
  seed_amount_label TEXT,
  plant_count INTEGER,
  row_count INTEGER,
  spacing_label TEXT,
  jang_config_label TEXT,
  dtm INTEGER,
  special_notes TEXT,
  estimated_harvest_date TEXT
);`;

export const YIELD_ESTIMATES_V3_DDL = `
CREATE TABLE IF NOT EXISTS yield_estimates (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES farm_plans(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL DEFAULT '',
  bed_number INTEGER NOT NULL,
  crop_id TEXT REFERENCES crops(id),
  crop_name TEXT,
  crop_variety TEXT,
  succession_slot INTEGER,
  estimated_yield_lbs REAL,
  estimated_yield_bunches INTEGER,
  price_per_lb REAL,
  price_per_bunch REAL,
  gross_revenue_low REAL,
  gross_revenue_high REAL,
  bed_days_used INTEGER,
  notes TEXT
);`;

// ─── SQLite Native DB (singleton init promise with retry on failure) ──────────
let _db = null;
let _dbPromise = null;
async function getDB() {
    if (_db) return _db;
    if (!_dbPromise) {
        _dbPromise = (async () => {
            const SQLite = await import('expo-sqlite');
            const db = await SQLite.openDatabaseAsync('acrelogic.db');
            await db.execAsync('PRAGMA journal_mode = WAL;');
            await db.execAsync('PRAGMA foreign_keys = ON;');
            await initSchema(db);
            _db = db;
            return db;
        })().catch(err => {
            _dbPromise = null;
            _db = null;
            throw err;
        });
    }
    return _dbPromise;
}

// ─── Schema ────────────────────────────────────────────────────────────────────
async function initSchema(db) {
    await db.execAsync(`
    ${SCHEMA_META_DDL}
    -- ── Crops (v2 schema — migrated transactionally if legacy exists) ─────────
    ${CROPS_TABLE_V2_DDL.replace('crops_v2', 'crops')}

    -- ── Farm Plans ────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS farm_plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT 'My Farm',
      address TEXT,
      lat REAL,
      lon REAL,
      frost_free_days INTEGER,
      last_frost_date TEXT,
      first_frost_date TEXT,
      usda_zone TEXT,
      soil_type TEXT,
      elevation_ft INTEGER,
      sun_exposure TEXT,
      num_beds INTEGER DEFAULT 8,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- ── Bed Assignments (v3 block-scoped) ─────────────────────────────────────
    ${BED_ASSIGNMENTS_V3_DDL}

    -- ── Calendar Entries (v3 block-scoped) ────────────────────────────────────
    ${CALENDAR_ENTRIES_V3_DDL}

    -- ── Yield Estimates (v3 block-scoped) ─────────────────────────────────────
    ${YIELD_ESTIMATES_V3_DDL}

    -- ── Pricing Cache (USDA AMS) ───────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS pricing_cache (
      crop_name TEXT PRIMARY KEY,
      price_per_lb_organic REAL,
      price_per_bunch_organic REAL,
      region TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);

    await migrateAndSeedCrops(db);
    await migrateBlockScopedTables(db);
}

// ─── Atomic crops rebuild + full catalog seed (never leaves empty crops table) ─
async function migrateAndSeedCrops(db) {
    const allCrops = getAllCrops();

    // 1. Inspect existing crops table schema (detect legacy 4-value CHECK or missing columns)
    const tableInfo = await db.getAllAsync('PRAGMA table_info(crops)');
    const colNames = new Set((tableInfo || []).map(c => c.name));
    const masterRow = await db.getFirstAsync(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='crops'"
    );
    const hasLegacyCheck = Boolean(
        masterRow?.sql && !masterRow.sql.includes("'medium'")
    );
    const missingColumns = CROPS_V2_COLUMNS.some(col => !colNames.has(col));

    // 2. Detect incomplete seed or catalog bump
    const countRow = await db.getFirstAsync('SELECT COUNT(*) as count FROM crops');
    const metaCatRow = await db.getFirstAsync(
        "SELECT value FROM schema_meta WHERE key = 'catalog_version'"
    );
    const needsSeed =
        !countRow ||
        countRow.count !== allCrops.length ||
        metaCatRow?.value !== CATALOG_VERSION ||
        hasLegacyCheck ||
        missingColumns;

    if (!needsSeed) return;

    const colSql = CROPS_V2_COLUMNS.join(', ');
    const placeholders = CROPS_V2_COLUMNS.map(() => '?').join(', ');
    const insertSql = `INSERT OR REPLACE INTO crops (${colSql}) VALUES (${placeholders})`;

    // 3. Rebuild (if needed) AND seed atomically within ONE recoverable transaction
    await db.execAsync('PRAGMA foreign_keys = OFF;');
    try {
        await db.execAsync('BEGIN TRANSACTION;');
        if (hasLegacyCheck || missingColumns) {
            await db.execAsync('DROP TABLE IF EXISTS crops_v2;');
            await db.execAsync(CROPS_TABLE_V2_DDL);
            await db.execAsync('DROP TABLE crops;');
            await db.execAsync('ALTER TABLE crops_v2 RENAME TO crops;');
        }
        for (const crop of allCrops) {
            await db.runAsync(insertSql, cropToSqlRow(crop));
        }
        const verifyRow = await db.getFirstAsync('SELECT COUNT(*) as count FROM crops');
        if (!verifyRow || verifyRow.count < allCrops.length) {
            throw new Error(`Seed verification failed: expected >=${allCrops.length}, got ${verifyRow?.count}`);
        }
        await db.runAsync(
            "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('catalog_version', ?)",
            [CATALOG_VERSION]
        );
        await db.execAsync('COMMIT;');
        console.log(`[DB] Migrated & seeded ${allCrops.length} crops (catalog ${CATALOG_VERSION})`);
    } catch (err) {
        try { await db.execAsync('ROLLBACK;'); } catch {}
        throw err;
    } finally {
        await db.execAsync('PRAGMA foreign_keys = ON;');
    }
}

// ─── Transactional v3 migration adding block_id across user-owned tables ───────
async function migrateBlockScopedTables(db) {
    const tableSpecs = [
        {
            name: 'bed_assignments',
            ddl: BED_ASSIGNMENTS_V3_DDL,
            copyCols: [
                'id', 'plan_id', 'bed_number', 'succession_slot', 'crop_id', 'start_date', 'end_date',
                'action', 'rows_used', 'plants_count', 'seed_amount_oz', 'seed_amount_lbs',
                'seed_amount_label', 'jang_config', 'interplant_crop_id', 'interplant_plants_count',
                'notes', 'is_auto_generated', 'user_verified',
            ],
        },
        {
            name: 'calendar_entries',
            ddl: CALENDAR_ENTRIES_V3_DDL,
            copyCols: [
                'id', 'plan_id', 'bed_number', 'bed_label', 'entry_date', 'action', 'crop_id',
                'crop_name', 'crop_variety', 'seed_amount_label', 'plant_count', 'row_count',
                'spacing_label', 'jang_config_label', 'dtm', 'special_notes', 'estimated_harvest_date',
            ],
        },
        {
            name: 'yield_estimates',
            ddl: YIELD_ESTIMATES_V3_DDL,
            copyCols: [
                'id', 'plan_id', 'bed_number', 'crop_id', 'crop_name', 'crop_variety', 'succession_slot',
                'estimated_yield_lbs', 'estimated_yield_bunches', 'price_per_lb', 'price_per_bunch',
                'gross_revenue_low', 'gross_revenue_high', 'bed_days_used', 'notes',
            ],
        },
    ];

    const tablesToMigrate = [];
    for (const spec of tableSpecs) {
        const info = await db.getAllAsync(`PRAGMA table_info(${spec.name})`);
        const cols = new Set((info || []).map(c => c.name));
        if (cols.size > 0 && !cols.has('block_id')) {
            tablesToMigrate.push({ ...spec, existingCols: spec.copyCols.filter(c => cols.has(c)) });
        }
    }

    if (tablesToMigrate.length === 0) {
        await db.runAsync(
            "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('schema_version', ?)",
            [SQLITE_SCHEMA_VERSION]
        );
        return;
    }

    await db.execAsync('PRAGMA foreign_keys = OFF;');
    try {
        await db.execAsync('BEGIN TRANSACTION;');
        for (const spec of tablesToMigrate) {
            const tempName = `${spec.name}_v3`;
            const tempDdl = spec.ddl.replace(`CREATE TABLE IF NOT EXISTS ${spec.name}`, `CREATE TABLE ${tempName}`);
            const colList = spec.existingCols.join(', ');
            await db.execAsync(`DROP TABLE IF EXISTS ${tempName};`);
            await db.execAsync(tempDdl);
            await db.execAsync(`INSERT INTO ${tempName} (${colList}, block_id) SELECT ${colList}, '' FROM ${spec.name};`);
            await db.execAsync(`DROP TABLE ${spec.name};`);
            await db.execAsync(`ALTER TABLE ${tempName} RENAME TO ${spec.name};`);
        }
        const fkViolations = await db.getAllAsync('PRAGMA foreign_key_check;');
        if (Array.isArray(fkViolations) && fkViolations.length > 0) {
            console.warn('[DB] Foreign key check warnings after v3 migration:', fkViolations.length);
        }
        await db.runAsync(
            "INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('schema_version', ?)",
            [SQLITE_SCHEMA_VERSION]
        );
        await db.execAsync('COMMIT;');
        console.log(`[DB] Migrated ${tablesToMigrate.map(t => t.name).join(', ')} to v${SQLITE_SCHEMA_VERSION} (block-scoped)`);
    } catch (err) {
        try { await db.execAsync('ROLLBACK;'); } catch {}
        throw err;
    } finally {
        await db.execAsync('PRAGMA foreign_keys = ON;');
    }
}

// ─── Crop Queries — Platform Routed ──────────────────────────────────────────
export async function getCropsForWindow(frostFreeDays, seasons = ['cool', 'warm'], excludeCategories = ['Cover Crop']) {
    if (Platform.OS === 'web') return webDB.getCropsForWindow(frostFreeDays, seasons, excludeCategories);
    const db = await getDB();
    const safeSeasons = Array.isArray(seasons) && seasons.length > 0 ? seasons : ['cool', 'warm'];
    const seasonPlaceholders = safeSeasons.map(() => '?').join(',');
    const params = [frostFreeDays, ...safeSeasons];
    let excludeClause = '';
    if (Array.isArray(excludeCategories) && excludeCategories.length > 0) {
        const excludePlaceholders = excludeCategories.map(() => '?').join(',');
        excludeClause = `AND category NOT IN (${excludePlaceholders})`;
        params.push(...excludeCategories);
    }
    return db.getAllAsync(
        `SELECT * FROM crops WHERE min_frost_free_days <= ? AND season IN (${seasonPlaceholders}) ${excludeClause} ORDER BY dtm ASC`,
        params
    );
}

export async function getCropById(id) {
    if (Platform.OS === 'web') return webDB.getCropById(id);
    const db = await getDB();
    return db.getFirstAsync('SELECT * FROM crops WHERE id = ?', [id]);
}

export async function getSuccessionCandidates(previousCropId, remainingDays, seasonClass) {
    if (Platform.OS === 'web') return webDB.getSuccessionCandidates(previousCropId, remainingDays, seasonClass);
    const db = await getDB();
    const prev = await getCropById(previousCropId);
    if (!prev) return [];
    const allCandidates = await getCropsForWindow(remainingDays, [seasonClass], ['Cover Crop']);
    return allCandidates.filter(crop => {
        const cannot = JSON.parse(crop.rotation_cannot_follow || '[]');
        return !cannot.includes(prev.category?.toLowerCase()) && !cannot.includes(prev.id);
    });
}

// ─── Farm Plan CRUD ───────────────────────────────────────────────────────────
export async function createFarmPlan(data) {
    if (Platform.OS === 'web') return webDB.createFarmPlan(data);
    const db = await getDB();
    const id = data?.id || `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await db.runAsync(
        `INSERT INTO farm_plans (id, name, address, lat, lon, frost_free_days,
       last_frost_date, first_frost_date, usda_zone, soil_type, elevation_ft,
       sun_exposure, num_beds)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            id, data.name ?? 'My Farm', data.address, data.lat, data.lon,
            data.frost_free_days, data.last_frost_date, data.first_frost_date,
            data.usda_zone, data.soil_type, data.elevation_ft, data.sun_exposure,
            data.num_beds ?? 8,
        ]
    );
    return id;
}

export async function getFarmPlan(planId) {
    if (Platform.OS === 'web') return webDB.getFarmPlan(planId);
    const db = await getDB();
    return db.getFirstAsync('SELECT * FROM farm_plans WHERE id = ?', [planId]);
}

export async function getLatestFarmPlan() {
    if (Platform.OS === 'web') return webDB.getLatestFarmPlan();
    const db = await getDB();
    return db.getFirstAsync('SELECT * FROM farm_plans ORDER BY created_at DESC LIMIT 1');
}

export async function updateFarmPlan(planId, updates) {
    if (Platform.OS === 'web') return webDB.updateFarmPlan(planId, updates);
    const db = await getDB();
    const fields = Object.keys(updates).map(k => `${k} = ?`).join(', ');
    await db.runAsync(
        `UPDATE farm_plans SET ${fields}, updated_at = datetime('now') WHERE id = ?`,
        [...Object.values(updates), planId]
    );
}

// ─── Bed Assignment CRUD ──────────────────────────────────────────────────────
export async function saveBedAssignment(planId, bedNumber, slot, data) {
    if (Platform.OS === 'web') return webDB.saveBedAssignment(planId, bedNumber, slot, data);
    const db = await getDB();
    const blockId = String(data?.block_id ?? data?.blockId ?? '');
    const id = `bed_${planId}_${blockId}_${bedNumber}_${slot}`;
    await db.runAsync(
        `INSERT OR REPLACE INTO bed_assignments
       (id, plan_id, block_id, bed_number, succession_slot, crop_id, start_date, end_date,
        action, rows_used, plants_count, seed_amount_oz, seed_amount_lbs,
        seed_amount_label, jang_config, interplant_crop_id, interplant_plants_count,
        notes, is_auto_generated, user_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            id, planId, blockId, bedNumber, slot,
            data.crop_id, data.start_date, data.end_date, data.action,
            data.rows_used, data.plants_count, data.seed_amount_oz,
            data.seed_amount_lbs, data.seed_amount_label,
            data.jang_config ? JSON.stringify(data.jang_config) : null,
            data.interplant_crop_id, data.interplant_plants_count,
            data.notes, data.is_auto_generated ? 1 : 0, data.user_verified ? 1 : 0,
        ]
    );
    return id;
}

export async function getBedAssignments(planId) {
    if (Platform.OS === 'web') return webDB.getBedAssignments(planId);
    const db = await getDB();
    const rows = await db.getAllAsync(
        `SELECT ba.*, c.name as crop_name, c.variety, c.emoji, c.dtm, c.category,
            c.feed_class, c.jang_model, c.jang_wheel, c.jang_finger, c.jang_brush
     FROM bed_assignments ba
     LEFT JOIN crops c ON ba.crop_id = c.id
     WHERE ba.plan_id = ?
     ORDER BY ba.block_id, ba.bed_number, ba.succession_slot`,
        [planId]
    );
    return rows;
}

export async function getBedSuccessions(planId, bedNumber, blockId = null) {
    if (Platform.OS === 'web') return webDB.getBedSuccessions(planId, bedNumber, blockId);
    const db = await getDB();
    if (blockId !== null) {
        return db.getAllAsync(
            `SELECT ba.*, c.name, c.variety, c.emoji, c.dtm, c.harvest_window_days, c.feed_class
         FROM bed_assignments ba
         LEFT JOIN crops c ON ba.crop_id = c.id
         WHERE ba.plan_id = ? AND ba.block_id = ? AND ba.bed_number = ?
         ORDER BY ba.succession_slot`,
            [planId, String(blockId), bedNumber]
        );
    }
    return db.getAllAsync(
        `SELECT ba.*, c.name, c.variety, c.emoji, c.dtm, c.harvest_window_days, c.feed_class
     FROM bed_assignments ba
     LEFT JOIN crops c ON ba.crop_id = c.id
     WHERE ba.plan_id = ? AND ba.bed_number = ?
     ORDER BY ba.block_id, ba.succession_slot`,
        [planId, bedNumber]
    );
}

// ─── Calendar Entries ─────────────────────────────────────────────────────────
export async function saveCalendarEntry(planId, entry) {
    if (Platform.OS === 'web') return webDB.saveCalendarEntry(planId, entry);
    const db = await getDB();
    const blockId = String(entry?.block_id ?? entry?.blockId ?? '');
    const id = `cal_${planId}_${blockId}_${entry.bed_number}_${entry.action}_${entry.entry_date}`;
    await db.runAsync(
        `INSERT OR REPLACE INTO calendar_entries
       (id, plan_id, block_id, bed_number, bed_label, entry_date, action, crop_id,
        crop_name, crop_variety, seed_amount_label, plant_count, row_count,
        spacing_label, jang_config_label, dtm, special_notes, estimated_harvest_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            id, planId, blockId, entry.bed_number, entry.bed_label, entry.entry_date, entry.action,
            entry.crop_id, entry.crop_name, entry.crop_variety, entry.seed_amount_label,
            entry.plant_count, entry.row_count, entry.spacing_label, entry.jang_config_label,
            entry.dtm, entry.special_notes, entry.estimated_harvest_date,
        ]
    );
}

export async function getCalendarEntries(planId) {
    if (Platform.OS === 'web') return webDB.getCalendarEntries(planId);
    const db = await getDB();
    return db.getAllAsync(
        'SELECT * FROM calendar_entries WHERE plan_id = ? ORDER BY entry_date, block_id, bed_number',
        [planId]
    );
}

// ─── Yield Estimates ──────────────────────────────────────────────────────────
export async function saveYieldEstimate(planId, estimate) {
    if (Platform.OS === 'web') return webDB.saveYieldEstimate(planId, estimate);
    const db = await getDB();
    const blockId = String(estimate?.block_id ?? estimate?.blockId ?? '');
    const id = `yield_${planId}_${blockId}_${estimate.bed_number}_${estimate.succession_slot}`;
    await db.runAsync(
        `INSERT OR REPLACE INTO yield_estimates
       (id, plan_id, block_id, bed_number, crop_id, crop_name, crop_variety, succession_slot,
        estimated_yield_lbs, estimated_yield_bunches, price_per_lb, price_per_bunch,
        gross_revenue_low, gross_revenue_high, bed_days_used, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            id, planId, blockId, estimate.bed_number, estimate.crop_id, estimate.crop_name,
            estimate.crop_variety, estimate.succession_slot, estimate.estimated_yield_lbs,
            estimate.estimated_yield_bunches, estimate.price_per_lb, estimate.price_per_bunch,
            estimate.gross_revenue_low, estimate.gross_revenue_high,
            estimate.bed_days_used, estimate.notes,
        ]
    );
}

export async function getYieldEstimates(planId) {
    if (Platform.OS === 'web') return webDB.getYieldEstimates(planId);
    const db = await getDB();
    return db.getAllAsync(
        'SELECT * FROM yield_estimates WHERE plan_id = ? ORDER BY block_id, bed_number, succession_slot',
        [planId]
    );
}
