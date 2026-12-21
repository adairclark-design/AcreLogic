/**
 * AcreLogic Persistence Service
 * ================================
 * localStorage-backed save/restore for web.
 * On native, all operations are no-ops (SQLite handles persistence there).
 *
 * Saved keys:
 *   acrelogic_farm_profile   — farmProfile object
 *   acrelogic_bed_successions — { [bedNum]: [{crop_id, start_date, ...}] }
 *   acrelogic_plan_id        — planId string
 *   acrelogic_saved_at       — ISO timestamp of last save
 */

import { Platform } from 'react-native';

const KEYS = {
    JOURNAL_ENTRIES:    'acrelogic_journal_entries',
    ACTUAL_HARVESTS:    'acrelogic_actual_harvests',
    REVENUE_GOAL:       'acrelogic_revenue_goal',
    REVENUE_PLAN_DRAFT: 'acrelogic_revenue_plan',
    ROTATION_HISTORY:   'acrelogic_rotation_history',
    FARM_PROFILE: 'acrelogic_farm_profile',
    BED_SUCCESSIONS: 'acrelogic_bed_successions',
    BED_SHELTERS: 'acrelogic_bed_shelters',
    PLAN_ID: 'acrelogic_plan_id',
    SAVED_AT: 'acrelogic_saved_at',
    BED_LAYOUT: 'acrelogic_bed_layout',
    SHARED_LOCATION: 'acrelogic_shared_location',
};

const isWeb = Platform.OS === 'web' && typeof localStorage !== 'undefined';

function _getItem(key) {
    if (!isWeb) return null;
    try {
        return localStorage.getItem(key);
    } catch (e) {
        console.warn(`[Persistence] Failed to read ${key}:`, e);
        return null;
    }
}

let _lastQuotaAlertAt = 0;

function _notifyQuotaError(e) {
    const isQuota = e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(String(e.message || '')));
    if (!isQuota) return;
    const now = Date.now();
    if (now - _lastQuotaAlertAt < 30000) return;
    _lastQuotaAlertAt = now;
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
        try {
            window.alert('Browser storage is full — some recent changes could not be saved. Please export a JSON backup from My Plans and remove unused plans.');
        } catch {}
    }
}

function _setItem(key, value) {
    if (!isWeb) return false;
    try {
        localStorage.setItem(key, value);
        return true;
    } catch (e) {
        console.warn(`[Persistence] Failed to write ${key}:`, e);
        _notifyQuotaError(e);
        return false;
    }
}

export function exportAllDataJson() {
    if (!isWeb || typeof localStorage === 'undefined') return null;
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('acrelogic_') || k === 'AcreLogic_Map_Preferences')) {
            data[k] = localStorage.getItem(k);
        }
    }
    return JSON.stringify({
        app: 'AcreLogic',
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        entries: data,
    }, null, 2);
}

export function importAllDataJson(jsonString) {
    if (!isWeb || typeof localStorage === 'undefined') {
        return { ok: false, error: 'Backup import is currently supported on web.' };
    }
    try {
        const parsed = JSON.parse(jsonString);
        const entries = parsed && typeof parsed.entries === 'object' ? parsed.entries : null;
        if (!entries || Array.isArray(entries)) {
            return { ok: false, error: 'Invalid AcreLogic backup file format.' };
        }
        let imported = 0;
        for (const [k, v] of Object.entries(entries)) {
            if ((k.startsWith('acrelogic_') || k === 'AcreLogic_Map_Preferences') && typeof v === 'string') {
                if (_setItem(k, v)) imported++;
            }
        }
        return { ok: true, count: imported };
    } catch (e) {
        return { ok: false, error: String(e?.message || 'Could not parse backup file.') };
    }
}

function _removeItem(key) {
    if (!isWeb) return false;
    try {
        localStorage.removeItem(key);
        return true;
    } catch (e) {
        console.warn(`[Persistence] Failed to remove ${key}:`, e);
        return false;
    }
}

// ─── Save ─────────────────────────────────────────────────────────────────────

export function saveSharedLocation(profile) {
    if (!isWeb) return;
    if (!profile) {
        _removeItem(KEYS.SHARED_LOCATION);
        return;
    }
    const raw = profile._raw ? { ...profile._raw } : { ...profile };
    if (profile.address && !raw.address) raw.address = profile.address;
    if (profile._userInput && !raw._userInput) raw._userInput = profile._userInput;
    _setItem(KEYS.SHARED_LOCATION, JSON.stringify(raw));
}

export function loadSharedLocation() {
    if (!isWeb) return null;
    try {
        const direct = _getItem(KEYS.SHARED_LOCATION);
        if (direct) {
            const parsed = JSON.parse(direct);
            if (parsed && typeof parsed === 'object') return parsed._raw ?? parsed;
        }
        const farmRaw = _getItem(KEYS.FARM_PROFILE);
        if (farmRaw) {
            const parsed = JSON.parse(farmRaw);
            if (parsed && typeof parsed === 'object' && (parsed.address || parsed.last_frost_date)) {
                return parsed._raw ?? parsed;
            }
        }
        const famRaw = _getItem('acrelogic_family_planner_gardenProfile');
        if (famRaw) {
            const parsed = JSON.parse(famRaw);
            if (parsed && typeof parsed === 'object') {
                if (parsed._raw && typeof parsed._raw === 'object') return parsed._raw;
                if (parsed.address || parsed.lastFrostDate || parsed.last_frost_date) {
                    return {
                        address: parsed.address ?? 'Location set',
                        frost_free_days: parsed.frost_free_days ?? parsed.frostFreeDays,
                        last_frost_date: parsed.last_frost_date ?? parsed.lastFrostDate,
                        first_frost_date: parsed.first_frost_date ?? parsed.firstFrostDate,
                        usda_zone: parsed.usda_zone ?? parsed.usdaZone,
                        soil_type: parsed.soil_type ?? parsed.soilType,
                        elevation_ft: parsed.elevation_ft ?? parsed.elevationFt,
                        sun_exposure: parsed.sun_exposure ?? parsed.sunExposure,
                        lat: parsed.lat,
                        lon: parsed.lon,
                    };
                }
            }
        }
    } catch (e) {
        console.warn('[Persistence] Failed to load shared location:', e);
    }
    return null;
}

export function saveFarmProfile(farmProfile) {
    if (!isWeb) return;
    try {
        localStorage.setItem(KEYS.FARM_PROFILE, JSON.stringify(farmProfile));
        localStorage.setItem(KEYS.SAVED_AT, new Date().toISOString());
        if (farmProfile && (farmProfile.address || farmProfile.last_frost_date)) {
            saveSharedLocation(farmProfile);
        }
    } catch (e) {
        console.warn('[Persistence] Failed to save farmProfile:', e);
    }
}

export function saveBedSuccessions(bedSuccessions) {
    if (!isWeb) return;
    try {
        localStorage.setItem(KEYS.BED_SUCCESSIONS, JSON.stringify(bedSuccessions));
        localStorage.setItem(KEYS.SAVED_AT, new Date().toISOString());
    } catch (e) {
        console.warn('[Persistence] Failed to save bedSuccessions:', e);
    }
}

export function saveBedShelters(bedShelters) {
    if (!isWeb) return;
    try {
        localStorage.setItem(KEYS.BED_SHELTERS, JSON.stringify(bedShelters));
        localStorage.setItem(KEYS.SAVED_AT, new Date().toISOString());
    } catch (e) {
        console.warn('[Persistence] Failed to save bedShelters:', e);
    }
}

export function savePlanId(planId) {
    if (!isWeb) return;
    try {
        if (planId) localStorage.setItem(KEYS.PLAN_ID, planId);
    } catch (e) {
        console.warn('[Persistence] Failed to save planId:', e);
    }
}

// ─── Load ─────────────────────────────────────────────────────────────────────

export function loadSavedPlan() {
    if (!isWeb) return null;
    try {
        const farmProfile = JSON.parse(localStorage.getItem(KEYS.FARM_PROFILE) ?? 'null');
        const bedSuccessions = JSON.parse(localStorage.getItem(KEYS.BED_SUCCESSIONS) ?? 'null');
        const bedShelters = JSON.parse(localStorage.getItem(KEYS.BED_SHELTERS) ?? 'null');
        const planId = localStorage.getItem(KEYS.PLAN_ID);
        const savedAt = localStorage.getItem(KEYS.SAVED_AT);

        if (!farmProfile) return null;

        return { farmProfile, bedSuccessions: bedSuccessions ?? {}, bedShelters: bedShelters ?? {}, planId, savedAt };
    } catch (e) {
        console.warn('[Persistence] Failed to load saved plan:', e);
        return null;
    }
}

export function hasSavedPlan() {
    if (!isWeb) return false;
    try {
        // Must have a farm profile
        if (!localStorage.getItem(KEYS.FARM_PROFILE)) return false;

        // Must have a saved timestamp (no arbitrary 30-day seasonal expiry)
        const savedAt = localStorage.getItem(KEYS.SAVED_AT);
        if (!savedAt) return false;

        // Must have meaningful data — at least one farm block OR at least one bed with a crop
        const hasBlocks = (() => {
            try {
                const blocks = JSON.parse(localStorage.getItem('acrelogic_farm_blocks') ?? '[]');
                return Array.isArray(blocks) && blocks.length > 0;
            } catch { return false; }
        })();

        const hasBedCrops = (() => {
            try {
                const succs = JSON.parse(localStorage.getItem(KEYS.BED_SUCCESSIONS) ?? 'null');
                if (!succs || typeof succs !== 'object') return false;
                return Object.values(succs).some(arr => Array.isArray(arr) && arr.length > 0);
            } catch { return false; }
        })();

        return hasBlocks || hasBedCrops;
    } catch {
        return false;
    }
}

// ─── Clear ────────────────────────────────────────────────────────────────────

/**
 * clearActivePlan
 * ───────────────
 * Clears ONLY the active single-plan / Home Gardener draft keys.
 * NEVER wipes saved multi-farm plans (`acrelogic_farm_plans`), blocks in
 * `acrelogic_farm_blocks`, per-block beds belonging to saved plans,
 * `acrelogic_revenue_goal`, `acrelogic_plan_crops_*`, or `acrelogic_active_tier`.
 */
export function clearActivePlan() {
    if (!isWeb) return;
    const draftKeys = [
        KEYS.FARM_PROFILE,
        KEYS.BED_SUCCESSIONS,
        KEYS.BED_SHELTERS,
        KEYS.PLAN_ID,
        KEYS.SAVED_AT,
        KEYS.BED_LAYOUT,
    ];
    draftKeys.forEach(k => _removeItem(k));
}

// Backward-compatible alias for single-plan "Start Fresh" callers.
// Does NOT destroy other saved farm plans, revenue goals, or entitlements.
export const clearSavedPlan = clearActivePlan;
export const clearAllFarmData = clearActivePlan;

/**
 * resetApplicationData
 * ────────────────────
 * Explicit full factory reset of all AcreLogic app data in localStorage.
 * Must ONLY be invoked behind explicit user confirmation.
 */
export function resetApplicationData(confirmed = false) {
    if (!isWeb || !confirmed) return false;
    try {
        Object.values(KEYS).forEach(k => _removeItem(k));
        _removeItem('acrelogic_farm_blocks');
        _removeItem('acrelogic_farm_plans');
        _removeItem('acrelogic_block_polygons');
        _removeItem('AcreLogic_Map_Preferences');
        _removeItem('acrelogic_bed_layout');
        const dynamicKeys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k?.startsWith('acrelogic_block_beds_') || k?.startsWith('acrelogic_plan_crops_')) {
                dynamicKeys.push(k);
            }
        }
        dynamicKeys.forEach(k => _removeItem(k));
        return true;
    } catch (e) {
        console.warn('[Persistence] Failed to reset application data:', e);
        return false;
    }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns a human-readable "Saved X minutes ago" string.
 */
export function savedAgoLabel() {
    if (!isWeb) return null;
    try {
        const savedAt = localStorage.getItem(KEYS.SAVED_AT);
        if (!savedAt) return null;
        const mins = Math.round((Date.now() - new Date(savedAt).getTime()) / 60000);
        if (mins < 1) return 'Saved just now';
        if (mins === 1) return 'Saved 1 min ago';
        if (mins < 60) return `Saved ${mins} mins ago`;
        const hrs = Math.floor(mins / 60);
        return hrs === 1 ? 'Saved 1 hr ago' : `Saved ${hrs} hrs ago`;
    } catch {
        return null;
    }
}

// ─── Field Journal ────────────────────────────────────────────────────────────

/**
 * Pass an active plan ID for the journal view. Untagged legacy notes stay
 * readable. Internal mutations always load the whole store to avoid data loss.
 * @returns {Array} [{ id, date, bedTag, text, createdAt }]
 */
export function loadJournalEntries(planId) {
    try {
        if (typeof localStorage === 'undefined') return [];
        const entries = JSON.parse(localStorage.getItem(KEYS.JOURNAL_ENTRIES) ?? '[]');
        return planId === undefined ? entries : entries.filter(row => row.planId == null || row.planId === planId);
    } catch { return []; }
}

/**
 * Save a new journal entry.
 * @param {{ planId?: string|null, bedTag: string|null, text: string, date?: string, harvestId?: string }} entry
 */
export function saveJournalEntry(entry) {
    try {
        if (typeof localStorage === 'undefined') return;
        const existing = loadJournalEntries();
        const newEntry = {
            id: `je_${Date.now()}`,
            planId: entry.planId ?? null,
            date: entry.date || new Date().toISOString(),
            bedTag: entry.bedTag ?? null,
            text: entry.text,
            harvestId: entry.harvestId ?? null,
            createdAt: Date.now(),
        };
        localStorage.setItem(KEYS.JOURNAL_ENTRIES, JSON.stringify([newEntry, ...existing]));
        return newEntry;
    } catch { return null; }
}

/**
 * Update the date of an existing journal entry.
 */
export function updateJournalEntryDate(id, newDateISO) {
    try {
        if (typeof localStorage === 'undefined') return;
        const existing = loadJournalEntries();
        const idx = existing.findIndex(e => e.id === id);
        if (idx >= 0) {
            existing[idx].date = newDateISO;
            localStorage.setItem(KEYS.JOURNAL_ENTRIES, JSON.stringify(existing));
        }
    } catch {}
}

/**
 * Delete a journal entry by id.
 */
export function deleteJournalEntry(id) {
    try {
        if (typeof localStorage === 'undefined') return;
        const existing = loadJournalEntries().filter(e => e.id !== id);
        localStorage.setItem(KEYS.JOURNAL_ENTRIES, JSON.stringify(existing));
    } catch {}
}

// ─── Visual Bed Layout ─────────────────────────────────────────────────────────
/**
 * Save the visual bed layout (positions, rotations, crop assignments).
 * @param {{ beds: Array }} layout
 */
export function saveBedLayout(layout) {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(KEYS.BED_LAYOUT, JSON.stringify(layout));
    } catch (e) {
        console.warn('[Persistence] Failed to save bed layout:', e);
    }
}

/**
 * Load the visual bed layout.
 * @returns {{ beds: Array } | null}
 */
export function loadBedLayout() {
    try {
        if (typeof localStorage === 'undefined') return null;
        const raw = localStorage.getItem(KEYS.BED_LAYOUT);
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
}

// ─── Actual Harvest Log ──────────────────────────────────────────────────────

export function loadActualHarvests(planId) {
    if (!isWeb) return [];
    try {
        const entries = JSON.parse(_getItem(KEYS.ACTUAL_HARVESTS) ?? '[]');
        return planId === undefined ? entries : entries.filter(row => row.planId == null || row.planId === planId);
    }
    catch { return []; }
}

/**
 * saveActualHarvest
 * ─────────────────
 * Logs a real harvest alongside an optional issue attribution so the system
 * can distinguish a pest problem from a genuine yield baseline miss.
 *
 * Schema:
 * {
 *   id: string,
 *   date: ISO string,
 *   bedNum: number,
 *   cropId: string | null,
 *   cropName: string,
 *   actualLbs: number,
 *   harvestUnit: string,           // 'lbs' | 'bunches' | 'flats' | 'pints' | 'half-pints' | 'quarts'
 *   hasIssue: boolean,           // Was there a problem this season?
 *   issueCategories: string[],   // ['Fungus', 'Insect', 'Poor Germination', 'Irrigation', 'Heat']
 *   issueNote: string,           // Free-text explanation (optional)
 * }
 */
export function saveActualHarvest({ planId = null, bedNum, cropId, cropName, actualLbs, harvestUnit = 'lbs', hasIssue = false, issueCategories = [], issueNote = '', date = null }) {
    try {
        const existing = loadActualHarvests();
        const entry = {
            id: `ah_${Date.now()}`,
            date: date || new Date().toISOString(),
            planId,
            bedNum,
            cropId: cropId ?? null,
            cropName,
            actualLbs: parseFloat(actualLbs) || 0,
            harvestUnit: harvestUnit || 'lbs',
            hasIssue: Boolean(hasIssue),
            issueCategories: Array.isArray(issueCategories) ? issueCategories : [],
            issueNote: issueNote?.trim() ?? '',
        };
        const ok = _setItem(KEYS.ACTUAL_HARVESTS, JSON.stringify([entry, ...existing]));
        return ok ? entry : null;
    } catch { return null; }
}

/**
 * Update the date of an existing actual harvest.
 */
export function updateActualHarvestDate(id, newDateISO) {
    try {
        const existing = loadActualHarvests();
        const idx = existing.findIndex(e => e.id === id);
        if (idx >= 0) {
            existing[idx].date = newDateISO;
            _setItem(KEYS.ACTUAL_HARVESTS, JSON.stringify(existing));
        }
    } catch {}
}


export function deleteActualHarvest(id) {
    if (!isWeb) return false;
    try {
        const updated = loadActualHarvests().filter(h => h.id !== id);
        return _setItem(KEYS.ACTUAL_HARVESTS, JSON.stringify(updated));
    } catch { return false; }
}

// ─── Revenue Goal ─────────────────────────────────────────────────────────────

export function saveRevenueGoal(amount) {
    return _setItem(KEYS.REVENUE_GOAL, String(amount));
}

export function loadRevenueGoal() {
    if (!isWeb) return 0;
    try { return parseFloat(_getItem(KEYS.REVENUE_GOAL) ?? '0') || 0; }
    catch { return 0; }
}

/**
 * Save versioned Reverse-Engineer Revenue Goal planner draft.
 * Preserves scalar `acrelogic_revenue_goal` compatibility when targetRevenueDollars > 0.
 */
export function saveRevenuePlanDraft(draft) {
    if (!isWeb || !draft || typeof draft !== 'object') return false;
    try {
        const wrapped = wrapVersionedPayload(draft, { catalogVersion: '2026.12.2' });
        const ok = _setItem(KEYS.REVENUE_PLAN_DRAFT, JSON.stringify(wrapped));
        const target = Number(draft.targetRevenueDollars);
        if (ok && Number.isFinite(target) && target > 0) {
            saveRevenueGoal(target);
        }
        return ok;
    } catch (e) {
        console.warn('[Persistence] Failed to save revenue plan draft:', e);
        return false;
    }
}

/**
 * Load versioned Reverse-Engineer Revenue Goal planner draft.
 * Falls back to legacy scalar `acrelogic_revenue_goal` when no draft exists yet.
 */
export function loadRevenuePlanDraft() {
    if (!isWeb) return null;
    try {
        const raw = _getItem(KEYS.REVENUE_PLAN_DRAFT);
        if (raw) {
            const parsed = JSON.parse(raw);
            const unwrapped = unwrapVersionedPayload(parsed, null);
            if (unwrapped && typeof unwrapped === 'object') return unwrapped;
        }
        const scalar = loadRevenueGoal();
        if (scalar > 0) return { targetRevenueDollars: scalar };
        return null;
    } catch (e) {
        console.warn('[Persistence] Failed to load revenue plan draft:', e);
        return null;
    }
}

/**
 * Clear ONLY the Reverse-Engineer Revenue Goal draft (never wipes farm plans, blocks, or scalar goal).
 */
export function clearRevenuePlanDraft() {
    if (!isWeb) return false;
    return _removeItem(KEYS.REVENUE_PLAN_DRAFT);
}

// ─── Bed Rotation History ─────────────────────────────────────────────────────
//
// Schema (keyed by year string):
// {
//   "2024": {
//     "1": {                               // bed number as string key
//       successions: [
//         { crop_id, crop_name, category, start_date, end_date }
//       ],
//       savedAt: ISO string
//     }
//   }
// }

export function loadRotationHistory() {
    if (!isWeb) return {};
    try { return JSON.parse(_getItem(KEYS.ROTATION_HISTORY) ?? '{}'); }
    catch { return {}; }
}

/**
 * saveSeasonSnapshot
 * ──────────────────
 * Captures all successions for every bed, keyed by season year.
 * Includes crop_name, crop_id, category for rotation scoring.
 * Called every time bedSuccessions changes so history is always current.
 *
 * @param {Object} bedSuccessions  — { [bedNum]: [{ crop_id, crop_name, category, start_date, end_date }] }
 * @param {number|string} year     — Season year (default = current year)
 */
export function saveSeasonSnapshot(bedSuccessions) {
    if (!isWeb) return;
    try {
        const history = loadRotationHistory();
        
        // Scan all beds and bucket their successions by year
        for (const [bedNum, succs] of Object.entries(bedSuccessions)) {
            if (!Array.isArray(succs) || succs.length === 0) continue;
            
            for (const s of succs) {
                if (!s.crop_id || !s.start_date) continue;
                
                // Which year(s) does this crop intersect?
                const startYear = parseInt(s.start_date.split('-')[0], 10);
                const endYear = s.end_date ? parseInt(s.end_date.split('-')[0], 10) : startYear;
                
                for (let y = startYear; y <= endYear; y++) {
                    const yearStr = String(y);
                    if (!history[yearStr]) history[yearStr] = {};
                    if (!history[yearStr][bedNum]) {
                        history[yearStr][bedNum] = { successions: [], savedAt: new Date().toISOString() };
                    }
                    
                    // Deduplicate
                    const existing = history[yearStr][bedNum].successions;
                    if (!existing.some(e => e.crop_id === s.crop_id && e.start_date === s.start_date)) {
                        existing.push({
                            crop_id:    s.crop_id,
                            crop_name:  s.crop_name,
                            category:   s.category,
                            start_date: s.start_date,
                            end_date:   s.end_date,
                        });
                        history[yearStr][bedNum].savedAt = new Date().toISOString();
                    }
                }
            }
        }
        
        _setItem(KEYS.ROTATION_HISTORY, JSON.stringify(history));
        return history;
    } catch (e) {
        console.warn('[Persistence] saveSeasonSnapshot failed:', e);
        return {};
    }
}

/**
 * getBedRotationHistory
 * ─────────────────────
 * Returns the history for a single bed across all saved seasons.
 * Returns [ { year, successions: [{ crop_id, crop_name, category }] } ] sorted newest first.
 */
export function getBedRotationHistory(bedNum) {
    const history = loadRotationHistory();
    const bedKey = String(bedNum);
    return Object.entries(history)
        .filter(([, snap]) => snap[bedKey])
        .map(([year, snap]) => ({ year, ...snap[bedKey] }))
        .sort((a, b) => Number(b.year) - Number(a.year));
}

/**
 * getPriorYearBedCrops
 * ─────────────────────
 * Returns the list of { crop_id, crop_name, category } that were in a given bed
 * during the most recent prior year (year - 1). Used by the succession engine.
 */
export function getPriorYearBedCrops(bedNum, currentYear) {
    const history = loadRotationHistory();
    const priorYear = String((currentYear ?? new Date().getFullYear()) - 1);
    const snap = history[priorYear];
    if (!snap) return [];
    const bedSnap = snap[String(bedNum)];
    if (!bedSnap) return [];
    // Support both new schema ({successions: []}) and old schema ({crop_id, crop_name})
    if (bedSnap.successions) return bedSnap.successions;
    if (bedSnap.crop_id) return [{ crop_id: bedSnap.crop_id, crop_name: bedSnap.crop_name, category: null }];
    return [];
}

export function clearRotationHistory() {
    if (!isWeb) return false;
    return _removeItem(KEYS.ROTATION_HISTORY);
}


// ─── Multi-Block Farm Designer ────────────────────────────────────────────────
const BLOCKS_KEY = 'acrelogic_farm_blocks';

/**
 * Block schema:
 * {
 *   id: string (uuid),
 *   name: string,           // "Block A", "North Field", etc.
 *   inputMode: 'beds' | 'dimensions' | 'autofill',
 *
 *   // beds mode
 *   bedCount: number,
 *   bedLengthFt: number,    // nominal (max) bed length in ft — kept for legacy reads
 *
 *   // Variable-length tapered beds (generated by geometryPacker)
 *   // When present, supersedes bedCount + bedLengthFt for all area/length calculations.
 *   customBedLengths: number[],   // e.g. [100, 100, 95, 90, 85]  (one entry per bed)
 *
 *   // Spatial geometry produced by geometryPacker / satellite draw tool
 *   geometry: GeoJSON Polygon | null,       // single-polygon block boundary
 *   bedGeometries: GeoJSON Polygon[] | null, // one polygon per bed from packBeds()
 *
 *   // autofill metadata
 *   autofillOrientation: 'NS' | 'EW' | null,
 *
 *   // dimensions mode
 *   blockLengthFt: number,
 *   blockWidthFt: number,
 *   // (bedCount auto-calculated)
 *
 *   bedWidthFt: number,     // default 4ft (geometryPacker) or 2.5ft (legacy)
 *   pathwayWidthFt: number, // default 2ft (geometryPacker) or 4ft (legacy)
 *   bisectingRoad: {
 *     enabled: boolean,
 *     orientation: 'NS' | 'EW',
 *     widthFt: number,
 *   },
 *   familyAssignment: string,  // "Brassica", "Allium", "Mixed", etc.
 *   gridPosition: { col: number, row: number }, // for farm map arrangement
 *   createdAt: string,
 *   updatedAt: string,
 * }
 */

/**
 * normalizeBlock
 * ──────────────
 * Ensures a block object has consistent fields regardless of how it was created.
 * Safe to call before saveBlock() — returns a new object without mutating the input.
 *
 * Rules applied:
 *  • If customBedLengths is present, set bedCount = customBedLengths.length and
 *    bedLengthFt = Math.round(avg) so legacy consumers (e.g. succession engine)
 *    always have a usable scalar fallback.
 *  • Coerce bedCount and bedLengthFt to numbers when they come in as strings.
 */
export const PERSISTENCE_SCHEMA_VERSION = 2;

export function wrapVersionedPayload(data, meta = {}) {
    return {
        schemaVersion: PERSISTENCE_SCHEMA_VERSION,
        catalogVersion: meta.catalogVersion ?? '2026.12.2',
        planId: meta.planId ?? null,
        revision: Number.isFinite(meta.revision) ? meta.revision : 1,
        updatedAt: new Date().toISOString(),
        data,
    };
}

export function unwrapVersionedPayload(raw, fallback = null) {
    if (raw === null || raw === undefined) return fallback;
    let parsed = raw;
    if (typeof raw === 'string') {
        try {
            parsed = JSON.parse(raw);
        } catch {
            return fallback;
        }
    }
    if (parsed && typeof parsed === 'object' && 'schemaVersion' in parsed && 'data' in parsed) {
        return parsed.data;
    }
    return parsed;
}

export function normalizeBlock(block) {
    const out = { ...block };
    if (Array.isArray(out.customBedLengths) && out.customBedLengths.length > 0) {
        const lengths = out.customBedLengths.map(Number).filter(n => Number.isFinite(n) && n > 0);
        out.customBedLengths = lengths;
        out.bedCount = lengths.length;
        out.bedLengthFt = lengths.length > 0
            ? Math.round(lengths.reduce((s, l) => s + parseFloat(l), 0) / lengths.length)
            : (parseFloat(out.bedLengthFt) || 100);
    } else {
        out.bedCount = parseInt(out.bedCount, 10) || 0;
        out.bedLengthFt = parseFloat(out.bedLengthFt) || 100;
    }
    out.bedWidthFt = parseFloat(out.bedWidthFt) || 2.5;
    out.pathwayWidthFt = Number.isFinite(parseFloat(out.pathwayWidthFt))
        ? parseFloat(out.pathwayWidthFt)
        : 1;
    return out;
}

export function loadBlocks() {
    if (!isWeb) return [];
    try {
        const raw = _getItem(BLOCKS_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (e) {
        console.warn('[Persistence] loadBlocks failed:', e);
        return [];
    }
}

/**
 * getUsedBlockNames
 * ─────────────────
 * Returns a Set of all block names currently in use (lowercased, trimmed)
 * across ALL blocks in localStorage — ignoring planId.
 *
 * This is the single source of truth for duplicate-name enforcement.
 * Every creation flow (BlockSetupWizard, FarmSatellite stamp, draw-boundary,
 * autofill) must consult this set before saving a new block.
 *
 * @param {string|null} excludeBlockId - Optional block ID to exclude from the
 *   set (used when editing an existing block so its own current name doesn't
 *   block a rename to the same value).
 * @returns {Set<string>}
 */
export function getUsedBlockNames(excludeBlockId = null) {
    try {
        const blocks = loadBlocks();
        const names = new Set();
        for (const b of blocks) {
            if (excludeBlockId && b.id === excludeBlockId) continue;
            if (b.name) names.add(b.name.trim().toLowerCase());
        }
        return names;
    } catch {
        return new Set();
    }
}

/**
 * generateUniqueBlockName
 * ───────────────────────
 * Generates the next available sequential block name (e.g. "Block 1", "Block 2")
 * that is not already in the used-names registry.
 *
 * Uses numeric suffixes to distinguish from the wizard's alphabetic auto-names
 * (Block A, Block B) while still checking against ALL existing names so neither
 * flow can produce a collision.
 *
 * @param {Set<string>} [usedNames] - Optional pre-fetched set of used names.
 *   If omitted, it's fetched fresh from localStorage.
 * @returns {string} e.g. "Block 1", "Block 2", etc.
 */
export function generateUniqueBlockName(usedNames = null) {
    const names = usedNames ?? getUsedBlockNames();
    let n = 1;
    while (names.has(`block ${n}`)) n++;
    return `Block ${n}`;
}

function _writeVerified(key, serialized) {
    if (!_setItem(key, serialized)) return false;
    const readback = _getItem(key);
    if (readback !== serialized) {
        console.warn(`[Persistence] Readback verification failed for ${key}`);
        return false;
    }
    return true;
}

function _saveBlocks(blocks) {
    return _writeVerified(BLOCKS_KEY, JSON.stringify(blocks));
}

export function saveBlock(block) {
    const blocks = loadBlocks();
    const now = new Date().toISOString();
    const existing = blocks.findIndex(b => b.id === block.id);
    const updated = { ...block, updatedAt: now };
    if (existing >= 0) {
        blocks[existing] = updated;
    } else {
        blocks.push({ ...updated, createdAt: now });
    }
    _saveBlocks(blocks);
    return updated;
}

export function deleteBlock(blockId) {
    const blocks = loadBlocks().filter(b => b.id !== blockId);
    const ok = _saveBlocks(blocks);
    if (!ok) return false;
    // Also clean up bed successions for this block
    _removeItem(`acrelogic_block_beds_${blockId}`);
    return true;
}

export function updateBlockGridPosition(blockId, col, row) {
    const blocks = loadBlocks();
    const idx = blocks.findIndex(b => b.id === blockId);
    if (idx >= 0) {
        blocks[idx].gridPosition = { col, row };
        blocks[idx].updatedAt = new Date().toISOString();
        _saveBlocks(blocks);
    }
}

// ─── Per-block bed succession storage ─────────────────────────────────────────
// New shape (v2): { [bedNum]: { successions: [...], shelterType: 'none'|'rowCover'|'greenhouse' } }
// Old shape (v1): { [bedNum]: [...successions] }  ← auto-migrated on load
export function loadBlockBeds(blockId) {
    if (!isWeb) return {};
    try {
        const raw = _getItem(`acrelogic_block_beds_${blockId}`);
        if (!raw) return {};
        const stored = JSON.parse(raw);
        const migrated = {};
        for (const [bedNum, value] of Object.entries(stored)) {
            if (Array.isArray(value)) {
                migrated[bedNum] = { successions: value, shelterType: 'none' };
            } else if (value && typeof value === 'object') {
                migrated[bedNum] = {
                    successions: value.successions ?? [],
                    shelterType: value.shelterType ?? 'none',
                };
            }
        }
        return migrated;
    } catch (e) {
        console.warn('[Persistence] loadBlockBeds failed:', e);
        return {};
    }
}

export function saveBlockBeds(blockId, bedData) {
    if (!isWeb) return;
    _setItem(`acrelogic_block_beds_${blockId}`, JSON.stringify(bedData));
}

// ─── Named Farm Plans ─────────────────────────────────────────────────────────
// A "farm plan" is a named container that groups blocks together.
// Schema: { id, name, location, farmProfile, createdAt, updatedAt }
// Blocks reference a plan via block.planId.
//
// Migration: any existing blocks without a planId are automatically moved into
// a "Default Plan" the first time loadFarmPlans() is called.

const FARM_PLANS_KEY = 'acrelogic_farm_plans';

function _loadRawPlans() {
    if (!isWeb) return [];
    try {
        const raw = _getItem(FARM_PLANS_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (e) {
        console.warn('[Persistence] loadRawPlans failed:', e);
        return [];
    }
}

function _savePlans(plans) {
    return _writeVerified(FARM_PLANS_KEY, JSON.stringify(plans));
}

/**
 * Migrate any blocks that don't have a planId into a "Default Plan".
 * Safe to call multiple times — only runs if unassigned blocks exist.
 */
export function migrateBlocksToDefaultPlan() {
    if (!isWeb) return null;
    const blocks = loadBlocks();
    const unassigned = blocks.filter(b => !b.planId);
    if (unassigned.length === 0) return null;

    const plans = _loadRawPlans();
    // Find or create "Default Plan"
    let defaultPlan = plans.find(p => p.isDefault);
    if (!defaultPlan) {
        let parsedProfile = null;
        try {
            const rawProfile = _getItem(KEYS.FARM_PROFILE);
            parsedProfile = rawProfile ? JSON.parse(rawProfile) : null;
        } catch (e) {
            console.warn('[Persistence] Failed to parse farm profile during migration:', e);
            parsedProfile = null;
        }
        defaultPlan = {
            id: `plan_default_${Date.now()}`,
            name: 'Default Plan',
            isDefault: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            farmProfile: parsedProfile,
        };
        plans.unshift(defaultPlan);
        // Never tag blocks with a planId that failed to persist!
        if (!_savePlans(plans)) {
            console.warn('[Persistence] Aborting block migration because default plan write failed.');
            return null;
        }
    }

    // Tag each unassigned block with the default planId
    const updatedBlocks = blocks.map(b =>
        b.planId ? b : { ...b, planId: defaultPlan.id, updatedAt: new Date().toISOString() }
    );
    if (!_saveBlocks(updatedBlocks)) {
        console.warn('[Persistence] Failed to persist migrated block assignments.');
        return null;
    }
    return defaultPlan;
}

export function loadFarmPlans() {
    if (!isWeb) return [];
    // Auto-migrate orphaned blocks on load
    migrateBlocksToDefaultPlan();

    const plans = _loadRawPlans();
    const allBlocks = loadBlocks();

    // Enrich each plan with block count + last-updated
    return plans.map(plan => {
        const planBlocks = allBlocks.filter(b => b.planId === plan.id);
        const lastActivity = planBlocks.reduce((latest, b) => {
            const t = b.updatedAt ?? b.createdAt ?? '';
            return t > latest ? t : latest;
        }, plan.updatedAt ?? '');
        return {
            ...plan,
            blockCount: planBlocks.length,
            lastActivity,
        };
    });
}

export function saveFarmPlan(plan) {
    if (!isWeb) return plan;
    const plans = _loadRawPlans();
    const now = new Date().toISOString();
    const idx = plans.findIndex(p => p.id === plan.id);
    const updated = { ...plan, updatedAt: now };
    if (idx >= 0) {
        plans[idx] = updated;
    } else {
        plans.unshift({ ...updated, createdAt: now });
    }
    _savePlans(plans);
    return updated;
}

export function getFarmBoundaryKey(planId) {
    return planId ? `farm_total_${planId}` : 'farm_total';
}

export function deleteFarmPlan(planId) {
    if (!isWeb || !planId) return false;
    // Capture child blocks BEFORE modifying storage
    const blocks = loadBlocks();
    const planBlocks = blocks.filter(b => b.planId === planId);
    const removedBlockIds = new Set(planBlocks.map(b => b.id));

    // Remove the parent plan FIRST so a failed parent write never orphans or deletes child data
    const remainingPlans = _loadRawPlans().filter(p => p.id !== planId);
    if (!_savePlans(remainingPlans)) {
        console.warn('[Persistence] deleteFarmPlan aborted: failed to remove parent plan.');
        return false;
    }

    // Now remove remaining child blocks and associated data
    _saveBlocks(blocks.filter(b => b.planId !== planId));
    planBlocks.forEach(b => {
        _removeItem(`acrelogic_block_beds_${b.id}`);
    });

    // Clean up plan-scoped crop selections and obstacles
    _removeItem(`acrelogic_plan_crops_${planId}`);
    _removeItem(`acrelogic_obstacles_${planId}`);

    // Clean up plan-scoped farm boundary and polygons/prefs belonging ONLY to removed blocks
    // (Never delete legacy unscoped 'farm_total' so other legacy plans are preserved.)
    const scopedBoundaryKey = getFarmBoundaryKey(planId);
    const keysToClean = new Set(removedBlockIds);
    if (scopedBoundaryKey !== 'farm_total') keysToClean.add(scopedBoundaryKey);

    try {
        const polyRaw = _getItem('acrelogic_block_polygons');
        if (polyRaw) {
            const polys = JSON.parse(polyRaw);
            let changed = false;
            keysToClean.forEach(id => {
                if (id in polys) { delete polys[id]; changed = true; }
            });
            if (changed) _setItem('acrelogic_block_polygons', JSON.stringify(polys));
        }
    } catch (e) {
        console.warn('[Persistence] Failed to clean polygons for deleted plan:', e);
    }
    try {
        const prefsRaw = _getItem('AcreLogic_Map_Preferences');
        if (prefsRaw) {
            const prefs = JSON.parse(prefsRaw);
            let changed = false;
            keysToClean.forEach(id => {
                if (id in prefs) { delete prefs[id]; changed = true; }
            });
            if (changed) _setItem('AcreLogic_Map_Preferences', JSON.stringify(prefs));
        }
    } catch (e) {
        console.warn('[Persistence] Failed to clean map prefs for deleted plan:', e);
    }

    // Clear active planId pointer only if it matches the deleted plan
    if (_getItem(KEYS.PLAN_ID) === planId) {
        _removeItem(KEYS.PLAN_ID);
    }
    return true;
}

export function loadBlocksForPlan(planId) {
    if (!planId) return [];
    return loadBlocks().filter(b => b.planId === planId);
}

/** Create a new empty farm plan and return it */
export function createFarmPlan(name, farmProfile, id = null) {
    if (!isWeb) return null;
    const plan = {
        id: id || `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: name || 'New Farm Plan',
        farmProfile: farmProfile ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
    };
    saveFarmPlan(plan);
    return plan;
}

// ─── Selected Crops ────────────────────────────────────────────────────────
// Transient state for selected crops inside a plan

export function loadPlanCrops(planId) {
    if (!isWeb) return [];
    // A null/undefined planId means a new project with no ID yet — return empty immediately.
    // Do NOT fall back to global_library; that would bleed another project's crop selections
    // into a fresh project that has never visited the VegetableGrid.
    if (!planId) return [];
    try {
        const raw = _getItem(`acrelogic_plan_crops_${planId}`);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
        }
        return [];
    } catch { return []; }
}

export function savePlanCrops(planId, cropIds) {
    if (!isWeb) return;
    // Do not write without a planId — writing to global_library would contaminate future
    // new projects that haven't selected any crops yet.
    if (!planId) return;
    _setItem(`acrelogic_plan_crops_${planId}`, JSON.stringify(cropIds));
}

// ─── Cross-Block Global Bed Clipboard ─────────────────────────────────────────

let _bedClipboard = [];

/**
 * Saves an array of bed structures { successions: [], shelterType: '' } 
 * to the global clipboard for cross-block pasting.
 */
export function setClipboardBeds(beds) {
    _bedClipboard = Array.isArray(beds) ? [...beds] : [];
}

/**
 * Returns the currently copied bed array.
 */
export function getClipboardBeds() {
    return _bedClipboard;
}

export function clearClipboardBeds() {
    _bedClipboard = [];
}

