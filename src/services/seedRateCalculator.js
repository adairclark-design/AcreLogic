/**
 * seedRateCalculator.js
 * ═════════════════════
 * Single authoritative seed-rate calculation contract shared across
 * SeedOrderScreen, calendarGenerator, and future procurement tools.
 *
 * Uses an explicit `seed_rate_basis` ('bed_100ft' | 'row_100ft'), independent
 * from `yield_basis`, so multi-row direct-seeded beds never disagree 5x across
 * screens.
 *
 * Zero React Native imports so both Expo/Metro and Node ESM tests import directly.
 */

export function normalizeGerminationFraction(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return 0.8;
    if (num > 1 && num <= 100) return num / 100;
    if (num > 0 && num <= 1) return num;
    return 0.8;
}

/**
 * Compute buffered seed or transplant requirement for a bed planting.
 *
 * @param {object} crop - Crop catalog record
 * @param {object} [opts]
 * @param {number} [opts.bedLengthFt=50]
 * @param {number} [opts.coverageFraction=1.0]
 * @param {'bed_100ft'|'row_100ft'|null} [opts.seedRateBasis=null]
 * @returns {{ type: 'oz'|'seeds', val: number, basis: string, isCoverCrop?: boolean, plantCount?: number } | null}
 */
export function computeCropSeedRequirement(crop, { bedLengthFt = 50, coverageFraction = 1.0, seedRateBasis = null } = {}) {
    if (!crop) return null;

    const fraction = Number(coverageFraction) > 0 ? Number(coverageFraction) : 1.0;
    const bedLen = Number(bedLengthFt) > 0 ? Number(bedLengthFt) : 50;
    const rows = Number(crop.rows_per_30in_bed) > 0 ? Number(crop.rows_per_30in_bed) : 1;
    const basis = seedRateBasis || crop.seed_rate_basis || 'bed_100ft';

    if (crop.feed_class === 'cover_crop') {
        const buffer = 1 + (crop.loss_buffer_pct ?? 10) / 100;
        const rawOz = (bedLen / 100) * fraction * (Number(crop.seed_oz_per_100ft) > 0 ? Number(crop.seed_oz_per_100ft) : 80);
        return {
            type: 'oz',
            val: rawOz * buffer,
            basis: 'bed_100ft',
            isCoverCrop: true,
        };
    }

    const buffer = 1 + (crop.loss_buffer_pct ?? 20) / 100;
    const ozPer100 = Number(crop.seed_oz_per_100ft);

    // Transplant crops or crops without oz-rate metadata compute exact seed count
    if (crop.seed_type === 'TP' || !(Number.isFinite(ozPer100) && ozPer100 > 0)) {
        const spacingIn = Number(crop.in_row_spacing_in) > 0 ? Number(crop.in_row_spacing_in) : 12;
        const linearRowFt = bedLen * rows * fraction;
        const plantCount = (linearRowFt * 12) / spacingIn;
        const germRate = normalizeGerminationFraction(crop.germination_rate_pct);
        return {
            type: 'seeds',
            val: Math.ceil((plantCount * buffer) / germRate),
            basis: 'row_100ft',
            plantCount: Math.ceil(plantCount),
        };
    }

    // Direct-seeded crops with oz-rate metadata honor explicit seed_rate_basis
    const effectiveFt = basis === 'row_100ft' ? (bedLen * rows * fraction) : (bedLen * fraction);
    const rawOz = (effectiveFt / 100) * ozPer100;
    return {
        type: 'oz',
        val: rawOz * buffer,
        basis,
    };
}
