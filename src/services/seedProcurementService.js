/**
 * seedProcurementService.js — V3 (Categorical Approximations)
 * ══════════════════════════════════════════════════════════
 * Provides extremely fast, client-side approximate market averages
 * based on crop categories (100% catalog coverage, zero token costs).
 *
 * Also exports:
 *   SEED_VENDORS       — hardcoded array of major US seed vendors
 *   haversineDistance  — great-circle distance (miles) between two lat/lon pairs
 *   getSortedVendors   — returns SEED_VENDORS sorted by distance from a zip's lat/lon
 */

const CATEGORY_BASE_PRICES = {
    Nightshade: 5.50,
    Flower: 5.00,
    Cucurbit: 4.95,
    Legume: 4.95,
    Brassica: 4.50,
    Allium: 4.50,
    Root: 4.25,
    Greens: 3.95,
    Herb: 3.95,
    Specialty: 5.50,
    default: 4.50,
};

/** Deterministic string hash (no randomness — prices stay perfectly stable) */
function hashStr(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) {
        h = Math.imul(31, h) + s.charCodeAt(i) | 0;
    }
    return Math.abs(h);
}

/**
 * Generate categorical pricing for a batch of seeds.
 */
export function generateCategoricalPricing(seedList) {
    return seedList.map((item) => {
        const basePrice = CATEGORY_BASE_PRICES[item.category] || CATEGORY_BASE_PRICES.default;

        // Apply a tiny ±5% deterministic variance based on crop name so that
        // not *every* single brassica is exactly identical to the penny.
        const varianceSeed = hashStr(item.name + 'variance');
        const variance = 1 + ((varianceSeed % 10) - 5) / 100; 
        const adjustedBase = basePrice * variance;

        // Apply vendor specific markups/markdowns mathematically
        const priceJohnnys = parseFloat((adjustedBase * 1.15).toFixed(2));
        const priceTerritorial = parseFloat((adjustedBase * 1.00).toFixed(2));
        const priceBakerCreek = parseFloat((adjustedBase * 0.90).toFixed(2));

        const vendors = {
            Johnnys: { price: priceJohnnys, stock: true, rawUnit: 'appx. packet' },
            BakerCreek: { price: priceBakerCreek, stock: true, rawUnit: 'appx. packet' },
            Territorial: { price: priceTerritorial, stock: true, rawUnit: 'appx. packet' },
        };

        return {
            cropId: item.cropId,
            name: item.name,
            emoji: item.emoji || '🌱',
            category: item.category,
            vendors,
        };
    });
}

// ─── Vendor Locator ───────────────────────────────────────────────────────────

/**
 * Major US seed vendors with headquarters coordinates.
 * searchBase: URL prefix — append an encoded query string to build a search URL.
 */
export const SEED_VENDORS = [
    {
        id: 'johnnys', name: "Johnny's Selected Seeds", city: 'Winslow', state: 'ME',
        lat: 44.5333, lon: -69.6042, searchBase: 'https://www.johnnyseeds.com/search?q=',
        specialties: ['Brassica', 'Greens', 'Root', 'Legume', 'Nightshade', 'Cucurbit', 'Herb', 'Flower', 'Allium'],
    },
    {
        id: 'territorial', name: 'Territorial Seed Company', city: 'Cottage Grove', state: 'OR',
        lat: 43.7985, lon: -123.0578, searchBase: 'https://www.territorialseed.com/search?q=',
        specialties: ['Brassica', 'Greens', 'Root', 'Cucurbit', 'Nightshade', 'Legume', 'Flower', 'Herb', 'Allium'],
    },
    {
        id: 'bakercreek', name: 'Baker Creek Heirloom Seeds', city: 'Mansfield', state: 'MO',
        lat: 37.1009, lon: -92.5807, searchBase: 'https://www.rareseeds.com/store/search?q=',
        specialties: ['Nightshade', 'Cucurbit', 'Greens', 'Root', 'Legume', 'Herb', 'Flower', 'Brassica', 'Allium'],
    },
    {
        id: 'highmowing', name: 'High Mowing Organic Seeds', city: 'Wolcott', state: 'VT',
        lat: 44.5623, lon: -72.4398, searchBase: 'https://www.highmowingseeds.com/catalogsearch/result/?q=',
        specialties: ['Greens', 'Brassica', 'Root', 'Nightshade', 'Cucurbit', 'Flower', 'Herb', 'Allium'],
    },
    {
        id: 'fedco', name: 'Fedco Seeds', city: 'Clinton', state: 'ME',
        lat: 44.6395, lon: -69.4942, searchBase: 'https://www.fedcoseeds.com/seeds/search?q=',
        specialties: ['Greens', 'Brassica', 'Root', 'Allium', 'Legume', 'Flower'],
    },
    {
        id: 'southernexposure', name: 'Southern Exposure Seed Exchange', city: 'Mineral', state: 'VA',
        lat: 37.8857, lon: -77.9063, searchBase: 'https://www.southernexposure.com/search/?q=',
        specialties: ['Nightshade', 'Legume', 'Cucurbit', 'Herb', 'Greens', 'Root'],
    },
    {
        id: 'siskiyou', name: 'Siskiyou Seeds', city: 'Williams', state: 'OR',
        lat: 42.1490, lon: -123.3787, searchBase: 'https://www.siskiyouseeds.com/search?type=product&q=',
        specialties: ['Greens', 'Herb', 'Flower', 'Specialty', 'Brassica', 'Root'],
    },
    {
        id: 'seedsavers', name: 'Seed Savers Exchange', city: 'Decorah', state: 'IA',
        lat: 43.3031, lon: -91.7857, searchBase: 'https://shop.seedsavers.org/search?q=',
        specialties: ['Nightshade', 'Cucurbit', 'Greens', 'Brassica', 'Root', 'Legume', 'Herb', 'Flower', 'Allium'],
    },
    {
        id: 'reneesgarden', name: "Renee's Garden Seeds", city: 'Felton', state: 'CA',
        lat: 37.0513, lon: -122.0577, searchBase: 'https://www.reneesgarden.com/search?q=',
        specialties: ['Greens', 'Flower', 'Herb', 'Nightshade', 'Cucurbit', 'Root'],
    },
    {
        id: 'burpee', name: 'Burpee Seeds', city: 'Warminster', state: 'PA',
        lat: 40.1887, lon: -75.0938, searchBase: 'https://www.burpee.com/search/results/?q=',
        specialties: ['Nightshade', 'Cucurbit', 'Flower', 'Greens', 'Brassica', 'Root', 'Legume'],
    },
    {
        id: 'nativeseeds', name: 'Native Seeds/SEARCH', city: 'Tucson', state: 'AZ',
        lat: 32.2540, lon: -110.9742, searchBase: 'https://www.nativeseeds.org/search?q=',
        specialties: ['Legume', 'Cucurbit', 'Nightshade', 'Specialty', 'Herb'],
    },
    {
        id: 'truelove', name: 'True Love Seeds', city: 'Philadelphia', state: 'PA',
        lat: 39.9526, lon: -75.1652, searchBase: 'https://trueloveseeds.com/search?q=',
        specialties: ['Greens', 'Herb', 'Specialty', 'Brassica', 'Root'],
    },
    {
        id: 'kitazawa', name: 'Kitazawa Seed Co.', city: 'Oakland', state: 'CA',
        lat: 37.8044, lon: -122.2712, searchBase: 'https://www.kitazawaseed.com/search?q=',
        specialties: ['Greens', 'Brassica', 'Root', 'Herb', 'Allium'],
    },
    {
        id: 'outsidepride', name: 'Outside Pride', city: 'Independence', state: 'OR',
        lat: 44.8498, lon: -123.1878, searchBase: 'https://www.outsidepride.com/search?search=',
        specialties: ['Flower', 'Cover', 'Specialty'],
    },
    {
        id: 'localharvest', name: 'Local Harvest (Directory)', city: 'Santa Cruz', state: 'CA',
        lat: 36.9741, lon: -122.0308, searchBase: 'https://www.localharvest.org/search.jsp?scale=6&ty=15&q=',
        specialties: ['Greens', 'Brassica', 'Root', 'Nightshade', 'Cucurbit', 'Herb', 'Flower', 'Legume', 'Allium'],
    },
];

/**
 * Returns great-circle distance in miles between two lat/lon coordinate pairs.
 */
export function haversineDistance(lat1, lon1, lat2, lon2) {
    const R = 3958.8; // Earth radius in miles
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Approximate lat/lon lookup table for US zip code prefixes.
// 3-digit prefixes take priority over 1-digit fallbacks for PNW/West-Coast accuracy.
// Covers ~95% of CONUS population centres.
const ZIP_PREFIX_COORDS_3 = {
    // ── Oregon (97x) ──────────────────────────────────────────────────────────
    '970': [45.5231, -122.6765],  // Portland metro
    '971': [45.5231, -122.6765],  // Portland metro
    '972': [45.5231, -122.6765],  // Portland metro NE/SE
    '973': [44.9429, -123.0351],  // Salem
    '974': [44.0521, -123.0868],  // Eugene/Cottage Grove
    '975': [42.3265, -122.8756],  // Medford/Ashland
    '976': [42.0582, -124.2843],  // Brookings / Southern OR coast
    '977': [44.2626, -121.7817],  // Bend
    '978': [45.5897, -121.1827],  // The Dalles / Hood River
    '979': [43.3665, -124.2179],  // Coos Bay
    // ── Washington (98x-99x) ─────────────────────────────────────────────────
    '980': [47.6062, -122.3321],  // Seattle
    '981': [47.6062, -122.3321],  // Seattle East
    '982': [47.2529, -122.4443],  // Tacoma
    '983': [47.0379, -122.9007],  // Olympia
    '984': [46.7296, -117.1817],  // Pullman
    '985': [47.6588, -117.4260],  // Spokane
    '986': [45.6280, -122.6740],  // Vancouver WA
    '988': [46.5958, -120.5086],  // Yakima
    '989': [47.5001, -120.5015],  // Wenatchee
    '990': [47.6588, -117.4260],  // Spokane
    '991': [47.6588, -117.4260],  // Spokane metro
    '992': [47.6588, -117.4260],  // Spokane east
    '993': [46.7296, -117.1817],  // Moscow/Pullman area
    '994': [46.5958, -120.5086],  // Yakima Valley
    // ── Northern California ───────────────────────────────────────────────────
    '940': [37.7749, -122.4194],  // San Francisco
    '941': [37.7749, -122.4194],  // SF Metro
    '942': [38.5816, -121.4944],  // Sacramento
    '943': [37.3861, -122.0839],  // Palo Alto/SVLY
    '944': [37.5485, -121.9886],  // Fremont
    '945': [37.8044, -122.2712],  // Oakland/Berkeley
    '946': [37.8715, -122.2730],  // Berkeley
    '947': [37.6879, -122.4702],  // San Mateo
    '948': [37.9577, -122.0522],  // Walnut Creek
    '950': [37.3382, -121.8863],  // San Jose
    '951': [37.3382, -121.8863],  // San Jose south
    '956': [38.5816, -121.4944],  // Sacramento north
    '957': [38.5816, -121.4944],  // Sacramento east
    '958': [39.7285, -121.8375],  // Chico
    '959': [40.5865, -122.3917],  // Redding
    '960': [40.8021, -124.1637],  // Eureka / Humboldt
    '961': [40.1785, -120.6879],  // Reno-adjacent NorCal
    // ── Idaho ─────────────────────────────────────────────────────────────────
    '832': [43.6150, -116.2023],  // Boise
    '833': [43.6150, -116.2023],  // Boise south
    '834': [42.5629, -114.4609],  // Twin Falls
    '835': [47.6740, -116.7800],  // Coeur d'Alene
    '836': [46.4165, -117.0000],  // Lewiston
    '837': [43.4799, -112.0391],  // Idaho Falls
    '838': [42.8713, -112.4455],  // Pocatello
};

const ZIP_PREFIX_COORDS_1 = {
    '0': [43.5, -71.5],   // New England
    '1': [42.0, -74.0],   // NY/NE
    '2': [38.9, -77.0],   // Mid-Atlantic
    '3': [33.5, -84.4],   // Southeast
    '4': [41.5, -83.0],   // Midwest North
    '5': [44.0, -93.0],   // Upper Midwest
    '6': [40.0, -88.0],   // Illinois region
    '7': [32.8, -97.0],   // TX/OK/AR
    '8': [39.7, -104.9],  // Mountain West
    '9': [37.8, -122.4],  // West Coast generic fallback
};

/**
 * Derive approximate lat/lon from a 5-digit US zip code string.
 * Tries 3-digit prefix first for PNW/West-Coast accuracy, then falls back to 1-digit.
 */
function zipToLatLon(zip) {
    const z = String(zip ?? '').trim();
    if (z.length < 1) return null;
    const prefix3 = z.slice(0, 3);
    if (ZIP_PREFIX_COORDS_3[prefix3]) {
        const [lat, lon] = ZIP_PREFIX_COORDS_3[prefix3];
        return { lat, lon };
    }
    const fallback = ZIP_PREFIX_COORDS_1[z[0]];
    return fallback ? { lat: fallback[0], lon: fallback[1] } : null;
}

/**
 * Returns SEED_VENDORS sorted with local vendors (≤ 250 mi) first, then by distance.
 * Each vendor gains a `distanceMiles` field and an `isLocal` flag.
 * Falls back to original order if no usable location data can be resolved.
 *
 * @param {Object} profile  farmProfile object (uses lat/lon GPS first, then zip fallback)
 * @returns {Array}
 */
export function getSortedVendors(profile) {
    let coords = null;

    // 1. Try to use explicit GPS coordinates first (highest accuracy)
    if (profile && profile.lat && profile.lon) {
        coords = { lat: parseFloat(profile.lat), lon: parseFloat(profile.lon) };
    } else {
        // 2. Fall back to extracting a zip code string from various fields
        const zip = profile?.zip || profile?.zipCode || profile?._raw?.zip || profile?._raw?.zipCode || '';
        const zipStr = String(zip).trim();

        let extractedZip = zipStr;
        // Regex fallback on address/location text
        if (!extractedZip && profile) {
            const addrMatch = (profile.address ?? profile.location ?? '').match(/\b(\d{5})(?:-\d{4})?\b/);
            if (addrMatch) extractedZip = addrMatch[1];
        }

        coords = zipToLatLon(extractedZip);
    }
    if (!coords) {
        return SEED_VENDORS.map(v => ({ ...v, distanceMiles: null, isLocal: false }));
    }

    const withDist = SEED_VENDORS.map(v => {
        const dist = haversineDistance(coords.lat, coords.lon, v.lat, v.lon);
        return { ...v, distanceMiles: Math.round(dist), isLocal: dist <= 250 };
    });

    // Local vendors rise to the top; within each tier, sort by ascending distance.
    withDist.sort((a, b) => {
        if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
        return a.distanceMiles - b.distanceMiles;
    });

    return withDist;
}

/**
 * Determines whether a vendor is likely to carry a given crop.
 * Uses the vendor's `specialties` array matched against the crop's category.
 * Also checks for Asian-greens specialty (Kitazawa) by name keywords.
 *
 * @param {Object} vendor  — a SEED_VENDORS entry (with specialties[])
 * @param {Object} item    — a seed list item with { category, name }
 * @returns {boolean}
 */
export function vendorCarriesCrop(vendor, item) {
    if (!vendor.specialties || !item) return true; // default to yes if no data
    const cat = item.category ?? '';
    const name = (item.name ?? '').toLowerCase();

    // Direct category match
    if (vendor.specialties.includes(cat)) return true;

    // Kitazawa: explicitly strong on Asian greens by name
    if (vendor.id === 'kitazawa') {
        const asianKeywords = ['bok choy', 'pac choi', 'tatsoi', 'mizuna', 'komatsuna',
            'shiso', 'daikon', 'edamame', 'chrysanthemum', 'napa', 'chinese', 'asian',
            'hakurei', 'mibuna', 'yu choy', 'gai lan', 'amaranth'];
        if (asianKeywords.some(k => name.includes(k))) return true;
    }

    // Outside Pride: cover crops and grasses by name
    if (vendor.id === 'outsidepride') {
        const coverKeywords = ['clover', 'rye', 'vetch', 'buckwheat', 'oat', 'sunflower',
            'phacelia', 'mustard', 'crimson', 'annual', 'grass'];
        if (coverKeywords.some(k => name.includes(k))) return true;
    }

    return false;
}
