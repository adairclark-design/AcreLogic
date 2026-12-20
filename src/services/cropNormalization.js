/**
 * cropNormalization.js
 * ════════════════════
 * Single canonical normalization, unit-basis, and pricing contract for AcreLogic.
 * Zero React Native imports so both app runtime (web/native) and Node unit tests
 * can import this module directly.
 */
import { CROP_RETAIL_PRICES, getRegionalMultiplier } from './cropPricing.js';

export const CATALOG_VERSION = '2026.12.3';

/**
 * Permanent compatibility alias map: legacy or variant ID -> canonical ID.
 * Never delete an existing crops.json ID without keeping an alias here so
 * saved plans, successions, and seed orders never orphan.
 */
export const CROP_ID_ALIASES = {
    pepper_jalapeno: 'pepper_jalapeño',
};

const VALID_FEED_CLASSES = new Set(['heavy', 'medium', 'light', 'legume', 'cover_crop']);

const BROADCAST_IDS = new Set(['shoots', 'annual_ryegrass', 'cover_crop_ryegrass']);
const CUT_AND_COME_AGAIN_GREENS = new Set([
    'arugula_standard', 'spinach_bloomsdale', 'lettuce_mesclun', 'mesclun',
    'baby_kale', 'asian_mix', 'mache', 'claytonia', 'mustard_mix', 'watercress_standard',
]);

// Explicitly labeled category-level fallback estimates (only used when no
// user override and no verified crop-specific price exist).
export const CATEGORY_RETAIL_ESTIMATE = {
    Greens: 6.0,
    Herb: 8.0,
    Root: 3.0,
    Tuber: 2.75,
    Allium: 3.5,
    Brassica: 3.5,
    Nightshade: 4.5,
    Cucurbit: 2.5,
    Legume: 4.5,
    Fruit: 5.0,
    Grain: 3.0,
    Specialty: 6.0,
    Flower: 12.0,
};

export const CATEGORY_WHOLESALE_ESTIMATE = {
    Greens: 4.0,
    Herb: 5.0,
    Root: 1.75,
    Tuber: 1.5,
    Allium: 2.0,
    Brassica: 2.0,
    Nightshade: 2.75,
    Cucurbit: 1.5,
    Legume: 2.75,
    Fruit: 3.0,
    Grain: 1.75,
    Specialty: 4.0,
    Flower: 8.0,
};

export const CATEGORY_WHOLESALE_BUNCH_ESTIMATE = {
    Root: 2.50,
    Greens: 2.50,
    Herb: 2.25,
    Allium: 2.25,
    Brassica: 2.75,
};

export const CATEGORY_ORGANIC_DEFAULT_PCT = {
    Greens: 25,
    Herb: 30,
    Root: 25,
    Tuber: 25,
    Allium: 20,
    Brassica: 25,
    Nightshade: 25,
    Cucurbit: 20,
    Legume: 25,
    Fruit: 30,
    Grain: 25,
    Specialty: 30,
    Flower: 20,
};

export function resolveCropId(id) {
    if (!id || typeof id !== 'string') return id;
    return CROP_ID_ALIASES[id] ?? id;
}

export function parseStringArray(val) {
    if (Array.isArray(val)) return val.map(x => String(x).trim().toLowerCase()).filter(Boolean);
    if (typeof val === 'string' && val.trim()) {
        try {
            const parsed = JSON.parse(val);
            if (Array.isArray(parsed)) {
                return parsed.map(x => String(x).trim().toLowerCase()).filter(Boolean);
            }
        } catch {
            return val.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
        }
    }
    return [];
}

function deriveProductionType(crop) {
    const cat = crop.category;
    const id = crop.id;
    const rows = Number(crop.rows_per_30in_bed);
    const inRow = Number(crop.in_row_spacing_in);

    if (cat === 'Cover Crop' || crop.yield_unit === 'soil_improvement') return 'cover_crop';
    if (cat === 'Flower') return 'cut_flower';
    if (BROADCAST_IDS.has(id) || (inRow === 0 && cat !== 'Fruit')) return 'broadcast';
    if (cat === 'Fruit' && (rows === 0 || inRow >= 48)) return 'tree';
    if (crop.planting_method === 'crown' || crop.planting_method === 'slip' || crop.planting_method === 'clove' || crop.planting_method === 'tuber') {
        return 'vegetative';
    }
    if (typeof crop.harvest_window_days === 'number' && crop.harvest_window_days >= 120 && cat === 'Fruit') {
        return 'perennial';
    }
    return 'row_crop';
}

function deriveYieldBasis(crop, productionType) {
    if (productionType === 'cover_crop') return 'soil_improvement';
    if (productionType === 'cut_flower') {
        return Number(crop.yield_bunches_per_100ft) > 0 ? 'bunches_100ft' : 'unknown';
    }
    if (productionType === 'broadcast' || CUT_AND_COME_AGAIN_GREENS.has(crop.id)) {
        return 'bed_100ft';
    }
    if (productionType === 'tree') return 'row_100ft';
    return 'row_100ft';
}

function deriveYieldUnit(crop, productionType) {
    if (productionType === 'cover_crop') return 'soil_improvement';
    if (productionType === 'cut_flower') return 'bunches';
    const raw = (crop.yield_unit || '').toLowerCase();
    if (raw === 'lb' || raw === 'lbs') return 'lbs';
    if (raw === 'bunch' || raw === 'bunches') return 'bunches';
    if (raw === 'stem' || raw === 'stems') return 'stems';
    if (raw === 'head' || raw === 'heads') return 'heads';
    if (raw === 'each' || raw === 'bulb' || raw === 'bulbs' || raw === 'ear' || raw === 'ears') return 'each';
    return Number(crop.yield_lbs_per_100ft) > 0 ? 'lbs' : 'unknown';
}

function normalizeGerminationRate(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return 0.8;
    if (num > 1 && num <= 100) return num / 100;
    if (num > 0 && num <= 1) return num;
    return 0.8;
}

function deriveYieldConfidence(crop, productionType) {
    if (productionType === 'cover_crop') return 'verified';
    if (productionType === 'cut_flower') {
        return Number(crop.yield_bunches_per_100ft) > 0 ? 'estimated' : 'unknown';
    }
    const y = Number(crop.yield_lbs_per_100ft);
    const b = Number(crop.yield_bunches_per_100ft);
    if (!(y > 0) && !(b > 0)) return 'unknown';

    // Biological plausibility gate: single-harvest root/tuber/allium crops cannot yield >1 bunch per plant
    if (
        deriveYieldUnit(crop, productionType) === 'bunches' &&
        ['Root', 'Tuber', 'Allium'].includes(crop.category) &&
        b > 0
    ) {
        const spacingIn = Number(crop.in_row_spacing_in);
        const plantsRow = Number.isFinite(spacingIn) && spacingIn > 0 ? (1200 / spacingIn) : null;
        if (plantsRow && (b / plantsRow) > 1.0) {
            return 'unknown';
        }
    }

    if (crop.harvest_expectation && String(crop.harvest_expectation).trim().length > 0) {
        return 'verified';
    }
    return 'estimated';
}

/**
 * Normalize a single crop record from crops.json or SQLite row.
 */
export function normalizeCropRecord(rawCrop) {
    if (!rawCrop || typeof rawCrop !== 'object') return null;

    const feedClassRaw = String(rawCrop.feed_class ?? 'medium').trim().toLowerCase();
    const feed_class = VALID_FEED_CLASSES.has(feedClassRaw) ? feedClassRaw : 'medium';

    const production_type = deriveProductionType(rawCrop);
    const yield_basis = deriveYieldBasis(rawCrop, production_type);
    const yield_unit = deriveYieldUnit(rawCrop, production_type);
    const yield_confidence = deriveYieldConfidence(rawCrop, production_type);
    const germination_rate_pct = normalizeGerminationRate(rawCrop.germination_rate_pct);

    const rotation_cannot_follow = parseStringArray(rawCrop.rotation_cannot_follow);
    const rotation_prefers_after = parseStringArray(rawCrop.rotation_prefers_after);
    const interplant_compatible = parseStringArray(rawCrop.interplant_compatible);

    return {
        ...rawCrop,
        feed_class,
        production_type,
        yield_basis,
        seed_rate_basis: rawCrop.seed_rate_basis || 'bed_100ft',
        yield_unit,
        yield_period: 'cycle', // yield_lbs_per_100ft is cumulative across harvest_count
        yield_confidence,
        germination_rate_pct,
        rotation_cannot_follow,
        rotation_prefers_after,
        interplant_compatible,
        late_transplant_tolerant: Boolean(rawCrop.late_transplant_tolerant),
        overwinter_cover: Boolean(rawCrop.overwinter_cover),
    };
}

/**
 * Plants per 100 linear feet of a SINGLE row.
 * Returns null for broadcast/cover crops or invalid spacing (never Infinity/NaN).
 */
export function getPlantsPer100RowFt(crop) {
    if (!crop) return null;
    if (crop.production_type === 'broadcast' || crop.production_type === 'cover_crop') return null;
    const inRow = Number(crop.in_row_spacing_in);
    if (!Number.isFinite(inRow) || inRow <= 0) return null;
    return 1200 / inRow;
}

/**
 * Plants per 100 linear feet of a standard 30-inch bed (across all rows in the bed).
 * Returns null for broadcast/cover crops or non-positive rows/spacing.
 */
export function getPlantsPer100BedFt(crop) {
    const perRow = getPlantsPer100RowFt(crop);
    if (perRow === null) return null;
    const rows = Number(crop.rows_per_30in_bed);
    if (!Number.isFinite(rows) || rows <= 0) return null;
    return perRow * rows;
}

/**
 * Dimensionally-consistent marketable yield per productive plant (per cycle).
 * Returns { amount, unit, basis, confidence } or null when unavailable.
 */
export function getMarketableYieldPerPlant(crop) {
    if (!crop || crop.production_type === 'cover_crop' || crop.yield_confidence === 'unknown') {
        return null;
    }

    const useBunches = crop.production_type === 'cut_flower' ||
        (crop.yield_unit === 'bunches' && Number(crop.yield_bunches_per_100ft) > 0);
    const yield100 = useBunches
        ? Number(crop.yield_bunches_per_100ft)
        : Number(crop.yield_lbs_per_100ft);

    if (!Number.isFinite(yield100) || yield100 <= 0) return null;

    const denom = crop.yield_basis === 'bed_100ft'
        ? getPlantsPer100BedFt(crop)
        : getPlantsPer100RowFt(crop);

    if (!denom || !Number.isFinite(denom) || denom <= 0) return null;

    return {
        amount: yield100 / denom,
        unit: useBunches ? 'bunches' : 'lbs',
        basis: crop.yield_basis,
        confidence: crop.yield_confidence,
    };
}

/**
 * Strict price precedence resolver — NEVER uses Math.max across sources.
 * Precedence:
 *   1. Grower-entered overridePrice (> 0)         -> source: 'user_override'
 *   2. Verified crop-specific price (> 0)         -> source: 'crop_verified'
 *   3. Explicitly labeled category estimate (> 0) -> source: 'category_estimate'
 *   4. Unavailable                                -> { price: null, source: 'unavailable' }
 *
 * Uses strict `> 0` checks (NEVER `??`) so stored `0` values (e.g. comfrey/tyfon)
 * never silently produce $0 revenue.
 */
export function resolveCropPricing(crop, opts = {}) {
    if (!crop) return { price: null, unit: 'lb', source: 'unavailable', regionalMultiplier: 1, organicMultiplier: 1 };

    const {
        channel = 'farmers_market',
        zipCode = null,
        isOrganic = false,
        overridePrice = null,
    } = opts;

    const regionalMultiplier = zipCode ? getRegionalMultiplier(zipCode) : 1.0;
    const isBunch = crop.production_type === 'cut_flower' || crop.yield_unit === 'bunches';
    const unit = isBunch ? 'bunch' : 'lb';

    // 1. User override (always wins — already reflects grower's exact market price)
    const userVal = Number(overridePrice);
    if (Number.isFinite(userVal) && userVal > 0) {
        return {
            price: userVal,
            unit,
            source: 'user_override',
            regionalMultiplier: 1.0,
            organicMultiplier: 1.0,
        };
    }

    const cat = crop.category;
    const organicPct = Number.isFinite(Number(crop.organic_premium_pct)) && Number(crop.organic_premium_pct) > 0
        ? Number(crop.organic_premium_pct)
        : (CATEGORY_ORGANIC_DEFAULT_PCT[cat] ?? 25);
    const organicMultiplier = isOrganic
        ? (channel === 'wholesale' ? 1 + organicPct / 100 : 1.10)
        : 1.0;

    let basePrice = null;
    let source = 'unavailable';

    if (channel === 'wholesale') {
        if (isBunch) {
            const wsBunch = Number(crop.wholesale_price_per_bunch);
            if (Number.isFinite(wsBunch) && wsBunch > 0) {
                basePrice = wsBunch;
                source = 'crop_verified';
            } else if (CATEGORY_WHOLESALE_BUNCH_ESTIMATE[cat] > 0) {
                basePrice = CATEGORY_WHOLESALE_BUNCH_ESTIMATE[cat];
                source = 'category_estimate';
            }
        } else {
            const ws = Number(crop.wholesale_price_per_lb);
            if (Number.isFinite(ws) && ws > 0) {
                basePrice = ws;
                source = 'crop_verified';
            } else if (CATEGORY_WHOLESALE_ESTIMATE[cat] > 0) {
                basePrice = CATEGORY_WHOLESALE_ESTIMATE[cat];
                source = 'category_estimate';
            }
        }
    } else if (channel === 'farmers_market') {
        if (isBunch) {
            // Never apply $/lb retail tables directly as $/bunch prices
            const wsBunch = Number(crop.wholesale_price_per_bunch);
            if (Number.isFinite(wsBunch) && wsBunch > 0) {
                basePrice = Math.round(wsBunch * 1.5 * 100) / 100;
                source = 'category_estimate';
            } else if (CATEGORY_WHOLESALE_BUNCH_ESTIMATE[cat] > 0) {
                basePrice = Math.round(CATEGORY_WHOLESALE_BUNCH_ESTIMATE[cat] * 1.5 * 100) / 100;
                source = 'category_estimate';
            }
        } else {
            const ret = Number(CROP_RETAIL_PRICES[crop.id]);
            if (Number.isFinite(ret) && ret > 0) {
                basePrice = ret;
                source = 'crop_verified';
            } else {
                const ws = Number(crop.wholesale_price_per_lb);
                if (Number.isFinite(ws) && ws > 0) {
                    // Only fall back to wholesale-derived estimate when no retail price exists
                    basePrice = Math.round(ws * 1.5 * 100) / 100;
                    source = 'category_estimate';
                } else if (CATEGORY_RETAIL_ESTIMATE[cat] > 0) {
                    basePrice = CATEGORY_RETAIL_ESTIMATE[cat];
                    source = 'category_estimate';
                }
            }
        }
    } else {
        // Unsupported channel (e.g. CSA share-value model not yet validated)
        return { price: null, unit, source: 'unavailable', regionalMultiplier, organicMultiplier };
    }

    if (basePrice === null) {
        return { price: null, unit, source: 'unavailable', regionalMultiplier, organicMultiplier };
    }

    return {
        price: Math.round(basePrice * organicMultiplier * regionalMultiplier * 100) / 100,
        basePrice,
        unit,
        source,
        regionalMultiplier,
        organicMultiplier,
    };
}
