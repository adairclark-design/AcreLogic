/**
 * homeGardenCalculator.js
 * ════════════════════════
 * Core math engine for the Home Garden (free tier) flows.
 *
 * Three primary calculators:
 *   1. calculatePlantsNeeded  — how much to plant to feed a family
 *   2. calculateSoilVolume    — cubic yards of soil for raised beds
 *   3. calculateBedsInSpace   — how many beds fit in a given area
 *
 * All functions are pure (no side effects) and work in both React Native
 * and Node.js (for testing) because they import only from data files.
 */

import HOME_CONSUMPTION from '../data/homeConsumption';
import {
    getSeedStartDate,
    addDays,
    formatDateDisplay,
    getIdealOffsetDays,
} from './climateService';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Standard bed dimensions used when not explicitly provided */
const DEFAULTS = {
    BED_WIDTH_FT: 4,
    BED_LENGTH_FT: 8,
    PATHWAY_WIDTH_FT: 2,
    WHEELBARROW_PATH_FT: 4,
    LOSS_BUFFER: 0.80,  // legacy fallback, see GERMINATION_RATES below
};

/**
 * Category-level germination rates (as fractional success rates, 0–1).
 * Sourced from:
 *   - USDA Agricultural Marketing Service seed germination standards
 *   - Cornell Cooperative Extension home vegetable garden guides
 *   - Johnny’s Seeds germination data sheets (public)
 *
 * seedsToStart = Math.ceil(plantsNeeded / rate)
 *
 * Examples (for 10 plants needed):
 *   Carrot (0.65)  → ceil(10/0.65) = 16 seeds  (35% extra)
 *   Pepper (0.70)  → ceil(10/0.70) = 15 seeds  (30% extra)
 *   Beans  (0.88)  → ceil(10/0.88) = 12 seeds  (12% extra)
 *   Squash (0.90)  → ceil(10/0.90) = 12 seeds  (10% extra)
 */
const GERMINATION_RATES = {
    //  Category          Rate   Notes (USDA/Cornell sources)
    'Greens':            0.80,  // lettuce/spinach/arugula: 75–85%
    'Brassica':          0.80,  // cabbage/broccoli/kale: 75–85%
    'Root':              0.68,  // carrot 55–75%, beet 75–80%, parsnip 60–70% → weighted avg
    'Tuber':             0.90,  // slips/sets, not true seed; loss is rare
    'Allium':            0.72,  // onion 65–80%, leek 65–80%
    'Legume':            0.88,  // beans/peas: 80–95% — very reliable germinators
    'Herb':              0.65,  // notoriously variable: basil 80%, thyme 55%, parsley 60%
    'Nightshade':        0.75,  // tomato 80–90%, pepper 60–80%, eggplant 65–75%
    'Cucurbit':          0.88,  // cucumber/squash/melon: 80–95%
    'Flower':            0.70,  // broad range across species
    'Specialty':         0.75,  // asparagus 65–80%, celery 55–70%, okra 75–85%
    'Grain':             0.82,  // wheat/oats/corn: 75–90%
    'Fruit':             0.85,  // berry/perennial starts; losses mostly planting shock
    'Cover Crop':        0.80,  // clover/rye/vetch: 75–85%
};

/**
 * Per-crop overrides for the most-notorious low-germination outliers.
 * These diverge enough from their category averages to warrant individual treatment.
 * Sources: Johnn’s Seeds varietal data sheets; Cornell Home Gardening Fact Sheets.
 */
const GERMINATION_RATE_OVERRIDES = {
    // Notoriously slow/unreliable germinators
    parsley_flat_leaf:       0.55,  // Cornell: parsley 50–60% even in ideal conditions
    parsley_root:            0.55,
    parsley_moss_curled:     0.55,
    celery_utah:             0.55,  // celery needs light + precise temp; 50–60%
    celery_par_cel:          0.55,
    leek_giant_musselburgh:  0.60,  // leeks slightly worse than onions: 55–65%
    carrot_nantes:           0.60,  // carrots dry out easily: 55–70%
    carrot_chantenay:        0.60,
    carrot_cosmic_purple:    0.60,
    carrot_white:            0.60,
    pepper_ghost:            0.55,  // superhot peppers: very slow, unreliable germ.
    pepper_aji_amarillo:     0.60,
    salsify_mammoth:         0.60,  // salsify: 55–65%
    scorzonera_standard:     0.60,
    // High-reliability germinators (override Herb category’s 0.65)
    basil_genovese:          0.82,
    basil_thai:              0.82,
    basil_purple:            0.80,
    basil_lemon:             0.80,
    cilantro_santo:          0.78,
    cilantro_slow_bolt:      0.78,
    dill_fernleaf:           0.80,
    // Reliable cucurbit
    cucumber_marketmore:     0.90,
    zucchini_black_beauty:   0.92,
    watermelon_sugar_baby:   0.85,
    // Reliable nightshade (tomato)
    tomato_heirloom_beefsteak: 0.85,
    tomato_roma:               0.85,
    tomato_celebrity:          0.88,
    cherry_tomato_sungold:     0.85,
    // Legumes: peas slightly lower than beans in cold soils
    peas_sugar_snap:           0.82,
    snap_peas_cascadia:        0.82,
};

/**
    // Offsets are now centralized in climateService.js

/** Return the germination rate for a given crop.
 *
 * Priority (most specific wins):
 *   1. crop.germination_rate_pct  — per-crop value stored in crops.json (single source of truth)
 *   2. GERMINATION_RATE_OVERRIDES — code-level fallback for any crop missing the data field
 *   3. GERMINATION_RATES          — category-level USDA/Cornell averages
 *   4. DEFAULTS.LOSS_BUFFER       — absolute legacy fallback
 */
function germinationRate(crop) {
    return crop.germination_rate_pct
        ?? GERMINATION_RATE_OVERRIDES[crop.id]
        ?? GERMINATION_RATES[crop.category]
        ?? DEFAULTS.LOSS_BUFFER;
}

/**
 * startMethod
 * ───────────
 * Three-tier seeding method classification:
 *
 *  'indoor_essential'    — Must start indoors. No realistic DS option.
 *                          All Nightshade crops (peppers, eggplant, tomatoes).
 *
 *  'indoor_recommended'  — CAN direct-seed, but strongly benefits from indoor
 *                          start due to long DTM or frost sensitivity.
 *                          Cucurbits, specific long-DTM herbs (parsley, celery),
 *                          and warm crops with min_frost_free_days ≥ 90.
 *
 *  'direct_sow'          — Best sown direct (short DTM, cold-tolerant, or
 *                          tap roots that hate transplanting).
 *
 * Sources: OSU Extension EC 871, Johnny's Seeds starting calendars.
 */
const INDOOR_RECOMMENDED_HERB_IDS = new Set([
    'parsley_curled', 'parsley_flat_leaf', 'parsley_italian',
    'celery_utah', 'celeriac_giant_prague',
    'lemon_verbena', 'stevia_standard', 'marjoram_standard', 'ashwagandha_standard',
]);

function startMethod(crop) {
    const cat    = crop.category ?? '';
    const dtm    = crop.dtm ?? 0;
    const minFFD = crop.min_frost_free_days ?? 0;

    if (cat === 'Nightshade') return 'indoor_essential';
    if (cat === 'Cucurbit')   return 'indoor_recommended';
    if (INDOOR_RECOMMENDED_HERB_IDS.has(crop.id)) return 'indoor_recommended';
    if (crop.season === 'warm' && (dtm >= 70 || minFFD >= 90)) return 'indoor_recommended';
    return 'direct_sow';
}

// ─── 1. PLANTS NEEDED CALCULATOR ─────────────────────────────────────────────

/**
 * calculatePlantsNeeded
 * ─────────────────────
 * Given a crop from crops.json and a family size, returns everything needed
 * to size the planting correctly:
 *
 *   - targetLbs        — seasonal lbs the family will actually eat
 *   - linearFeetNeeded — how many row-feet to plant
 *   - plantsNeeded     — individual transplants or seeds to start
 *   - seedsToStart     — adjusted upward for loss buffer
 *   - report           — human-readable summary string for the UI
 *
 * @param {object} crop         — A crop object from crops.json
 * @param {number} familySize   — Number of people (1–20)
 * @returns {object}
 */
export function calculatePlantsNeeded(crop, familySize, gardenProfile = null, overrideTargetLbs = null) {
    const consumption = HOME_CONSUMPTION[crop.id];

    // ── Flowers & cover crops use a different path ──
    if (!consumption || consumption.lbs_per_person_season === null) {
        // Flower: use stem-based calculation instead of weight
        if (consumption?.stems_per_week != null) {
            return calculateFlowerNeed(crop, familySize, consumption, gardenProfile);
        }
        // Cover crop or unknown: no recommendation
        return {
            cropId: crop.id,
            cropName: crop.name,
            isSupported: false,
            reason: 'No household consumption target for this crop type.',
        };
    }

    const targetLbs = overrideTargetLbs !== null 
        ? overrideTargetLbs 
        : consumption.lbs_per_person_season * familySize;

    // Yield from crops.json is per 100 linear feet — scale to what we need
    const yieldPer100ft = crop.yield_lbs_per_100ft ?? 0;
    if (yieldPer100ft === 0) {
        return {
            cropId: crop.id,
            cropName: crop.name,
            isSupported: false,
            reason: 'Yield data not available for this crop.',
        };
    }

    // How many linear feet of row do we need?
    const linearFeetNeeded = Math.ceil((targetLbs / yieldPer100ft) * 100);

    // How many individual plants or seeds?
    // Guard against zero/missing spacing (broadcast crops like shoots/annual ryegrass)
    // so calculators never divide by zero or return Infinity.
    const rawInRow = Number(crop.in_row_spacing_in);
    if (crop.id === 'shoots' || crop.id === 'annual_ryegrass' || (Number.isFinite(rawInRow) && rawInRow === 0)) {
        return {
            cropId: crop.id,
            cropName: crop.name,
            isSupported: false,
            reason: 'Broadcast or dense-seeded crop — plant-by-plant spacing does not apply.',
        };
    }
    const inRowSpacingIn = Number.isFinite(rawInRow) && rawInRow > 0 ? rawInRow : 6;
    const plantsPerFoot = 12 / inRowSpacingIn;
    const plantsNeeded = Math.ceil(linearFeetNeeded * plantsPerFoot);

    // Adjust upward for germination/pest losses.
    // Uses category-specific germination rate (USDA/Cornell extension sources);
    // falls back to DEFAULTS.LOSS_BUFFER if category is unknown.
    const germRate = germinationRate(crop);
    const seedsToStart = Math.ceil(plantsNeeded / germRate);

    // How many standard 4×8 raised beds does this work out to?
    // Using the rows_per_30in_bed or assuming a 4ft wide bed with row spacing
    const rowsPerBed = crop.rows_per_30in_bed
        ? Math.round(crop.rows_per_30in_bed * (DEFAULTS.BED_WIDTH_FT / 2.5))
        : Math.floor((DEFAULTS.BED_WIDTH_FT * 12) / (crop.row_spacing_in ?? 12));
    const bedFeetPerRow = DEFAULTS.BED_LENGTH_FT;
    const totalBedRowFt = rowsPerBed * bedFeetPerRow;
    const bedsNeeded = totalBedRowFt > 0
        ? Math.ceil(linearFeetNeeded / totalBedRowFt)
        : Math.ceil(linearFeetNeeded / DEFAULTS.BED_LENGTH_FT);

    // Generate a human-readable range for expected yield
    const yieldLow  = Math.round(targetLbs * 0.8);
    const yieldHigh = Math.round(targetLbs * 1.2);

    // ── Harvest style: precise language for each harvest pattern ──
    const CUT_AND_COME_AGAIN_CATEGORIES = new Set(['Greens', 'Herb']);

    // Head weight map: avg lbs per marketable head, used to compute head counts in the UI
    const HEAD_WEIGHTS = {
        // Brassicas
        'broccoli_belstar':         2.5,
        'cauliflower_snowball':      2.0,
        'cabbage_storage':          3.5,
        'napa_cabbage':             3.0,
        'romanesco':                2.5,
        'brussels_sprouts':         0.05,  // per sprout (~50 sprouts per lb)
        'kohlrabi_kolibri':         0.5,
        'cabbage_red':              3.0,
        'cabbage_savoy':            3.0,
        'cabbage_early_jersey':     2.5,
        // Others
        'fennel_bronze':            0.5,
        'celery_utah':              1.5,
        'celeriac_monarch':         1.0,
        'endive_escarole':          0.75,
        'radicchio':                0.5,
        'artichoke_primary':        0.5,   // per globe
        'globe_artichoke_imperial': 0.5,
        'globe_artichoke_violetto': 0.4,
    };

    // Heading crops (broccoli, cabbage, cauliflower etc.) — derived from HEAD_WEIGHTS
    const HEADING_CROPS = new Set(Object.keys(HEAD_WEIGHTS));

    // Head count: for heading crops, compute how many heads that yield represents
    const headWeightLb  = HEAD_WEIGHTS[crop.id] ?? null;
    const headCountLow  = headWeightLb != null ? Math.round(yieldLow  / headWeightLb) : null;
    const headCountHigh = headWeightLb != null ? Math.round(yieldHigh / headWeightLb) : null;

    // Indeterminate fruiting crops — pick repeatedly all season
    const INDETERMINATE_CROPS = new Set(['tomato_heirloom_beefsteak','cherry_tomato_sungold',
        'pepper_sweet','pepper_jalapeño','hot_pepper_habanero','eggplant_ichiban',
        'cucumber_marketmore','zucchini_black_beauty','summer_squash_pattypan',
        'tomatillo_grande','ground_cherry_cossack','beans_green_bush','runner_beans',
        'peas_sugar_snap','snap_peas_cascadia','okra_clemson']);
    let harvestStyle;
    if (CUT_AND_COME_AGAIN_CATEGORIES.has(crop.category)) {
        harvestStyle = 'Cut-and-come-again — harvest outer leaves weekly, plant keeps producing';
    } else if (HEADING_CROPS.has(crop.id)) {
        harvestStyle = 'Harvest main head when ready, then pick side shoots over several weeks';
    } else if (INDETERMINATE_CROPS.has(crop.id)) {
        harvestStyle = 'Pick fruit repeatedly as it ripens — plant produces all season';
    } else if (crop.harvest_count && crop.harvest_count <= 1) {
        harvestStyle = 'Harvest once when ready, then pull plant';
    } else {
        harvestStyle = crop.harvest_frequency ?? null;
    }

    // ── In-ground days: total bed commitment (DTM + harvest window) ──
    const inGroundDays = (crop.dtm ?? 0) + (crop.harvest_window_days ?? 0);

    // ── Succession flag: quick-finish crops that need replanting for continuous supply ──
    // True when harvest window < 35 days (plant finishes fast — need multiple sowings)
    const needsSuccession = (crop.harvest_window_days ?? 60) < 35
        && CUT_AND_COME_AGAIN_CATEGORIES.has(crop.category);
    const successionNote = needsSuccession
        ? `Sow every 2–3 weeks for a continuous supply — each sowing lasts ~${crop.harvest_window_days ?? 21} days before bolting`
        : null;

    // ── Calendar dates (only when gardenProfile is available) ──
    let indoorSeedDate      = null;
    let directSowDate       = null;
    let transplantDate      = null;
    let todayIndoorDate     = null;   // "if you started today" indoor seed date
    let todayTransplantDate = null;   // "if you started today" transplant date
    let todayDirectSowDate  = null;   // "if direct-sow, start date is today"
    let isLateStart         = false;  // true when today-scenario is later than ideal
    let lateStartCaveat     = null;   // short advisory message
    // Raw ISO date strings for ActionCalendar sorting (null if no gardenProfile)
    let indoorSeedDateRaw   = null;
    let directSowDateRaw    = null;
    let transplantDateRaw   = null;
    let harvestStartDateRaw = null;   // sowDate/transplantDate + DTM days
    let harvestEndDateRaw   = null;   // harvestStart + harvestWindowDays
    let harvestWindowDisplay = null;
    let todayHarvestWindowDisplay = null;
    const lastFrost    = gardenProfile?.last_frost_date ?? null;
    const frostFreeDays = gardenProfile?.frost_free_days ?? null;
    const todayStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

    if (lastFrost) {
        if (crop.seed_type === 'TP') {
            // Transplant crop: start seeds indoors X weeks before last frost
            const tpOffset = getIdealOffsetDays(crop);
            const weeksBeforeTP = crop.seed_start_weeks_before_transplant;
            let recommendBuyStarts = false;

            if (weeksBeforeTP) {
                const rawIndoor = getSeedStartDate(lastFrost, weeksBeforeTP);
                indoorSeedDate    = formatDateDisplay(rawIndoor);
                indoorSeedDateRaw = typeof rawIndoor === 'string' ? rawIndoor : rawIndoor.toISOString().split('T')[0];
                // "Today" scenario: if starting seeds today, transplant = today + (weeksBeforeTP × 7 days)
                todayIndoorDate = formatDateDisplay(addDays(todayStr, 0));
                const todayTPDate = addDays(todayStr, weeksBeforeTP * 7);
                todayTransplantDate = formatDateDisplay(todayTPDate);
                // Is today's scenario later than ideal transplant date?
                const idealTPDate = addDays(lastFrost, tpOffset);
                isLateStart = new Date(todayTPDate) > new Date(idealTPDate);

                // Threshold: if today is within 21 days (3 weeks) of the ideal transplant date (or past it), warn to buy starts
                const daysUntilIdealTP = Math.round((new Date(idealTPDate) - new Date(todayStr)) / (1000 * 60 * 60 * 24));
                if (daysUntilIdealTP <= 21) {
                    recommendBuyStarts = true;
                }
            }
            // Transplant date = last frost + soil-temp offset for warm crops
            const rawTP = addDays(lastFrost, tpOffset);
            transplantDate    = formatDateDisplay(rawTP);
            transplantDateRaw = typeof rawTP === 'string' ? rawTP : rawTP;
            // Harvest window starts DTM days after transplant
            if (crop.dtm) {
                harvestStartDateRaw = addDays(transplantDateRaw, crop.dtm);
                let hsDisplay = formatDateDisplay(harvestStartDateRaw);
                let heDisplay = '';
                
                let tpDayForToday = addDays(todayStr, weeksBeforeTP ? weeksBeforeTP * 7 : 0);
                let todayHSRaw = addDays(tpDayForToday, crop.dtm);
                let todayHsDisplay = formatDateDisplay(todayHSRaw);
                let todayHeDisplay = '';

                if (crop.harvest_window_days) {
                    harvestEndDateRaw = addDays(harvestStartDateRaw, crop.harvest_window_days);
                    heDisplay = `–${formatDateDisplay(harvestEndDateRaw)}`;
                    
                    let todayHERaw = addDays(todayHSRaw, crop.harvest_window_days);
                    todayHeDisplay = `–${formatDateDisplay(todayHERaw)}`;
                }
                harvestWindowDisplay = `${hsDisplay}${heDisplay}`;
                todayHarvestWindowDisplay = `${todayHsDisplay}${todayHeDisplay}`;
            }
        } else {
            // Direct sow crop
            const dsOffset = getIdealOffsetDays(crop);
            const rawDS = addDays(lastFrost, dsOffset);
            directSowDate    = formatDateDisplay(rawDS);
            directSowDateRaw = typeof rawDS === 'string' ? rawDS : rawDS;
            // "Today" scenario for direct sow: sow today
            todayDirectSowDate = formatDateDisplay(addDays(todayStr, 0));
            const idealDS = addDays(lastFrost, dsOffset);
            isLateStart = new Date(todayStr) > new Date(idealDS);
            // Harvest window starts DTM days after direct sow
            if (crop.dtm) {
                harvestStartDateRaw = addDays(directSowDateRaw, crop.dtm);
                let hsDisplay = formatDateDisplay(harvestStartDateRaw);
                let heDisplay = '';

                let todayHSRaw = addDays(todayStr, crop.dtm);
                let todayHsDisplay = formatDateDisplay(todayHSRaw);
                let todayHeDisplay = '';

                if (crop.harvest_window_days) {
                    harvestEndDateRaw = addDays(harvestStartDateRaw, crop.harvest_window_days);
                    heDisplay = `–${formatDateDisplay(harvestEndDateRaw)}`;
                    
                    let todayHERaw = addDays(todayHSRaw, crop.harvest_window_days);
                    todayHeDisplay = `–${formatDateDisplay(todayHERaw)}`;
                }
                harvestWindowDisplay = `${hsDisplay}${heDisplay}`;
                todayHarvestWindowDisplay = `${todayHsDisplay}${todayHeDisplay}`;
            }
        }
    }

    // \u2500\u2500 Succession dates: exact sow rounds for bolt-prone crops \u2500\u2500
    // needsSuccession is already calculated above; here we turn the generic
    // "sow every 2-3 weeks" into explicit Round 2, Round 3... dates.
    let successionDates = [];  // [{ round, dateRaw, dateDisplay }]
    let todaySuccessionDates = []; // Shifted fallback array
    
    // Determine the baseline starting date
    const anchorSowRaw = crop.seed_type === 'TP' ? indoorSeedDateRaw : directSowDateRaw;
    
    if (needsSuccession && anchorSowRaw && gardenProfile?.first_frost_date) {
        const interval    = crop.harvest_window_days ?? 14;  // days between rounds
        const dtm         = crop.dtm ?? 30;
        const tpWeeks     = crop.seed_start_weeks_before_transplant ?? 0;
        const firstFrost  = gardenProfile.first_frost_date;  // \"YYYY-MM-DD\"

        for (let round = 2; round <= 8; round++) {
            const sowRaw      = addDays(anchorSowRaw, (round - 1) * interval);
            const maturityRaw = crop.seed_type === 'TP'
                ? addDays(sowRaw, (tpWeeks * 7) + dtm)
                : addDays(sowRaw, dtm);
                
            // ISO strings compare lexicographically — \"2026-10-30\" > \"2026-10-15\"
            const sow10 = typeof sowRaw === 'string' ? sowRaw.substring(0, 10) : sowRaw;
            const mat10 = typeof maturityRaw === 'string' ? maturityRaw.substring(0, 10) : maturityRaw;
            if (mat10 > firstFrost) break;
            successionDates.push({
                round,
                dateRaw:     sow10,
                dateDisplay: formatDateDisplay(sow10),
            });
        }

        if (isLateStart) {
            for (let round = 2; round <= 8; round++) {
                const sowRaw      = addDays(todayStr, (round - 1) * interval);
                const maturityRaw = crop.seed_type === 'TP'
                    ? addDays(sowRaw, (tpWeeks * 7) + dtm)
                    : addDays(sowRaw, dtm);
                    
                const sow10 = typeof sowRaw === 'string' ? sowRaw.substring(0, 10) : sowRaw;
                const mat10 = typeof maturityRaw === 'string' ? maturityRaw.substring(0, 10) : maturityRaw;
                if (mat10 > firstFrost) break;
                todaySuccessionDates.push({
                    round,
                    dateRaw:     sow10,
                    dateDisplay: formatDateDisplay(sow10),
                });
            }
        }
    }

    // Late-start caveat — triggered if today's dates are past the ideal window
    const recommendBuyStartsVal = typeof recommendBuyStarts !== 'undefined' ? recommendBuyStarts : false;
    if (isLateStart) {
        if (recommendBuyStartsVal) {
            if (!crop.late_transplant_tolerant) {
                lateStartCaveat = 'Strongly suggest purchasing starts. Starting from seed now will likely fail to produce a harvest.';
            } else {
                lateStartCaveat = 'Starting seeds late may reduce yield or cause delays. Purchasing starts is recommended to stay on schedule.';
            }
        } else {
            const isTimePressed = crop.min_frost_free_days >= 90 || crop.season === 'warm' || crop.dtm >= 80;
            if (isTimePressed) {
                lateStartCaveat = 'Starting later may reduce yield or prevent full ripening — still worth trying.';
            } else {
                lateStartCaveat = 'Starting later than ideal is fine for this crop — expect a shifted harvest.';
            }
        }
    }

    return {
        cropId: crop.id,
        cropName: crop.name,
        variety: crop.variety,
        emoji: crop.emoji,
        isSupported: true,
        isFlower: false,
        category: crop.category,   // needed by SeedShoppingList + ActionCalendar
        germRate,                   // germination rate (0–1) — used by ActionCalendar for seeds/cell
        startMethod: startMethod(crop), // 'direct_sow' | 'indoor_recommended' | 'indoor_essential'

        // Core numbers
        familySize,
        targetLbs: Math.round(targetLbs),
        linearFeetNeeded,
        plantsNeeded,
        seedsToStart,
        bedsNeeded,
        inRowSpacingIn,
        rowsPerBed,

        // Rich metadata from the crop record
        dtm: crop.dtm,
        harvestWindowDays: crop.harvest_window_days,
        inGroundDays: inGroundDays > 0 ? inGroundDays : null,
        seedType: crop.seed_type,               // 'DS' or 'TP'
        seedStartWeeks: crop.seed_start_weeks_before_transplant,
        harvestStyle,                           // plain-English harvest cadence
        harvestCount: crop.harvest_count,
        rowSpacingIn: crop.row_spacing_in,      // row spacing (30"-bed basis)
        rowsPer30inBed: crop.rows_per_30in_bed, // rows per 30" bed
        season: crop.season,
        minFrostFreeDays: crop.min_frost_free_days,
        frostFreeDays,                          // from gardenProfile
        notes: crop.notes,
        needsSuccession,                        // true = bolt-prone, succession-plant
        successionDates,                        // [{round, dateRaw, dateDisplay}] — exact sow dates
        todaySuccessionDates,                   // shifted dates starting from today
        successionNote,                         // human-readable succession callout

        // Computed calendar dates (null if no gardenProfile)
        indoorSeedDate,
        directSowDate,
        transplantDate,
        // "If you started today" scenario dates
        todayIndoorDate,
        todayTransplantDate,
        todayDirectSowDate,
        isLateStart,
        recommendBuyStarts: typeof recommendBuyStarts !== 'undefined' ? recommendBuyStarts : false,
        lateStartCaveat,
        // Raw ISO date strings for ActionCalendar sorting/grouping
        indoorSeedDateRaw,
        directSowDateRaw,
        transplantDateRaw,
        harvestStartDateRaw,
        harvestEndDateRaw,
        harvestWindowDisplay,
        todayHarvestWindowDisplay,

        // Yield expectation range
        yieldLow,
        yieldHigh,
        yieldUnit: consumption.unit_label,
        // Head count (non-null for heading crops like broccoli, cabbage, cauliflower)
        headCountLow,
        headCountHigh,
        headWeightLb,
        consumptionNotes: consumption.notes,

        // Report string
        report: buildPlantReport({
            crop, familySize, targetLbs, linearFeetNeeded,
            plantsNeeded, seedsToStart, seedType: crop.seed_type,
        }),
    };
}

/**
 * calculateFlowerNeed
 * ────────────────────
 * Calculates bouquet / stem targets for flower crops.
 * Returns a result in the same shape as calculatePlantsNeeded for UI consistency.
 */
function calculateFlowerNeed(crop, familySize, consumption, gardenProfile = null) {
    const stemsPerWeek = consumption.stems_per_week ?? 5;
    const weeksSeason = consumption.weeks_season ?? 10;
    const totalStemsNeeded = stemsPerWeek * weeksSeason * familySize;

    // Rough planting math: most cut flowers yield 2–4 stems per plant per week
    const stemsPerPlantPerWeek = 2.5;
    const plantsNeeded = Math.ceil(totalStemsNeeded / (stemsPerPlantPerWeek * weeksSeason));
    const seedsToStart = Math.ceil(plantsNeeded / DEFAULTS.LOSS_BUFFER);

    // Estimate linear feet: 6-inch spacing is typical for cut flowers
    const inRowSpacingIn = crop.in_row_spacing_in ?? 6;
    const linearFeetNeeded = Math.ceil(plantsNeeded / (12 / inRowSpacingIn));

    // Calendar dates
    let indoorSeedDate = null;
    let transplantDate = null;
    const lastFrost = gardenProfile?.last_frost_date ?? null;
    if (lastFrost && crop.seed_type === 'TP' && crop.seed_start_weeks_before_transplant) {
        indoorSeedDate = formatDateDisplay(getSeedStartDate(lastFrost, crop.seed_start_weeks_before_transplant));
        transplantDate = formatDateDisplay(lastFrost);
    }

    return {
        cropId: crop.id,
        cropName: crop.name,
        variety: crop.variety,
        emoji: crop.emoji,
        isSupported: true,
        isFlower: true,

        familySize,
        targetLbs: null,
        stemsPerWeek,
        weeksSeason,
        totalStemsNeeded,
        plantsNeeded,
        seedsToStart,
        linearFeetNeeded,
        bedsNeeded: Math.ceil(linearFeetNeeded / (DEFAULTS.BED_LENGTH_FT * 2)),

        dtm: crop.dtm,
        seedType: crop.seed_type,
        harvestMethod: crop.harvest_method,
        harvestStyle: 'Weekly harvest (cut stems at bud stage to encourage more blooms)',
        season: crop.season,
        notes: crop.notes,
        indoorSeedDate,
        transplantDate,

        yieldUnit: 'bouquets',
        consumptionNotes: consumption.notes,

        report: `Plant ${plantsNeeded} ${crop.name} plants (${linearFeetNeeded} row-ft) to harvest `
            + `~${stemsPerWeek} stems/week for ${weeksSeason} weeks.`,
    };
}

/**
 * buildPlantReport
 * ─────────────────
 * Returns a single-sentence human-readable string used in the export PDF.
 */
function buildPlantReport({ crop, familySize, targetLbs, linearFeetNeeded, plantsNeeded, seedsToStart, seedType }) {
    const qty = seedType === 'TP'
        ? `${seedsToStart} transplants`
        : `seed for ${linearFeetNeeded} row-ft`;
    return `To harvest ~${Math.round(targetLbs)} lbs of ${crop.name} for ${familySize} `
        + `person${familySize !== 1 ? 's' : ''}: plant ${qty} (${linearFeetNeeded} row-ft).`;
}

// ─── 2. SOIL VOLUME CALCULATOR ────────────────────────────────────────────────

/**
 * calculateSoilVolume
 * ────────────────────
 * Returns the amount of soil needed to fill one raised bed.
 *
 * @param {number} lengthFt   — bed length in feet
 * @param {number} widthFt    — bed width in feet
 * @param {number} heightIn   — bed height in inches
 * @returns {{ cubicFeet: number, cubicYards: number, displayYards: string }}
 */
export function calculateSoilVolume(lengthFt, widthFt, heightIn) {
    const heightFt = heightIn / 12;
    const cubicFeet = lengthFt * widthFt * heightFt;
    const cubicYards = cubicFeet / 27;

    return {
        cubicFeet: +cubicFeet.toFixed(2),
        cubicYards: +cubicYards.toFixed(2),
        // Bags of soil: 2 cubic foot bags (most common size)
        standardBags2cuFt: Math.ceil(cubicFeet / 2),
        standardBags1cuFt: Math.ceil(cubicFeet),
        displayYards: `${cubicYards.toFixed(1)} cu yd`,
        displayBags: `${Math.ceil(cubicFeet / 2)} × 2 cu ft bags`,
    };
}

/**
 * calculateTotalSoilVolume
 * ─────────────────────────
 * Sums soil volume across all beds in a layout.
 *
 * @param {number}  bedCount  — number of raised beds in the garden
 * @param {number}  lengthFt
 * @param {number}  widthFt
 * @param {number}  heightIn
 * @returns {object}         — same shape as calculateSoilVolume, plus perBed
 */
export function calculateTotalSoilVolume(bedCount, lengthFt, widthFt, heightIn) {
    const perBed = calculateSoilVolume(lengthFt, widthFt, heightIn);
    const total = {
        cubicFeet: +(perBed.cubicFeet * bedCount).toFixed(2),
        cubicYards: +(perBed.cubicYards * bedCount).toFixed(2),
        standardBags2cuFt: perBed.standardBags2cuFt * bedCount,
        standardBags1cuFt: perBed.standardBags1cuFt * bedCount,
    };
    return {
        perBed,
        total: {
            ...total,
            displayYards: `${total.cubicYards.toFixed(1)} cu yd`,
            displayBags: `${total.standardBags2cuFt} × 2 cu ft bags`,
        },
        bedCount,
    };
}

// ─── 3. BEDS-IN-SPACE CALCULATOR ─────────────────────────────────────────────

/**
 * calculateBedsInSpace
 * ─────────────────────
 * Given a total garden area, calculates how many raised beds fit,
 * area efficiency, and multi-pathway groupings for the visual.
 *
 * Pathway model:
 *   nsPathwayCount — vertical strips running N→S (consume width)
 *   ewPathwayCount — horizontal strips running E→W (consume length)
 *   mainPathWidthFt — shared width for all access paths (default 4ft)
 *   equidistant — true: paths divide space equally; false: paths at edges
 *
 * Legacy: passing wheelbarrowPathFt is treated as 1 N/S path at that width.
 *
 * @param {object} params
 * @param {number} params.spaceLengthFt
 * @param {number} params.spaceWidthFt
 * @param {number} params.bedLengthFt          (default 8)
 * @param {number} params.bedWidthFt           (default 4)
 * @param {number} params.pathwayWidthFt       between beds (default 2)
 * @param {number} params.nsPathwayCount       N/S access paths (default 0)
 * @param {number} params.ewPathwayCount       E/W access paths (default 0)
 * @param {number} params.mainPathWidthFt      wheelbarrow-path width (default 4)
 * @param {boolean} params.equidistant         true = divide evenly; false = edge
 * @param {number|null} params.wheelbarrowPathFt  legacy single-path compat
 * @param {boolean} params.isRaisedBed
 * @param {number} params.bedHeightIn
 * @returns {object}
 */
export function calculateBedsInSpace({
    spaceLengthFt,
    spaceWidthFt,
    bedLengthFt       = DEFAULTS.BED_LENGTH_FT,
    bedWidthFt        = DEFAULTS.BED_WIDTH_FT,
    pathwayWidthFt    = DEFAULTS.PATHWAY_WIDTH_FT,
    nsPathwayCount    = 0,
    ewPathwayCount    = 0,
    mainPathWidthFt   = DEFAULTS.WHEELBARROW_PATH_FT,
    equidistant       = false,
    // Legacy compat — if caller passes wheelbarrowPathFt, treat as 1 N/S path
    wheelbarrowPathFt = null,
    isRaisedBed       = false,
    bedHeightIn       = 12,
} = {}) {
    // Resolve legacy param
    const _nsCount     = wheelbarrowPathFt != null && wheelbarrowPathFt > 0
        ? 1 : Math.max(0, nsPathwayCount);
    const _ewCount     = Math.max(0, ewPathwayCount);
    const _mainWidth   = wheelbarrowPathFt != null ? wheelbarrowPathFt : Math.max(0, mainPathWidthFt);

    // How many beds fit after reserving space for access paths?
    const effectiveWidth  = spaceWidthFt  - _nsCount * _mainWidth;
    const effectiveLength = spaceLengthFt - _ewCount * _mainWidth;

    // Coerce numeric inputs defensively to prevent string concatenation ("2.5" + "2" === "2.52")
    const numBedWidth = parseFloat(bedWidthFt) || 2.5;
    const numBedLength = parseFloat(bedLengthFt) || 8;
    const numPathWidth = Number.isFinite(parseFloat(pathwayWidthFt)) ? parseFloat(pathwayWidthFt) : 2;
    const bedsAcrossWidth  = Math.max(0, Math.floor(effectiveWidth  / (numBedWidth  + numPathWidth)));
    const bedsAlongLength  = Math.max(0, Math.floor(effectiveLength / (numBedLength + numPathWidth)));

    const totalBeds = bedsAcrossWidth * bedsAlongLength;

    // ── Compute bed-group arrays for the visual ───────────────────────────────
    // colGroups: how many beds in each column-block (separated by N/S paths)
    // rowGroups: how many beds in each row-block (separated by E/W paths)
    function makeGroups(total, pathCount, evenSplit) {
        if (pathCount === 0 || total === 0) return [total];
        if (!evenSplit) return [total]; // edge mode: one group, path at border
        const n = pathCount + 1;
        const base = Math.floor(total / n);
        const extra = total % n;
        return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
    }
    const colGroups = makeGroups(bedsAcrossWidth, _nsCount, equidistant);
    const rowGroups = makeGroups(bedsAlongLength, _ewCount, equidistant);

    // Areas
    const totalSpaceSqFt  = spaceLengthFt * spaceWidthFt;
    const bedAreaSqFt     = totalBeds * bedLengthFt * bedWidthFt;
    const pathwayAreaSqFt = totalSpaceSqFt - bedAreaSqFt;   // ← was missing, caused ReferenceError
    const efficiency      = totalSpaceSqFt > 0
        ? +(bedAreaSqFt / totalSpaceSqFt * 100).toFixed(1) : 0;

    // Soil volume if raised beds
    const soilInfo = isRaisedBed && totalBeds > 0
        ? calculateTotalSoilVolume(totalBeds, bedLengthFt, bedWidthFt, bedHeightIn)
        : null;

    return {
        totalBeds,
        bedsAcrossWidth,
        bedsAlongLength,

        bedLengthFt,
        bedWidthFt,
        pathwayWidthFt,
        wheelbarrowPathFt,

        // Access path metadata (needed by BedLayoutVisual)
        nsPathwayCount: _nsCount,
        ewPathwayCount: _ewCount,
        mainPathWidthFt: _mainWidth,
        equidistant,
        colGroups,
        rowGroups,

        totalSpaceSqFt,
        bedAreaSqFt,
        pathwayAreaSqFt,
        efficiency,

        isRaisedBed,
        soilInfo,

        // Friendly summary for the UI
        summary: totalBeds > 0
            ? `${totalBeds} beds (${bedsAcrossWidth} across × ${bedsAlongLength} deep), `
              + `${efficiency}% growing area.`
            : 'Space is too small for even one bed with current settings. Try narrower pathways.',
    };
}

// ─── 4. FULL GARDEN PLAN ─────────────────────────────────────────────────────

/**
 * getCropEarliestActionOffset
 * ───────────────────────────
 * Returns the number of days relative to last frost that a crop's first action occurs
 * (either indoor seeding or direct sowing). Useful for chronologically sorting the crop catalog.
 * Negative = before last frost; Positive = after last frost.
 */
export function getCropEarliestActionOffset(crop) {
    if (crop.seed_type === 'TP') {
        const tpOffset = getIdealOffsetDays(crop);
        const weeksBefore = crop.seed_start_weeks_before_transplant || 4;
        return tpOffset - (weeksBefore * 7);
    } else {
        return getIdealOffsetDays(crop);
    }
}

/**
 * getClusterKey
 * ────────────────
 * Normalizes crop names into generic crop clusters to pool yield requirements together.
 */
function getClusterKey(crop) {
    if (crop.isFlower) return crop.id; // Flowers don't currently pool lbs

    const name = (crop.name || '').toLowerCase();
    
    // Explicit groupings to catch things that share a culinary identity
    if (name.includes('tomato')) return 'tomato';
    if (name.includes('pepper')) return 'pepper';
    if (name.includes('squash') || name.includes('pumpkin')) return 'squash';
    if (name.includes('bean') && !name.includes('soybean')) return 'bean';
    if (name.includes('pea') && !name.includes('cowpea') && !name.includes('pigeon')) return 'pea';
    if (name.includes('potato') && !name.includes('sweet')) return 'potato';
    if (name.includes('cabbage')) return 'cabbage';
    if (name.includes('lettuce')) return 'lettuce';
    if (name.includes('onion') || name.includes('shallot')) return 'onion';
    if (name.includes('melon') || name.includes('cantaloupe')) return 'melon';
    if (name.includes('cucumber')) return 'cucumber';
    if (name.includes('carrot')) return 'carrot';
    if (name.includes('radish')) return 'radish';
    if (name.includes('spinach')) return 'spinach';
    if (name.includes('beet')) return 'beet';
    if (name.includes('turnip')) return 'turnip';
    if (name.includes('leek')) return 'leek';
    if (name.includes('scallion')) return 'scallion';
    if (name.includes('chive')) return 'chive';
    if (name.includes('garlic')) return 'garlic';
    if (name.includes('strawberry')) return 'strawberry';
    if (name.includes('raspberry')) return 'raspberry';
    if (name.includes('blackberry')) return 'blackberry';
    if (name.includes('mustard')) return 'mustard';

    // Fallback: Just return the exact name lowercased
    return name;
}

/**
 * calculateClusterTargets
 * ───────────────────────
 * Pre-processes selected crops to apportion household targets proportionally
 * across varieties in the same cluster.
 */
function calculateClusterTargets(selectedCrops, familySize) {
    // 1. Group crops by cluster key
    const clusters = {};
    for (const crop of selectedCrops) {
        const key = getClusterKey(crop);
        if (!clusters[key]) clusters[key] = [];
        clusters[key].push(crop);
    }

    const overrideTargets = {};

    // 2. Process each cluster
    for (const cropGroup of Object.values(clusters)) {
        if (cropGroup.length === 1) continue; // Only one variety, use raw standalone target.

        // Filter to crops that actually have a weight-based consumption target
        const activeCrops = cropGroup.filter(c => {
            const consumption = HOME_CONSUMPTION[c.id];
            return consumption && consumption.lbs_per_person_season != null;
        });

        if (activeCrops.length <= 1) continue;

        // Find the maximum base yield in the cluster
        let maxBaseLbs = 0;
        let totalBaseSum = 0;
        for (const crop of activeCrops) {
            const baseLbs = HOME_CONSUMPTION[crop.id].lbs_per_person_season;
            if (baseLbs > maxBaseLbs) maxBaseLbs = baseLbs;
            totalBaseSum += baseLbs;
        }

        // The maximum base limit for the family
        const familyClusterLimit = maxBaseLbs * familySize;

        // Proportionally distribute that limit
        if (totalBaseSum > 0) {
            for (const crop of activeCrops) {
                const baseLbs = HOME_CONSUMPTION[crop.id].lbs_per_person_season;
                const proportion = baseLbs / totalBaseSum;
                const apportionedTarget = Math.round(familyClusterLimit * proportion);
                overrideTargets[crop.id] = apportionedTarget;
            }
        }
    }

    return overrideTargets;
}

/**
 * calculateGardenPlan
 * ────────────────────
 * Combines plantsNeeded calculations for a list of crops to produce a
 * complete family garden plan object ready to render or export.
 *
 * @param {object[]} selectedCrops  — crop objects from crops.json
 * @param {number}   familySize
 * @param {object|null} gardenProfile
 * @param {number}   coveragePct    — 10–100: what % of the family's food needs to grow (default 100)
 * @returns {{
 *   items:        object[],     — one result per crop
 *   totalLinearFt: number,
 *   totalBedsNeeded: number,
 *   unsupportedCrops: string[],
 *   coveragePct:  number,
 * }}
 */
export function calculateGardenPlan(selectedCrops, familySize, gardenProfile = null, coveragePct = 100) {
    // Clamp coverage to a valid range
    const pct = Math.min(100, Math.max(10, coveragePct ?? 100));
    const coverageMultiplier = pct / 100;

    const overrideTargets = calculateClusterTargets(selectedCrops, familySize);

    const sortedCrops = [...selectedCrops].sort((a, b) => {
        const offsetA = getCropEarliestActionOffset(a);
        const offsetB = getCropEarliestActionOffset(b);
        if (offsetA !== offsetB) return offsetA - offsetB;
        return a.name.localeCompare(b.name);
    });

    const items = sortedCrops.map(crop => {
        // Apply coverage multiplier: if a cluster override exists, scale it;
        // otherwise let calculatePlantsNeeded derive the base and we scale via
        // a coverage-adjusted override so the multiplier is always applied.
        const HOME_CONS = HOME_CONSUMPTION[crop.id];
        let override = overrideTargets[crop.id] ?? null;

        if (override !== null) {
            // Cluster-split target — just scale it
            override = Math.round(override * coverageMultiplier);
        } else if (HOME_CONS && HOME_CONS.lbs_per_person_season != null && coverageMultiplier !== 1) {
            // No cluster split — derive the base ourselves and scale it
            override = Math.round(HOME_CONS.lbs_per_person_season * familySize * coverageMultiplier);
        }
        // If coverageMultiplier === 1 and no cluster override, pass null → existing behavior

        return calculatePlantsNeeded(crop, familySize, gardenProfile, override);
    });
    const supported = items.filter(i => i.isSupported);
    const unsupported = items.filter(i => !i.isSupported).map(i => i.cropName);

    const totalLinearFt = supported.reduce((sum, i) => sum + (i.linearFeetNeeded ?? 0), 0);
    const totalBedsNeeded = supported.reduce((sum, i) => sum + (i.bedsNeeded ?? 0), 0);

    return {
        items,
        supported,
        unsupportedCrops: unsupported,
        totalLinearFt,
        totalBedsNeeded,
        familySize,
        coveragePct: pct,
        gardenProfile,
    };
}
