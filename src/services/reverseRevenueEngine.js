/**
 * reverseRevenueEngine.js
 * ═══════════════════════
 * Pure, deterministic Reverse-Engineer Revenue Goal engine for AcreLogic.
 * Zero React Native imports and zero direct JSON imports so both Expo/Metro
 * runtime and Node ESM tests can import this module directly.
 *
 * Creator's Philosophy Guardrail:
 *   primaryPlan strictly returns ONLY plant counts, spacing details, and
 *   planting dates/waves ("The rest is up to the user"). Financial/land/seed
 *   calculations live inside detailsByCrop for optional opt-in actions.
 */
import {
    resolveCropId,
    normalizeCropRecord,
    getMarketableYieldPerPlant,
    resolveCropPricing,
} from './cropNormalization.js';

export const SUPPORTED_STRATEGIES = Object.freeze(['balanced', 'space_efficient']);
export const SUPPORTED_CHANNELS = Object.freeze(['farmers_market', 'wholesale']);
const DEFAULT_SELL_THROUGH_RATE = 0.85;
const DEFAULT_ESTABLISHMENT_SURVIVAL_RATE = 0.90;
const CONSERVATIVE_YIELD_FACTOR = 0.80;
const DEFAULT_RELATIVE_PLANNING_DAYS = 150;
const DEFAULT_ROW_SPACING_IN = 18;
const MS_PER_DAY = 86400000;

// ─── Pure Local Calendar Date Arithmetic (No DST / UTC Drift) ────────────────

/**
 * Parse 'YYYY-MM-DD' into a pure calendar integer triple { y, m, d }.
 * Returns null if invalid (including impossible dates like 2026-02-29).
 */
export function parseLocalDate(str) {
    if (typeof str !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const check = new Date(Date.UTC(y, m - 1, d));
    if (
        check.getUTCFullYear() !== y ||
        check.getUTCMonth() + 1 !== m ||
        check.getUTCDate() !== d
    ) {
        return null;
    }
    return { y, m, d };
}

function toDayNumber(dateObj) {
    return Math.floor(Date.UTC(dateObj.y, dateObj.m - 1, dateObj.d) / MS_PER_DAY);
}

function fromDayNumber(dayNum) {
    const dt = new Date(dayNum * MS_PER_DAY);
    return {
        y: dt.getUTCFullYear(),
        m: dt.getUTCMonth() + 1,
        d: dt.getUTCDate(),
    };
}

export function formatLocalDate(dateObj) {
    if (!dateObj) return null;
    const y = String(dateObj.y).padStart(4, '0');
    const m = String(dateObj.m).padStart(2, '0');
    const d = String(dateObj.d).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function addLocalDays(dateStr, days) {
    const parsed = typeof dateStr === 'string' ? parseLocalDate(dateStr) : dateStr;
    if (!parsed || !Number.isFinite(days)) return null;
    return formatLocalDate(fromDayNumber(toDayNumber(parsed) + Math.trunc(days)));
}

export function diffLocalDays(startStr, endStr) {
    const a = typeof startStr === 'string' ? parseLocalDate(startStr) : startStr;
    const b = typeof endStr === 'string' ? parseLocalDate(endStr) : endStr;
    if (!a || !b) return null;
    return toDayNumber(b) - toDayNumber(a);
}

function formatRelativeLabel(dayOffset) {
    const week = Math.max(1, Math.floor(dayOffset / 7) + 1);
    return `Week ${week} (Day ${dayOffset >= 0 ? `+${dayOffset}` : dayOffset})`;
}

// ─── Integer Distribution & Bounded Weight Allocation ────────────────────────

/**
 * Distribute a nonnegative integer total across `weights` using the
 * Largest Remainder Method so the returned integer array sums EXACTLY to total.
 */
export function distributeIntegerByWeights(totalInt, weights) {
    const n = weights.length;
    if (n === 0) return [];
    const safeTotal = Math.max(0, Math.round(totalInt));
    if (safeTotal === 0) return new Array(n).fill(0);

    const wSum = weights.reduce((acc, w) => acc + Math.max(0, Number(w) || 0), 0);
    if (wSum <= 0) {
        // Equal fallback
        const base = Math.floor(safeTotal / n);
        const rem = safeTotal - base * n;
        return weights.map((_, i) => base + (i < rem ? 1 : 0));
    }

    const quotas = weights.map((w, i) => {
        const exact = (safeTotal * Math.max(0, Number(w) || 0)) / wSum;
        const floor = Math.floor(exact);
        return { i, floor, frac: exact - floor };
    });

    let remainder = safeTotal - quotas.reduce((s, q) => s + q.floor, 0);
    const byFrac = [...quotas].sort((a, b) => (b.frac - a.frac) || (a.i - b.i));
    for (let k = 0; k < remainder; k++) {
        byFrac[k % n].floor += 1;
    }

    const result = new Array(n);
    for (const q of quotas) result[q.i] = q.floor;
    return result;
}

/**
 * Split integer plant count evenly across `count` waves, summing EXACTLY to total.
 */
function splitPlantsAcrossWaves(totalPlants, waveCount) {
    if (waveCount <= 0) return [];
    const base = Math.floor(totalPlants / waveCount);
    const rem = totalPlants - base * waveCount;
    const out = [];
    for (let i = 0; i < waveCount; i++) {
        out.push(base + (i < rem ? 1 : 0));
    }
    return out;
}

/**
 * Compute feasible per-crop [minW, maxW] bounds satisfying sum(minW) <= 1 <= sum(maxW).
 */
function computeStrategyBounds(count, strategy) {
    if (count <= 0) return { minW: 0, maxW: 0 };
    if (count === 1) return { minW: 1, maxW: 1 };
    const minW = Math.min(0.05, 0.5 / count);
    const maxW = strategy === 'space_efficient'
        ? Math.max(0.50, Math.min(1.0, 2.0 / count))
        : Math.max(0.40, Math.min(1.0, 1.5 / count));
    return { minW, maxW };
}

/**
 * Bounded iterative redistribution (water-filling) respecting locked weights
 * and per-crop [minW, maxW] bounds. Guarantees sum(weights) === 1 (within 1e-12).
 */
function allocateBoundedWeights({ ids, rawScores, lockedWeights = {}, strategy, warnings }) {
    const n = ids.length;
    if (n === 0) return {};

    const { minW, maxW } = computeStrategyBounds(n, strategy);
    const boundsById = {};
    const finalWeights = {};
    const isLockedById = {};

    const lockedIds = [];
    const unlockedIds = [];

    for (const id of ids) {
        const hasLock = Object.prototype.hasOwnProperty.call(lockedWeights, id) &&
            lockedWeights[id] !== null &&
            lockedWeights[id] !== undefined &&
            Number.isFinite(Number(lockedWeights[id]));
        if (hasLock) {
            isLockedById[id] = true;
            lockedIds.push(id);
            finalWeights[id] = Math.max(0, Math.min(1, Number(lockedWeights[id])));
        } else {
            isLockedById[id] = false;
            unlockedIds.push(id);
            boundsById[id] = { min: minW, max: maxW };
        }
    }

    // Handle all crops locked
    if (unlockedIds.length === 0) {
        const sumLocked = lockedIds.reduce((s, id) => s + finalWeights[id], 0);
        if (sumLocked <= 0) {
            warnings.push('All crops were locked at 0% allocation; reset to equal weights so target revenue can be allocated.');
            for (const id of ids) finalWeights[id] = 1 / n;
        } else if (Math.abs(sumLocked - 1) > 1e-6) {
            warnings.push(`All crops are locked totaling ${(sumLocked * 100).toFixed(1)}%; normalized proportionally to 100%.`);
            for (const id of ids) finalWeights[id] = finalWeights[id] / sumLocked;
        }
        return finalWeights;
    }

    let lockedSum = lockedIds.reduce((s, id) => s + finalWeights[id], 0);
    if (lockedSum > 1) {
        warnings.push(`Locked allocations exceeded 100% (${(lockedSum * 100).toFixed(1)}%); scaled locked weights down to fit 100%.`);
        for (const id of lockedIds) finalWeights[id] = finalWeights[id] / lockedSum;
        lockedSum = 1;
    }

    const remaining = Math.max(0, 1 - lockedSum);

    // If unlocked bounds cannot hold `remaining`, relax unlocked bounds cleanly
    const sumUnlockedMin = unlockedIds.reduce((s, id) => s + boundsById[id].min, 0);
    const sumUnlockedMax = unlockedIds.reduce((s, id) => s + boundsById[id].max, 0);
    if (remaining < sumUnlockedMin - 1e-9 || remaining > sumUnlockedMax + 1e-9) {
        for (const id of unlockedIds) {
            boundsById[id] = { min: 0, max: 1 };
        }
        if (lockedIds.length > 0 && remaining > 0) {
            warnings.push('Strategy min/max caps were relaxed for unlocked crops to accommodate your locked allocations.');
        }
    }

    if (remaining === 0) {
        for (const id of unlockedIds) finalWeights[id] = 0;
        return finalWeights;
    }

    // Handle single unlocked crop directly
    if (unlockedIds.length === 1) {
        finalWeights[unlockedIds[0]] = remaining;
        return finalWeights;
    }

    // Iterative bounded redistribution (water-filling)
    const active = new Set(unlockedIds);
    let budget = remaining;

    for (let iter = 0; iter <= n + 4 && active.size > 0; iter++) {
        let scoreSum = 0;
        for (const id of active) scoreSum += Math.max(0, rawScores[id] || 0);

        const tentative = {};
        for (const id of active) {
            tentative[id] = scoreSum > 0
                ? (budget * Math.max(0, rawScores[id] || 0)) / scoreSum
                : budget / active.size;
        }

        let clampedAny = false;
        for (const id of [...active]) {
            const { min, max } = boundsById[id];
            if (tentative[id] < min - 1e-12) {
                finalWeights[id] = min;
                budget -= min;
                active.delete(id);
                clampedAny = true;
            } else if (tentative[id] > max + 1e-12) {
                finalWeights[id] = max;
                budget -= max;
                active.delete(id);
                clampedAny = true;
            }
        }

        if (!clampedAny) {
            for (const id of active) finalWeights[id] = tentative[id];
            active.clear();
            break;
        }
    }

    // Final normalization safeguard for floating-point precision
    const total = ids.reduce((s, id) => s + (finalWeights[id] || 0), 0);
    if (Math.abs(total - 1) > 1e-12 && total > 0) {
        const diff = 1 - total;
        const adjustTarget = unlockedIds.find(id => {
            const v = finalWeights[id] + diff;
            return v >= 0 && v <= 1;
        }) ?? ids[0];
        finalWeights[adjustTarget] += diff;
    }

    return finalWeights;
}

// ─── Growing Window & Explicit Planting Wave Generator ───────────────────────

function getColdOffsetDays(crop) {
    const rating = String(crop.hardiness_rating || crop.frost_tolerance || '').toLowerCase();
    if (rating.includes('very_hardy') || rating.includes('hardy')) return -28;
    if (rating.includes('semi') || rating.includes('half') || rating.includes('frost_tolerant') || crop.frost_tolerant === true) return -14;
    if (rating.includes('cool') || crop.category === 'Brassica' || crop.category === 'Root' || crop.category === 'Allium' || crop.category === 'Greens') {
        return -14;
    }
    if (crop.category === 'Nightshade' || crop.category === 'Cucurbit') return 14;
    return 0;
}

function getEffectiveRowSpacingIn(crop) {
    const direct = Number(crop.row_spacing_in);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const rowsPerBed = Number(crop.rows_per_30in_bed);
    if (Number.isFinite(rowsPerBed) && rowsPerBed > 0) {
        return Math.round((30 / rowsPerBed) * 10) / 10;
    }
    return DEFAULT_ROW_SPACING_IN;
}

function resolveSeasonWindow(climate = {}, warnings = []) {
    const state = climate.climateState || 'unknown';
    const hasCustom = Boolean(
        parseLocalDate(climate.customWindowStart) &&
        parseLocalDate(climate.customWindowEnd)
    );

    if (hasCustom) {
        const start = climate.customWindowStart.trim();
        const end = climate.customWindowEnd.trim();
        const days = diffLocalDays(start, end);
        if (days === null || days <= 0) {
            warnings.push('Custom growing window end date must be after start date; falling back to relative schedule.');
            return {
                climateState: state,
                isRelativeSchedule: true,
                windowStart: null,
                windowEnd: null,
                windowDays: Number(climate.planningDays) > 0 ? Math.trunc(Number(climate.planningDays)) : DEFAULT_RELATIVE_PLANNING_DAYS,
            };
        }
        return {
            climateState: state,
            isRelativeSchedule: false,
            windowStart: start,
            windowEnd: end,
            windowDays: days,
        };
    }

    if (state === 'frost_defined') {
        const spring = parseLocalDate(climate.lastSpringFrost);
        const fall = parseLocalDate(climate.firstFallFrost);
        if (!spring || !fall) {
            warnings.push('Incomplete frost dates provided; using relative planting schedule.');
            return {
                climateState: state,
                isRelativeSchedule: true,
                windowStart: null,
                windowEnd: null,
                windowDays: Number(climate.planningDays) > 0 ? Math.trunc(Number(climate.planningDays)) : DEFAULT_RELATIVE_PLANNING_DAYS,
            };
        }
        let fallStr = formatLocalDate(fall);
        let days = diffLocalDays(formatLocalDate(spring), fallStr);
        // Southern Hemisphere support: if fall frost date is earlier in the year,
        // assume the frost-free season crosses Dec 31 into the following year.
        if (days <= 0) {
            fallStr = formatLocalDate({ y: fall.y + 1, m: fall.m, d: fall.d });
            days = diffLocalDays(formatLocalDate(spring), fallStr);
        }
        return {
            climateState: 'frost_defined',
            isRelativeSchedule: false,
            windowStart: formatLocalDate(spring),
            windowEnd: fallStr,
            windowDays: days,
            lastSpringFrost: formatLocalDate(spring),
            firstFallFrost: fallStr,
        };
    }

    if (state === 'frost_free') {
        warnings.push('Frost-free climate selected without custom window dates. Provide explicit start/end dates (accounting for summer heat) for absolute calendar dates; showing relative schedule.');
    } else {
        warnings.push('No frost dates provided; showing relative planting weeks. Add your location or custom growing window for calendar dates.');
    }

    return {
        climateState: state,
        isRelativeSchedule: true,
        windowStart: null,
        windowEnd: null,
        windowDays: Number(climate.planningDays) > 0 ? Math.trunc(Number(climate.planningDays)) : DEFAULT_RELATIVE_PLANNING_DAYS,
    };
}

function resolveStartMethod(crop, override) {
    if (override === 'seed' || override === 'purchased_starts' || override === 'vegetative') {
        return override;
    }
    if (crop.production_type === 'vegetative') return 'vegetative';
    const pm = String(crop.planting_method || '').toLowerCase();
    if (pm === 'crown' || pm === 'slip' || pm === 'clove' || pm === 'tuber' || pm === 'bulb') {
        return 'vegetative';
    }
    return 'seed';
}

function generateFeasibleWaves(crop, windowInfo, startMethod) {
    const dtm = Number(crop.dtm);
    if (!Number.isFinite(dtm) || dtm <= 0) {
        return { waves: [], infeasibleReason: 'Missing or invalid days to maturity (dtm).' };
    }

    const harvestWindowDays = Math.max(0, Number(crop.harvest_window_days) || 14);
    const isTransplant = crop.planting_method === 'transplant' || startMethod === 'purchased_starts' ||
        Number(crop.indoor_start_weeks) > 0;
    const indoorWeeks = isTransplant && startMethod !== 'purchased_starts'
        ? Math.max(0, Number(crop.indoor_start_weeks) || 0)
        : 0;
    const indoorLeadDays = Math.round(indoorWeeks * 7);

    // For frost-defined windows, cool-season crops can plant before last spring frost.
    const coldOffset = windowInfo.climateState === 'frost_defined' && !windowInfo.isRelativeSchedule
        ? getColdOffsetDays(crop)
        : 0;

    // Effective crop window length
    const effectiveWindowDays = windowInfo.climateState === 'frost_defined' && coldOffset < 0
        ? windowInfo.windowDays + Math.abs(coldOffset)
        : windowInfo.climateState === 'frost_defined' && coldOffset > 0
            ? Math.max(0, windowInfo.windowDays - coldOffset)
            : windowInfo.windowDays;

    // ZERO-CYCLE RULE: never manufacture a growing cycle that cannot mature in the window.
    if (dtm > effectiveWindowDays) {
        return {
            waves: [],
            infeasibleReason: `Requires ${dtm} days to mature, exceeding the ${effectiveWindowDays}-day available growing window.`,
        };
    }

    const supportsSuccession = Boolean(crop.supports_succession) &&
        Number(crop.succession_interval_days) > 0 &&
        crop.production_type !== 'tree' &&
        crop.production_type !== 'perennial';
    const intervalDays = supportsSuccession ? Math.trunc(Number(crop.succession_interval_days)) : 0;

    const waves = [];
    // First wave planting offset relative to windowStart
    const firstPlantOffset = windowInfo.climateState === 'frost_defined' ? coldOffset : 0;
    const latestHarvestStartOffset = windowInfo.windowDays; // must begin harvesting by windowEnd

    const pushWave = (waveNumber, plantOffset) => {
        const harvestStartOffset = plantOffset + dtm;
        const harvestEndOffset = harvestStartOffset + harvestWindowDays;
        const indoorOffset = indoorLeadDays > 0 ? plantOffset - indoorLeadDays : null;

        if (windowInfo.isRelativeSchedule) {
            waves.push({
                waveNumber,
                startMethod,
                indoorStartOffsetDays: indoorOffset,
                plantOffsetDays: plantOffset,
                harvestStartOffsetDays: harvestStartOffset,
                harvestEndOffsetDays: harvestEndOffset,
                indoorStartDate: null,
                plantDate: null,
                harvestStartDate: null,
                harvestEndDate: null,
                label: formatRelativeLabel(plantOffset),
            });
        } else {
            const plantDate = addLocalDays(windowInfo.windowStart, plantOffset);
            const indoorStartDate = indoorOffset !== null ? addLocalDays(windowInfo.windowStart, indoorOffset) : null;
            const harvestStartDate = addLocalDays(windowInfo.windowStart, harvestStartOffset);
            const harvestEndDate = addLocalDays(windowInfo.windowStart, harvestEndOffset);
            waves.push({
                waveNumber,
                startMethod,
                indoorStartOffsetDays: indoorOffset,
                plantOffsetDays: plantOffset,
                harvestStartOffsetDays: harvestStartOffset,
                harvestEndOffsetDays: harvestEndOffset,
                indoorStartDate,
                plantDate,
                harvestStartDate,
                harvestEndDate,
                label: plantDate,
            });
        }
    };

    if (!supportsSuccession) {
        pushWave(1, firstPlantOffset);
    } else {
        // Generate every staggered wave that reaches harvestStart before the window ends.
        // Safety bound against pathological intervalDays === 1 on huge windows.
        const MAX_SAFE_WAVES = 52;
        let k = 0;
        while (k < MAX_SAFE_WAVES) {
            const plantOffset = firstPlantOffset + k * intervalDays;
            if (plantOffset + dtm > latestHarvestStartOffset) break;
            pushWave(k + 1, plantOffset);
            k += 1;
        }
        if (waves.length === 0) {
            return {
                waves: [],
                infeasibleReason: `Requires ${dtm} days to mature, exceeding the ${effectiveWindowDays}-day available growing window.`,
            };
        }
    }

    return { waves, infeasibleReason: null };
}

/**
 * Exact sweep-line peak concurrent plant occupancy across overlapping wave intervals
 * [plantOffsetDays, harvestEndOffsetDays].
 */
function computePeakConcurrentPlants(waves) {
    if (!waves || waves.length === 0) return 0;
    const events = [];
    for (const w of waves) {
        const count = Number(w.plantsInWave) || 0;
        if (count <= 0) continue;
        events.push({ day: w.plantOffsetDays, delta: count });
        // End event after harvest completes (add 1 so same-day overlap counts conservatively)
        events.push({ day: w.harvestEndOffsetDays + 1, delta: -count });
    }
    // Process drops before starts only if strictly separate; here +1 already separates touching intervals.
    events.sort((a, b) => (a.day - b.day) || (a.delta - b.delta));

    let running = 0;
    let peak = 0;
    for (const ev of events) {
        running += ev.delta;
        if (running > peak) peak = running;
    }
    return peak;
}

// ─── Main Public API ─────────────────────────────────────────────────────────

/**
 * Compute a reverse-engineered planting plan for a target gross seasonal revenue.
 */
export function computeReverseRevenuePlan(params = {}) {
    const {
        targetRevenueDollars,
        selectedCropIds = [],
        crops = [],
        strategy = 'balanced',
        channel = 'farmers_market',
        isOrganic = false,
        zipCode = null,
        priceOverrides = {},
        lockedWeights = {},
        conservativeMode = false,
        sellThroughRate = DEFAULT_SELL_THROUGH_RATE,
        establishmentSurvivalRate = DEFAULT_ESTABLISHMENT_SURVIVAL_RATE,
        startMethodOverrides = {},
        climate = {},
    } = params;

    if (!SUPPORTED_STRATEGIES.includes(strategy)) {
        throw new Error(`Unsupported strategy "${strategy}". Supported strategies: ${SUPPORTED_STRATEGIES.join(', ')}.`);
    }
    if (channel === 'csa') {
        throw new Error('CSA channel is disabled until share-value modeling is validated.');
    }
    if (!SUPPORTED_CHANNELS.includes(channel)) {
        throw new Error(`Unsupported channel "${channel}". Supported channels: ${SUPPORTED_CHANNELS.join(', ')}.`);
    }

    const numericTarget = Number(targetRevenueDollars);
    if (!Number.isFinite(numericTarget) || numericTarget <= 0) {
        throw new Error('targetRevenueDollars must be a finite number greater than 0.');
    }
    const targetRevenueCents = Math.round(numericTarget * 100);

    const safeSellThrough = Math.min(1, Math.max(0.01, Number(sellThroughRate) || DEFAULT_SELL_THROUGH_RATE));
    const safeSurvival = Math.min(1, Math.max(0.01, Number(establishmentSurvivalRate) || DEFAULT_ESTABLISHMENT_SURVIVAL_RATE));
    const yieldSensitivityFactor = conservativeMode ? CONSERVATIVE_YIELD_FACTOR : 1.0;

    // Build normalized lookup map indexed by canonical ID
    const catalogById = new Map();
    for (const raw of crops) {
        const rec = raw && raw.yield_basis ? raw : normalizeCropRecord(raw);
        if (rec && rec.id) catalogById.set(rec.id, rec);
    }

    // Deduplicate selected crop IDs via canonical alias resolution
    const uniqueIds = [];
    const seen = new Set();
    for (const rawId of selectedCropIds) {
        const id = resolveCropId(rawId);
        if (id && !seen.has(id)) {
            seen.add(id);
            uniqueIds.push(id);
        }
    }

    const warnings = [];
    const windowInfo = resolveSeasonWindow(climate, warnings);

    const eligible = [];
    const excludedCrops = [];
    const detailsByCrop = {};

    for (const cropId of uniqueIds) {
        const crop = catalogById.get(cropId);
        if (!crop) {
            excludedCrops.push({ cropId, status: 'ineligible', reason: 'Crop not found in catalog.' });
            continue;
        }
        if (crop.production_type === 'cover_crop') {
            excludedCrops.push({ cropId, cropName: crop.name, status: 'ineligible', reason: 'Cover crops do not generate direct crop sales.' });
            continue;
        }

        const yieldInfo = getMarketableYieldPerPlant(crop);
        if (!yieldInfo || !(yieldInfo.amount > 0)) {
            excludedCrops.push({ cropId, cropName: crop.name, status: 'ineligible', reason: 'Verified marketable yield per plant is unavailable.' });
            continue;
        }

        const override = priceOverrides[cropId] ?? priceOverrides[crop.id] ?? null;
        const pricing = resolveCropPricing(crop, {
            channel,
            zipCode,
            isOrganic,
            overridePrice: override,
        });
        if (pricing.price === null || !(pricing.price > 0) || !Number.isFinite(pricing.price)) {
            excludedCrops.push({ cropId, cropName: crop.name, status: 'ineligible', reason: 'Valid selling price is unavailable.' });
            continue;
        }

        const startMethod = resolveStartMethod(crop, startMethodOverrides[cropId]);
        const { waves, infeasibleReason } = generateFeasibleWaves(crop, windowInfo, startMethod);
        if (waves.length === 0) {
            excludedCrops.push({
                cropId,
                cropName: crop.name,
                variety: crop.variety || '',
                status: 'infeasible',
                reason: infeasibleReason,
            });
            detailsByCrop[cropId] = {
                status: 'infeasible',
                infeasibleReason,
                weight: 0,
                isLocked: false,
                allocatedRevenueCents: 0,
                projectedRevenueCents: 0,
                expectedRevenuePerPlantCents: 0,
                effectivePrice: pricing.price,
                priceUnit: pricing.unit,
                priceSource: pricing.source,
                yieldPerPlant: yieldInfo.amount * yieldSensitivityFactor,
                yieldUnit: yieldInfo.unit,
                yieldBasis: yieldInfo.basis,
                yieldConfidence: yieldInfo.confidence,
                seedsToSow: null,
                startsOrPropagulesNeeded: 0,
                peakConcurrentPlants: 0,
                peakConcurrentRowFt: 0,
                peakConcurrentSqFt: 0,
                waves: [],
            };
            continue;
        }

        // Single-stage loss pipeline (each loss applied exactly once)
        const yieldPerProductivePlant = yieldInfo.amount * yieldSensitivityFactor;
        const expectedRevenuePerPlantCents = Math.round(
            yieldPerProductivePlant * pricing.price * safeSellThrough * 100
        );
        if (!Number.isFinite(expectedRevenuePerPlantCents) || expectedRevenuePerPlantCents <= 0) {
            excludedCrops.push({
                cropId,
                cropName: crop.name,
                status: 'ineligible',
                reason: 'Computed revenue per plant is below $0.01.',
            });
            continue;
        }

        const inRowSpacingIn = Number(crop.in_row_spacing_in) > 0 ? Number(crop.in_row_spacing_in) : 12;
        const rowSpacingIn = getEffectiveRowSpacingIn(crop);
        const footprintSqFtPerPlant = (inRowSpacingIn * rowSpacingIn) / 144;

        eligible.push({
            crop,
            cropId,
            yieldInfo,
            yieldPerProductivePlant,
            pricing,
            startMethod,
            waves,
            expectedRevenuePerPlantCents,
            inRowSpacingIn,
            rowSpacingIn,
            footprintSqFtPerPlant,
        });
    }

    if (eligible.length === 0) {
        return {
            status: 'no_feasible_crops',
            targetRevenueCents,
            allocatedRevenueCents: 0,
            projectedRevenueCents: 0,
            isEstimateOnly: true,
            disclaimer: 'Projected revenue is a gross sales estimate based on assumed yield, pricing, and sell-through — not a guarantee of actual farm sales.',
            strategy,
            channel,
            climateState: windowInfo.climateState,
            isRelativeSchedule: windowInfo.isRelativeSchedule,
            conservativeMode: Boolean(conservativeMode),
            warnings: [...warnings, 'No selected crops are both eligible and feasible within the specified growing window.'],
            primaryPlan: [],
            detailsByCrop,
            excludedCrops,
        };
    }

    // Strategy scoring
    const eligibleIds = eligible.map(e => e.cropId);
    const rawScores = {};
    for (const item of eligible) {
        if (strategy === 'space_efficient') {
            rawScores[item.cropId] = item.expectedRevenuePerPlantCents / Math.max(0.01, item.footprintSqFtPerPlant);
        } else {
            rawScores[item.cropId] = 1;
        }
    }

    // Filter lockedWeights to eligible IDs only
    const activeLocks = {};
    for (const id of eligibleIds) {
        if (Object.prototype.hasOwnProperty.call(lockedWeights, id)) {
            activeLocks[id] = lockedWeights[id];
        }
    }

    const weightById = allocateBoundedWeights({
        ids: eligibleIds,
        rawScores,
        lockedWeights: activeLocks,
        strategy,
        warnings,
    });

    const orderedWeights = eligibleIds.map(id => weightById[id] || 0);
    const allocatedCentsList = distributeIntegerByWeights(targetRevenueCents, orderedWeights);

    const primaryPlan = [];
    let totalAllocatedCents = 0;
    let totalProjectedCents = 0;

    eligible.forEach((item, idx) => {
        const allocatedRevenueCents = allocatedCentsList[idx];
        const productivePlants = allocatedRevenueCents > 0
            ? Math.ceil(allocatedRevenueCents / item.expectedRevenuePerPlantCents)
            : 0;
        const projectedRevenueCents = productivePlants * item.expectedRevenuePerPlantCents;

        totalAllocatedCents += allocatedRevenueCents;
        totalProjectedCents += projectedRevenueCents;

        const wavePlantCounts = splitPlantsAcrossWaves(productivePlants, item.waves.length);
        const wavesWithCounts = item.waves.map((w, wi) => ({
            ...w,
            plantsInWave: wavePlantCounts[wi],
        }));

        // Optional sowing / starts calculation (bypass seed germination for vegetative or purchased starts)
        const plantsToEstablish = productivePlants > 0 ? Math.ceil(productivePlants / safeSurvival) : 0;
        const bypassGermination = item.startMethod === 'vegetative' || item.startMethod === 'purchased_starts';
        const seedsToSow = bypassGermination || plantsToEstablish === 0
            ? null
            : Math.ceil(plantsToEstablish / Math.max(0.05, Math.min(1, item.crop.germination_rate_pct || 0.8)));
        const startsOrPropagulesNeeded = bypassGermination ? plantsToEstablish : null;

        // Exact peak concurrent land occupancy across overlapping waves
        const peakConcurrentPlants = computePeakConcurrentPlants(wavesWithCounts);
        const peakConcurrentRowFt = Math.ceil((peakConcurrentPlants * item.inRowSpacingIn) / 12);
        const peakConcurrentSqFt = Math.ceil(peakConcurrentPlants * item.footprintSqFtPerPlant);

        // PRIMARY OUTPUT — STRICTLY creator guardrail fields only:
        // plant numbers, plant/row spacing, and planting times.
        primaryPlan.push({
            cropId: item.cropId,
            cropName: item.crop.name,
            variety: item.crop.variety || '',
            category: item.crop.category || '',
            totalPlants: productivePlants,
            inRowSpacingIn: item.inRowSpacingIn,
            rowSpacingIn: item.rowSpacingIn,
            plantingDates: wavesWithCounts.map(w => ({
                waveNumber: w.waveNumber,
                label: w.label,
                startMethod: w.startMethod,
                indoorStartDate: w.indoorStartDate,
                plantDate: w.plantDate,
                plantsInWave: w.plantsInWave,
            })),
        });

        detailsByCrop[item.cropId] = {
            status: 'ok',
            infeasibleReason: null,
            weight: weightById[item.cropId] || 0,
            isLocked: Object.prototype.hasOwnProperty.call(activeLocks, item.cropId),
            allocatedRevenueCents,
            projectedRevenueCents,
            expectedRevenuePerPlantCents: item.expectedRevenuePerPlantCents,
            effectivePrice: item.pricing.price,
            priceUnit: item.pricing.unit,
            priceSource: item.pricing.source,
            yieldPerPlant: item.yieldPerProductivePlant,
            yieldUnit: item.yieldInfo.unit,
            yieldBasis: item.yieldInfo.basis,
            yieldConfidence: item.yieldInfo.confidence,
            seedsToSow,
            startsOrPropagulesNeeded,
            peakConcurrentPlants,
            peakConcurrentRowFt,
            peakConcurrentSqFt,
            waves: wavesWithCounts,
        };
    });

    if (excludedCrops.length > 0) {
        warnings.push(`${excludedCrops.length} selected crop(s) were excluded or infeasible and received $0 allocation.`);
    }

    return {
        status: 'ok',
        targetRevenueCents,
        allocatedRevenueCents: totalAllocatedCents,
        projectedRevenueCents: totalProjectedCents,
        isEstimateOnly: true,
        disclaimer: 'Projected revenue is a gross sales estimate based on assumed yield, pricing, and sell-through — not a guarantee of actual farm sales.',
        strategy,
        channel,
        climateState: windowInfo.climateState,
        isRelativeSchedule: windowInfo.isRelativeSchedule,
        conservativeMode: Boolean(conservativeMode),
        warnings,
        primaryPlan,
        detailsByCrop,
        excludedCrops,
    };
}
