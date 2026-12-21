// ─── Reference tables ─────────────────────────────────────────────────────────

/**
 * Approximate seeds per standard retail packet and avg retail price.
 * Sources: Johnny's, Baker Creek, High Mowings' average packet specs.
 */
const CATEGORY_SPECS = {
    'Greens':     { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    'Brassica':   { seedsPerPacket: 150, price: 3.99, unit: 'seeds' },
    'Root':       { seedsPerPacket: 300, price: 3.49, unit: 'seeds' },
    'Tuber':      { seedsPerPacket:   1, price: 4.99, unit: 'starts', isSpecial: true },
    // Allium: leeks, scallions, chives sold as seeds (~200–500/pkt).
    // Garlic and shallots handled by CROP_SPECS_OVERRIDE below.
    'Allium':     { seedsPerPacket: 300, price: 3.49, unit: 'seeds' },
    'Legume':     { seedsPerPacket:  60, price: 3.99, unit: 'seeds' },
    // Herb median: coarse herbs ~75–100/pkt, fine herbs ~200–500/pkt → 150 is a fair middle
    'Herb':       { seedsPerPacket: 150, price: 3.99, unit: 'seeds' },
    'Nightshade': { seedsPerPacket:  25, price: 4.99, unit: 'seeds' },
    'Cucurbit':   { seedsPerPacket:  20, price: 4.49, unit: 'seeds' },
    'Flower':     { seedsPerPacket:  50, price: 4.49, unit: 'seeds' },
    'Specialty':  { seedsPerPacket:  40, price: 4.99, unit: 'seeds' },
    'Grain':      { seedsPerPacket: 200, price: 3.49, unit: 'seeds' },
    'Fruit':      { seedsPerPacket:   1, price: 6.99, unit: 'plants', isSpecial: true },
    'Cover Crop': { seedsPerPacket: 500, price: 3.99, unit: 'seeds' },
};

/**
 * Per-crop overrides — used when a specific crop diverges significantly
 * from its category average in packet size, price, or purchase type.
 *
 * isSpecial = true  →  crop goes in the "Buy as Starts" section
 *                       (sold as bulbs, sets, slips, roots — not from seed)
 */
const CROP_SPECS_OVERRIDE = {
    // ── Garlic ── sold as individual cloves/bulbs, never from seed ────────────
    garlic_music:          { seedsPerPacket: 1, price:  8.99, unit: 'bulbs', isSpecial: true },
    rocambole_garlic:      { seedsPerPacket: 1, price:  8.99, unit: 'bulbs', isSpecial: true },
    elephant_garlic:       { seedsPerPacket: 1, price:  9.99, unit: 'bulbs', isSpecial: true },
    // ── Shallots & specialty alliums ── sold as sets or bare-root ─────────────
    shallots_ambition:     { seedsPerPacket: 1, price:  5.99, unit: 'sets',  isSpecial: true },
    shallot:               { seedsPerPacket: 1, price:  5.99, unit: 'sets',  isSpecial: true },
    walking_onion:         { seedsPerPacket: 1, price:  5.99, unit: 'sets',  isSpecial: true },
    potato_onion:          { seedsPerPacket: 1, price:  5.99, unit: 'sets',  isSpecial: true },
    ramps_wild:            { seedsPerPacket: 1, price:  7.99, unit: 'roots', isSpecial: true },
    // garlic_chives IS grown from seed, stays in normal Allium flow
    // ── Fine herbs ── small-count packets ($4–6, 50–100 seeds) ────────────────
    lavender_hidcote:      { seedsPerPacket:  50, price: 5.99, unit: 'seeds' },
    rosemary_tuscan_blue:  { seedsPerPacket:  75, price: 4.99, unit: 'seeds' },
    sage_garden:           { seedsPerPacket:  75, price: 4.49, unit: 'seeds' },
    thyme_english:         { seedsPerPacket: 100, price: 3.99, unit: 'seeds' },
    lemon_thyme:           { seedsPerPacket: 100, price: 3.99, unit: 'seeds' },
    tarragon_french:       { seedsPerPacket:  50, price: 5.99, unit: 'seeds' },
    winter_savory:         { seedsPerPacket:  75, price: 4.49, unit: 'seeds' },
    summer_savory:         { seedsPerPacket: 100, price: 3.99, unit: 'seeds' },
    marjoram_standard:     { seedsPerPacket: 100, price: 3.99, unit: 'seeds' },
    oregano_greek:         { seedsPerPacket: 100, price: 3.99, unit: 'seeds' },
    chamomile_german:      { seedsPerPacket: 200, price: 3.99, unit: 'seeds' },
    stevia_standard:       { seedsPerPacket:  75, price: 5.49, unit: 'seeds' },
    echinacea_purpurea:    { seedsPerPacket:  50, price: 4.99, unit: 'seeds' },
    ashwagandha_standard:  { seedsPerPacket:  50, price: 5.49, unit: 'seeds' },
    // ── High-count herbs ── large packets ($3–4, 300–500 seeds) ──────────────
    basil_genovese:        { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    basil_thai:            { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    basil_purple:          { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    basil_lemon:           { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    cilantro_santo:        { seedsPerPacket: 500, price: 3.49, unit: 'seeds' },
    cilantro_slow_bolt:    { seedsPerPacket: 500, price: 3.49, unit: 'seeds' },
    parsley_flat_leaf:     { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    parsley_root:          { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    dill_fernleaf:         { seedsPerPacket: 400, price: 3.49, unit: 'seeds' },
    chives_standard:       { seedsPerPacket: 200, price: 3.49, unit: 'seeds' },
    mint_spearmint:        { seedsPerPacket: 100, price: 3.99, unit: 'seeds' },
    mint_apple:            { seedsPerPacket: 100, price: 3.99, unit: 'seeds' },
    lemon_balm:            { seedsPerPacket: 200, price: 3.99, unit: 'seeds' },
    // ── Nightshade: fine-scale corrections ───────────────────────────────────
    pepper_ghost:          { seedsPerPacket:  10, price: 5.99, unit: 'seeds' },  // rare peppers: tiny packets
    pepper_aji_amarillo:   { seedsPerPacket:  15, price: 5.49, unit: 'seeds' },
    pepper_shishito:       { seedsPerPacket:  25, price: 4.99, unit: 'seeds' },
    pepper_padron:         { seedsPerPacket:  25, price: 4.99, unit: 'seeds' },
    // ── Specialty alliums grown from seed at higher counts ────────────────────
    leek_giant_musselburgh:{ seedsPerPacket: 300, price: 3.49, unit: 'seeds' },
    scallions_evergreen:   { seedsPerPacket: 500, price: 3.49, unit: 'seeds' },
    japanese_bunching_onion:{ seedsPerPacket: 300, price: 3.99, unit: 'seeds' },
    welsh_onion:           { seedsPerPacket: 300, price: 3.99, unit: 'seeds' },
    cipollini_onion:       { seedsPerPacket: 200, price: 3.99, unit: 'seeds' },
    pickling_onion:        { seedsPerPacket: 200, price: 3.49, unit: 'seeds' },
};

const DEFAULT_SPECS = { seedsPerPacket: 50, price: 4.99, unit: 'seeds' };

/**
 * Return seed packet specs for a crop.
 *
 * Priority (most-specific wins):
 *   1. Crop's own data fields (seeds_per_packet etc.) from crops.json
 *   2. CROP_SPECS_OVERRIDE — code-level fallbacks for any crop missing data fields
 *   3. CATEGORY_SPECS      — category-level defaults
 *   4. DEFAULT_SPECS       — absolute fallback
 */
function specsFor(crop) {
    // Prefer data-file fields if the crop has them
    if (crop.seeds_per_packet != null) {
        return {
            seedsPerPacket:    crop.seeds_per_packet,
            price:             crop.seed_price_usd   ?? 3.99,
            unit:              crop.seed_unit         ?? 'seeds',
            isSpecial:         crop.is_special_purchase ?? false,
        };
    }
    // Code-level override table (covers any crops not yet in the data)
    return CROP_SPECS_OVERRIDE[crop.cropId]
        ?? CATEGORY_SPECS[crop.category]
        ?? DEFAULT_SPECS;
}


/**
 * Unified seed quantity formula — must match ActionCalendar.seedsNeeded exactly.
 *   target_plants = ceil(plantsNeeded * 1.20)  — 20% attrition / pest / weather buffer
 *   seeds_needed  = ceil(target_plants / germRate) — germination failure buffer
 *
 * For special purchases (bulbs, sets, slips) the quantity is just plantsNeeded
 * with no seed calculation needed.
 */
function seedsNeeded(crop, specs) {
    if (specs.isSpecial) {
        return crop.plantsNeeded || 1;
    }
    const germRate     = crop.germRate ?? 0.75;
    const targetPlants = Math.ceil((crop.plantsNeeded ?? 0) * 1.20);
    return Math.ceil(targetPlants / Math.max(germRate, 0.01));
}

function purchase(crop) {
    const specs = specsFor(crop);
    const needed = seedsNeeded(crop, specs);
    const count = specs.isSpecial ? needed : Math.max(1, Math.ceil(needed / specs.seedsPerPacket));
    return {
        crop, specs, count, total: count * specs.price,
    };
}

export const sum = rows => rows.reduce((total, line) => total + line.total, 0);

export function purchaseGroups(crops) {
    const lines = crops.map(purchase);
    const seeds = lines.filter(line => !line.specs.isSpecial);
    const specialty = lines.filter(line => line.specs.isSpecial);
    const groups = [
        ['Direct sow', seeds.filter(line => line.crop.seedType === 'DS')],
        ['Start indoors', seeds.filter(line => line.crop.seedType === 'TP')],
        ['Buy as starts', specialty],
    ].filter(([, rows]) => rows.length);
    const all = groups.flatMap(([, rows]) => rows);
    const total = sum(all);
    const packets = all.reduce((n, line) => n + (line.specs.isSpecial ? 0 : line.count), 0);
    return { groups, specialty, total, packets };
}
