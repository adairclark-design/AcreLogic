/**
 * cropCatalog.js
 * ══════════════
 * Single validated read interface over src/data/crops.json.
 * Normalizes all 721 records once at module load, indexes by canonical ID
 * plus CROP_ID_ALIASES, and exposes consistent selectors for every calculator.
 *
 * Note: Uses fs/createRequire fallback only? No — standard ESM JSON import
 * works in both Metro/Expo and Node >= 22 with `with { type: 'json' }`, OR
 * we keep `import cropData from '../data/crops.json'` for Metro and provide
 * `createCatalog(rawCrops)` for Node tests.
 */
import cropData from '../data/crops.json';
import {
    CATALOG_VERSION,
    CROP_ID_ALIASES,
    resolveCropId,
    normalizeCropRecord,
    getPlantsPer100RowFt,
    getPlantsPer100BedFt,
    getMarketableYieldPerPlant,
    resolveCropPricing,
    parseStringArray,
} from './cropNormalization.js';

export function buildCatalog(rawList) {
    const normalized = [];
    const byId = new Map();
    for (const raw of rawList || []) {
        const rec = normalizeCropRecord(raw);
        if (!rec || !rec.id) continue;
        normalized.push(rec);
        byId.set(rec.id, rec);
    }
    return {
        version: CATALOG_VERSION,
        crops: normalized,
        byId,
        getCrop(id) {
            const canonical = resolveCropId(id);
            return byId.get(canonical) ?? null;
        },
        getAllCrops() {
            return normalized;
        },
        getRevenueEligibleCrops({ includeFlowers = false } = {}) {
            return normalized.filter(c => {
                if (c.production_type === 'cover_crop') return false;
                if (!includeFlowers && c.production_type === 'cut_flower') return false;
                if (c.yield_confidence === 'unknown') return false;
                return getMarketableYieldPerPlant(c) !== null;
            });
        },
    };
}

const _defaultCatalog = buildCatalog(cropData?.crops ?? []);

export const getAllCrops = () => _defaultCatalog.getAllCrops();
export const getCrop = (id) => _defaultCatalog.getCrop(id);
export const getRevenueEligibleCrops = (opts) => _defaultCatalog.getRevenueEligibleCrops(opts);

export {
    CATALOG_VERSION,
    CROP_ID_ALIASES,
    resolveCropId,
    normalizeCropRecord,
    getPlantsPer100RowFt,
    getPlantsPer100BedFt,
    getMarketableYieldPerPlant,
    resolveCropPricing,
    parseStringArray,
};
