/**
 * SeedOrderScreen.js
 * ══════════════════
 * Seed & Supply Ordering List
 *
 * Reads all bed successions → aggregates seed requirements per crop →
 * groups into monthly "Purchase Waves" so farmers can stagger seed
 * purchases throughout the season.
 *
 * Features:
 *   - Purchase wave grouping by order-by month
 *   - Packet size guidance (maps oz needed → realistic commercial pkts)
 *   - "Need Soon" banner for crops due within 14 days
 *   - Copy-to-clipboard for the full order list
 *   - Expandable planting-day breakdown per crop
 */
import React, { useState, useCallback, useMemo } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    ActivityIndicator, Platform, Clipboard, Alert, Image as RNImage, Linking, useWindowDimensions,
} from 'react-native';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
} from '../theme';
import { BotanicalIcon, ActionButton } from '../components/ui';
import cropData from '../data/crops.json';
import CROP_IMAGES from '../data/cropImages';
import GlobalNavBar from '../components/GlobalNavBar';
import { loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import { getSortedVendors, vendorCarriesCrop } from '../services/seedProcurementService';
import { VENDOR_CONFIG } from '../services/seedCostOptimizer';
import { computeCropSeedRequirement } from '../services/seedRateCalculator';

const CROPS_MAP = Object.fromEntries(cropData.crops.map(c => [c.id, c]));

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ESTIMATED_SEEDS_PER_OZ = {
    'Greens': 25000,
    'Root': 12000,
    'Brassica': 8000,
    'Allium': 7000,
    'Nightshade': 8000,
    'Cucurbit': 1000,
    'Legume': 120,
    'Herb': 80000,
    'Flower': 10000,
    'Cover Crop': 1000,
    'Tuber': 100,
    'Fruit': 5000,
    'Grain': 1000,
    'Specialty': 10000,
};


function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso + 'T12:00:00');
    return `${d.getMonth() + 1}/${String(d.getDate()).padStart(2, '0')}`;
}

function fmtMonthYear(iso) {
    if (!iso) return 'Undated';
    const d = new Date(iso + 'T12:00:00');
    return d.toLocaleString('default', { month: 'long', year: 'numeric' });
}

function daysDiff(isoDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(isoDate + 'T12:00:00');
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

/**
 * recommendPackets
 * Maps raw oz or seed count needed → human-friendly packet recommendation.
 */
function recommendPackets(item) {
    const meta = item.cropId ? CROPS_MAP[item.cropId] : null;

    if (item.reqType === 'seeds') {
        const basePkt = meta?.seeds_per_packet || 100;
        const total = item.totalSeeds;
        
        // Build out a progression of standard commercial packet sizes
        const rawSteps = [basePkt, 100, 250, 500, 1000, 5000, 10000, 25000];
        const uniqueSteps = [...new Set(rawSteps)].sort((a, b) => a - b);
        
        let targetSize = null;
        let count = 1;

        // Find the most appropriate commercial bulk tier
        for (const size of uniqueSteps) {
            if (total <= size) {
                targetSize = size;
                break;
            }
        }
        
        // Above 25,000 seeds
        if (!targetSize) {
            targetSize = 25000;
            count = Math.ceil(total / 25000);
        }

        let str = '';
        const qtyPrefix = count > 1 ? `${count} × ` : '1 × ';
        if (targetSize >= 5000 && targetSize < 25000) str = `${qtyPrefix}${targetSize.toLocaleString()}-seed bag`;
        else if (targetSize >= 25000) str = `${qtyPrefix}25k-seed bag`;
        else str = `${qtyPrefix}${targetSize.toLocaleString()}-seed pkt`;

        // Conversion logic
        const density = (meta && meta.seeds_per_oz) ? meta.seeds_per_oz : (ESTIMATED_SEEDS_PER_OZ[item.category] || 10000);
        if (density) {
            const ozEq = targetSize / density;
            const ozEqStr = ozEq < 0.25 ? `${Math.round(ozEq * 100) / 100}oz` : `${Math.round(ozEq * 10) / 10}oz`;
            return `${str} (~${ozEqStr} ea)`;
        }
        return str;
    }

    const totalOz = item.totalOz;
    if (totalOz <= 0) return null;

    let targetOz = null;
    let label = '';
    let count = 1;

    if (totalOz <= 0.2) { targetOz = 0.20; label = '¼oz packet'; }
    else if (totalOz <= 0.5) { targetOz = 0.5; label = '½oz packet'; }
    else if (totalOz <= 1.0) { targetOz = 1.0; label = '1oz packet'; }
    else if (totalOz <= 2.0) { targetOz = 1.0; label = '1oz packet'; count = 2; }
    else if (totalOz <= 4.0) { targetOz = 4.0; label = '¼lb bag'; }
    else if (totalOz <= 8.0) { targetOz = 8.0; label = '½lb bag'; }
    else if (totalOz <= 16.0) { targetOz = 16.0; label = '1lb bag'; }
    else if (totalOz <= 80.0) { targetOz = 80.0; label = '5lb bag'; }
    else if (totalOz <= 160.0) { targetOz = 160.0; label = '10lb bag'; }
    else { targetOz = 160.0; label = '10lb bag'; count = Math.ceil(totalOz / 160); }

    const qtyPrefix = count > 1 ? `${count} × ` : '1 × ';
    const str = `${qtyPrefix}${label}${count > 1 ? 's' : ''}`;
    
    const density = (meta && meta.seeds_per_oz) ? meta.seeds_per_oz : (ESTIMATED_SEEDS_PER_OZ[item.category] || 10000);
    if (density) {
        const seedsEq = Math.round(targetOz * density);
        return `${str} (~${seedsEq.toLocaleString()} seeds ea)`;
    }
    return str;
}

function fmtReq(item) {
    const meta = item.cropId ? CROPS_MAP[item.cropId] : null;

    if (item.reqType === 'seeds') {
        const countStr = `${item.totalSeeds} seeds`;
        const density = (meta && meta.seeds_per_oz) ? meta.seeds_per_oz : (ESTIMATED_SEEDS_PER_OZ[item.category] || 10000);
        if (density) {
            const ozEq = item.totalSeeds / density;
            const ozEqStr = ozEq < 0.25 ? `${Math.round(ozEq * 100) / 100}oz` : `${Math.round(ozEq * 10) / 10}oz`;
            return `${countStr} (~${ozEqStr})`;
        }
        return countStr;
    }

    const oz = item.totalOz;
    const ozStr = oz < 0.5 ? `${Math.round(oz * 100) / 100}oz` : `${Math.round(oz * 10) / 10}oz`;
    const density = (meta && meta.seeds_per_oz) ? meta.seeds_per_oz : (ESTIMATED_SEEDS_PER_OZ[item.category] || 10000);
    if (density) {
        const seedsEq = Math.round(oz * density);
        return `${ozStr} (~${seedsEq.toLocaleString()} seeds)`;
    }
    return ozStr;
}

// ─── Seed aggregation ─────────────────────────────────────────────────────────

function computeSeedReq(succession, bedLengthFt = 30) {
    const meta = CROPS_MAP[succession.crop_id];
    if (!meta) return null;
    const coverageFraction = Number(succession.coverage_fraction ?? succession.coverage ?? 1.0) || 1.0;
    return computeCropSeedRequirement(meta, { bedLengthFt, coverageFraction });
}

async function buildSeedList(planId) {
    try {
        if (typeof localStorage === 'undefined') return [];
        const seedMap = {};



        // Source 2 — Farm Designer per-block stores (strictly scoped to planId)
        const activeBlocks = planId ? loadBlocksForPlan(planId) : [];
        
        for (const block of activeBlocks) {
            const blockData = loadBlockBeds(block.id);
            if (!blockData) continue;

            for (const [bedNum, data] of Object.entries(blockData)) {
                if (data && Array.isArray(data.successions)) {
                    // Resolve per-bed length: prefer customBedLengths[idx] for tapered fields,
                    // fall back to block-level bedLengthFt scalar, then a 100ft default.
                    const bedIdx = parseInt(bedNum) - 1; // customBedLengths is 0-indexed
                    const perBedLengthFt = Array.isArray(block.customBedLengths) && block.customBedLengths.length > 0
                        ? (block.customBedLengths[bedIdx] ?? block.bedLengthFt ?? 100)
                        : (block.bedLengthFt ?? block.blockLengthFt ?? 100);
                    accumulateSeeds(seedMap, data.successions, bedNum, block.name || `Block ${block.id.slice(0, 4)}`, perBedLengthFt);
                }
            }
        }

        return Object.values(seedMap).sort((a, b) =>
            (a.earliestBuyDate ?? 'zzzz').localeCompare(b.earliestBuyDate ?? 'zzzz')
        );
    } catch (e) {
        console.warn('SeedOrderScreen buildSeedList error:', e);
        return [];
    }
}

function accumulateSeeds(seedMap, successions, bedNum, sourceName, bedLengthFt) {
    for (const s of successions) {
        if (!s.crop_id) continue;
        const meta = CROPS_MAP[s.crop_id];
        if (!meta) continue;

        const req = computeSeedReq(s, bedLengthFt);
        if (!req || req.val <= 0) continue;

        if (!seedMap[s.crop_id]) {
            seedMap[s.crop_id] = {
                cropId: s.crop_id,
                name: s.crop_name ?? meta.name,
                variety: meta.variety,
                emoji: meta.emoji,
                category: meta.category,
                seedType: meta.seed_type ?? 'DS',
                reqType: req.type,
                totalOz: 0,
                totalSeeds: 0,
                earliestBuyDate: null,
                earliestDate: null,
                plantingDays: [],
            };
        }

        const entry = seedMap[s.crop_id];
        if (req.type === 'oz') entry.totalOz += req.val;
        else entry.totalSeeds += req.val;

        const weeksOut = meta.seed_type === 'TP' ? 6 : 2;
        const plantDate = s.start_date ? new Date(s.start_date + 'T12:00:00') : null;
        if (plantDate) {
            const buyDate = new Date(plantDate);
            buyDate.setDate(buyDate.getDate() - weeksOut * 7);
            const buyIso = buyDate.toISOString().slice(0, 10);

            if (!entry.earliestBuyDate || buyIso < entry.earliestBuyDate) {
                entry.earliestBuyDate = buyIso;
                entry.earliestDate = s.start_date;
            }

            entry.plantingDays.push({
                date: s.start_date,
                buyDate: buyIso,
                req: { type: req.type, val: req.val }, // raw requirement for this single block/bed combo
                blockName: sourceName,
                bedNum,
            });
        }
    }
}

/**
 * groupIntoWaves — buckets seed items into monthly purchase waves.
 * Returns: [{ monthLabel: 'February 2026', isoKey: '2026-02', items: [...] }]
 */
function groupIntoWaves(seedList) {
    const waveMap = {};
    for (const item of seedList) {
        const key = item.earliestBuyDate
            ? item.earliestBuyDate.slice(0, 7)  // 'YYYY-MM'
            : 'zzzz-no-date';
        const label = item.earliestBuyDate
            ? fmtMonthYear(item.earliestBuyDate)
            : 'No Date Set';
        if (!waveMap[key]) waveMap[key] = { monthLabel: label, isoKey: key, items: [] };
        waveMap[key].items.push(item);
    }
    return Object.values(waveMap).sort((a, b) => a.isoKey.localeCompare(b.isoKey));
}

// ─── Copy formatter ───────────────────────────────────────────────────────────

function formatOrderForCopy(waves, totalCrops, totalOzAll, totalSeedsAll) {
    const now = new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const ozStr = totalOzAll > 0 ? `${Math.round(totalOzAll * 10) / 10}oz` : '';
    const seedStr = totalSeedsAll > 0 ? `${totalSeedsAll} seeds` : '';
    const divider = (totalOzAll > 0 && totalSeedsAll > 0) ? ' + ' : '';
    
    const lines = [`=== SEED ORDER — ${now} ===`, `${totalCrops} crops · ${ozStr}${divider}${seedStr} total`, ''];
    for (const wave of waves) {
        lines.push(`ORDER WAVE — ${wave.monthLabel.toUpperCase()}`);
        for (const item of wave.items) {
            const pkt = recommendPackets(item) ?? '';
            const tp = item.seedType === 'TP' ? ' [TP]' : '';
            lines.push(`• ${item.name}${item.variety ? ` (${item.variety})` : ''}${tp} — ${fmtReq(item)} — ${pkt}`);
        }
        lines.push('');
    }
    return lines.join('\n');
}

// ─── Sub-components ───────────────────────────────────────────────────────────

const NeedSoonBanner = ({ urgentItems }) => {
    if (!urgentItems.length) return null;
    return (
        <View style={styles.urgentBanner}>
            <View style={styles.urgentTitleRow}>
                <BotanicalIcon name="zap" size={15} color={Colors.warningText} />
                <Text style={styles.urgentTitle}>Order Soon</Text>
            </View>
            <Text style={styles.urgentBody}>
                {urgentItems.map(i => i.name).join(', ')} — buy by{' '}
                {urgentItems.map(i => fmtDate(i.earliestBuyDate)).join(' / ')}
            </Text>
        </View>
    );
};

const WaveHeader = ({ label, waveNum, itemCount }) => (
    <View style={styles.waveHeader}>
        <View style={styles.waveHeaderLeft}>
            <Text style={styles.waveNum}>WAVE {waveNum}</Text>
            <Text style={styles.waveLabel}>{label}</Text>
        </View>
        <Text style={styles.waveCount}>{itemCount} crop{itemCount !== 1 ? 's' : ''}</Text>
    </View>
);

const SeedCard = ({ item, precomputedVendors }) => {
    const packets = recommendPackets(item);
    const daysUntilBuy = item.earliestBuyDate ? daysDiff(item.earliestBuyDate) : null;
    const isUrgent = daysUntilBuy !== null && daysUntilBuy <= 14;
    const [vendorOpen, setVendorOpen] = useState(false);

    const sortedVendors = precomputedVendors;

    const handleVendorToggle = useCallback(() => {
        setVendorOpen(v => !v);
    }, []);

    const handleVendorTap = useCallback((vendor) => {
        const query = item.name.trim();
        const encoded = encodeURIComponent(query);
        const url = vendor.searchBase + encoded;
        if (Platform.OS === 'web') {
            window.open(url, '_blank', 'noopener,noreferrer');
        } else {
            Linking.openURL(url);
        }
    }, [item.name]);

    return (
        <View style={[styles.seedCard, isUrgent && styles.seedCardUrgent]}>
            <View style={styles.cardHeader}>
                {CROP_IMAGES[item.cropId] ? (
                    <RNImage
                        source={CROP_IMAGES[item.cropId]}
                        style={styles.cardImage}
                        resizeMode="cover"
                    />
                ) : (
                    <View style={styles.cardImgPlaceholder}>
                        {item.emoji
                            ? <Text style={styles.cardEmoji}>{item.emoji}</Text>
                            : <BotanicalIcon name="sun" size={20} color={Colors.primaryGreen} />
                        }
                    </View>
                )}
                <View style={styles.cardHeaderInfo}>
                    <Text style={styles.cardName} numberOfLines={1}>{item.name}</Text>
                    {item.variety && <Text style={styles.cardVariety} numberOfLines={1}>Variety: {item.variety}</Text>}
                </View>
            </View>

            <View style={styles.cardBody}>
                <Text style={styles.cardSectionTitle}>SEED REQUIREMENT</Text>
                <View style={styles.cardBadgesRow}>
                    <View style={styles.cardOzBadge}>
                        <Text style={styles.cardOzText}>{fmtReq(item)}</Text>
                        {item.seedType === 'TP' && <Text style={styles.cardTpText}> (TP)</Text>}
                    </View>

                    {packets && (
                        <View style={styles.cardPacketBadge}>
                            <BotanicalIcon name="package" size={11} color={Colors.warningText} />
                            <Text style={styles.cardPacketText}>{packets}</Text>
                        </View>
                    )}
                </View>

                {item.earliestBuyDate && (
                    <View style={styles.cardDeadlineRow}>
                        <Text style={styles.cardSectionTitle}>ORDER DEADLINE</Text>
                        <View style={styles.cardDateInline}>
                            <BotanicalIcon
                                name={isUrgent ? 'zap' : 'calendar'}
                                size={12}
                                color={isUrgent ? Colors.accentText : Colors.primaryGreen}
                            />
                            <Text style={[styles.cardDateText, isUrgent && styles.cardDateUrgent]}>
                                Best order date: {fmtDate(item.earliestBuyDate)}
                            </Text>
                        </View>
                    </View>
                )}

                {item.plantingDays && item.plantingDays.length > 0 && (
                    <View style={styles.cardBreakdownWrapper}>
                        <Text style={styles.cardSectionTitle}>PLANTING DATES</Text>
                        {[...item.plantingDays]
                            .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
                            .map((pd, i) => (
                                <View key={i} style={styles.cardBreakdownRow}>
                                    <View style={styles.cardBreakdownDot} />
                                    <Text style={styles.cardBreakdownText}>
                                        <Text style={{ fontFamily: FontFamily.sansBold }}>Sow {fmtDate(pd.date)}</Text>
                                        <Text style={{ color: Colors.textSecondary }}> — {pd.blockName} · Bed {pd.bedNum}</Text>
                                    </Text>
                                    <Text style={styles.cardBreakdownVal}>
                                        {fmtReq({ reqType: pd.req.type, totalOz: pd.req.val, totalSeeds: pd.req.val, cropId: item.cropId })}
                                    </Text>
                                </View>
                            ))}
                    </View>
                )}

                {/* ─── Find Vendor Dropdown ─────────────────────────────── */}
                <TouchableOpacity
                    style={styles.vendorDropdownToggle}
                    onPress={handleVendorToggle}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                >
                    <BotanicalIcon name="shopping-bag" size={13} color={Colors.primaryGreen} />
                    <Text style={styles.vendorDropdownToggleText} numberOfLines={1}>
                        Find Vendor — {item.name}
                    </Text>
                    <BotanicalIcon
                        name={vendorOpen ? 'chevron-up' : 'chevron-down'}
                        size={14}
                        color={Colors.primaryGreen}
                    />
                </TouchableOpacity>

                {vendorOpen && (
                    <View style={styles.vendorDropdownList}>
                        <View style={styles.vendorDropdownHeader}>
                            <Text style={styles.vendorColHdrCarries}>~CARRIES</Text>
                            <Text style={styles.vendorColHdrName}>VENDOR</Text>
                            <Text style={styles.vendorColHdrDist}>DIST</Text>
                        </View>
                        <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                            {sortedVendors.map(vendor => {
                                const carries = vendorCarriesCrop(vendor, item);
                                return (
                                    <TouchableOpacity
                                        key={vendor.id}
                                        style={[
                                            styles.vendorDropdownRow,
                                            vendor.isLocal && styles.vendorDropdownRowLocal,
                                        ]}
                                        onPress={() => handleVendorTap(vendor)}
                                        activeOpacity={0.75}
                                    >
                                        <View style={[
                                            styles.vendorCarriesBadge,
                                            carries ? styles.vendorCarriesBadgeYes : styles.vendorCarriesBadgeNo,
                                        ]}>
                                            <Text style={[
                                                styles.vendorCarriesBadgeText,
                                                carries ? styles.vendorCarriesTextYes : styles.vendorCarriesTextNo,
                                            ]}>
                                                {carries ? 'YES' : 'NO'}
                                            </Text>
                                        </View>

                                        <View style={styles.vendorNameWrap}>
                                            <Text
                                                style={[
                                                    styles.vendorDropdownName,
                                                    vendor.isLocal && styles.vendorDropdownNameLocal,
                                                ]}
                                                numberOfLines={1}
                                            >
                                                {vendor.name}
                                            </Text>
                                            {vendor.isLocal && (
                                                <View style={styles.vendorLocalPill}>
                                                    <Text style={styles.vendorLocalPillText}>LOCAL</Text>
                                                </View>
                                            )}
                                        </View>

                                        {vendor.distanceMiles !== null ? (
                                            <Text style={styles.vendorDropdownDist}>
                                                {vendor.distanceMiles} mi
                                            </Text>
                                        ) : (
                                            <Text style={styles.vendorDropdownDist}>—</Text>
                                        )}
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                        <Text style={styles.vendorCarriesDisclaimer}>
                            ~carries = estimated by vendor catalog specialty
                        </Text>
                    </View>
                )}
            </View>
        </View>
    );
};

// ─── Main Screen ──────────────────────────────────────────────────────────────

// ─── Seed Savant Panel Sub-components ────────────────────────────────────────

const VendorPriceRow = ({ vendor, offer, cropName }) => {
    const cfg = VENDOR_CONFIG[vendor];
    if (!cfg) return null;
    return (
        <View style={[savantStyles.vendorRow, { borderLeftColor: cfg.accentColor }]}>
            <Text style={savantStyles.vendorEmoji}>{cfg.emoji}</Text>
            <View style={savantStyles.vendorInfo}>
                <Text style={savantStyles.vendorName}>{cfg.shortLabel}</Text>
                {offer.rawUnit && <Text style={savantStyles.vendorUnit}>{offer.rawUnit}</Text>}
            </View>
            {offer.stock ? (
                <Text style={[savantStyles.vendorPrice, { color: cfg.accentColor }]}>${offer.price.toFixed(2)}</Text>
            ) : (
                <Text style={savantStyles.vendorOos}>Out of Stock</Text>
            )}
        </View>
    );
};

const CartVendorCard = ({ vendor, cart, onPress }) => {
    const cfg = VENDOR_CONFIG[vendor];
    if (!cfg || !cart) return null;
    return (
        <TouchableOpacity
            style={[savantStyles.cartCard, { borderColor: cfg.borderColor, backgroundColor: cfg.bgColor }]}
            onPress={onPress}
            activeOpacity={0.82}
        >
            <View style={savantStyles.cartCardTop}>
                <Text style={savantStyles.cartVendorEmoji}>{cfg.emoji}</Text>
                <View style={{ flex: 1 }}>
                    <Text style={[savantStyles.cartVendorLabel, { color: cfg.accentColor }]}>{cfg.shortLabel}</Text>
                    <Text style={savantStyles.cartItemCount}>{cart.cropIds.length} item{cart.cropIds.length !== 1 ? 's' : ''}</Text>
                </View>
                <View style={savantStyles.cartTotals}>
                    {cart.shipping === 0 ? (
                        <Text style={savantStyles.cartFreeShip}>FREE ship</Text>
                    ) : (
                        <Text style={savantStyles.cartShipCost}>+${cart.shipping.toFixed(2)} ship</Text>
                    )}
                    <Text style={[savantStyles.cartTotal, { color: cfg.accentColor }]}>${cart.total.toFixed(2)}</Text>
                </View>
            </View>
            <View style={[savantStyles.cartBtn, { backgroundColor: cfg.accentColor }]}>
                <Text style={savantStyles.cartBtnText}>Open {cfg.shortLabel} Cart →</Text>
            </View>
        </TouchableOpacity>
    );
};



// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function SeedOrderScreen({ navigation, route }) {
    const { width } = useWindowDimensions();
    const isNarrow = width < 520;
    const { farmProfile, planId } = route?.params ?? {};
    const [seedList, setSeedList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [copied, setCopied] = useState(false);

    // ── Pre-compute vendor distance list once (before any dropdown opens) ──────
    // useMemo ensures this only recalculates when farmProfile changes, not per-render.
    const precomputedVendors = useMemo(() => {
        return getSortedVendors(farmProfile);
    }, [farmProfile]);

    useFocusEffect(useCallback(() => {
        setLoading(true);
        buildSeedList(planId).then(list => {
            setSeedList(list);
            setLoading(false);
        });
    }, [planId]));

    const totalCrops = seedList.length;
    const totalOzAll = seedList.reduce((s, r) => s + r.totalOz, 0);
    const totalTPSeedsAll = seedList.reduce((s, r) => s + r.totalSeeds, 0);
    
    // Also compute "Total System Seeds" by adding the transplant seeds to 
    // the approximated seed count derived from the totalOz required. 
    // This gives a truer sense of scale (e.g. 1.2M seeds vs just the 3000 tomato seeds).
    let trueTotalSeeds = totalTPSeedsAll;
    seedList.forEach(item => {
        if (item.totalOz > 0) {
            const density = CROPS_MAP[item.cropId]?.seeds_per_oz || ESTIMATED_SEEDS_PER_OZ[item.category] || 10000;
            trueTotalSeeds += (item.totalOz * density);
        }
    });
    const formattedTrueTotal = trueTotalSeeds > 1000000 
        ? `${(trueTotalSeeds / 1000000).toFixed(1)}M` 
        : `${Math.round(trueTotalSeeds).toLocaleString()}`;


    const waves = groupIntoWaves(seedList);

    const today = new Date().toISOString().slice(0, 10);
    const urgentItems = seedList.filter(
        i => i.earliestBuyDate && daysDiff(i.earliestBuyDate) <= 14 && daysDiff(i.earliestBuyDate) >= -3
    );

    const handleCopy = useCallback(() => {
        const text = formatOrderForCopy(waves, totalCrops, totalOzAll, trueTotalSeeds);
        const notifyFailure = () => {
            const msg = 'Could not copy automatically. Please select and copy your order list manually.';
            if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
                window.alert(msg);
            } else {
                Alert.alert('Copy Failed', msg);
            }
        };
        if (Platform.OS === 'web') {
            if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(text)
                    .then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 3000);
                    })
                    .catch(notifyFailure);
            } else {
                notifyFailure();
            }
        } else {
            try {
                Clipboard.setString(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 3000);
            } catch {
                notifyFailure();
            }
        }
    }, [waves, totalCrops, totalOzAll, trueTotalSeeds]);

    return (
        <View style={styles.container}>
            <GlobalNavBar
                navigation={navigation}
                farmProfile={farmProfile}
                planId={planId}
                activeRoute="SeedOrder"
                rightAction={
                    seedList.length > 0 ? (
                        <TouchableOpacity
                            style={[styles.copyBtn, copied && styles.copyBtnDone]}
                            onPress={handleCopy}
                            accessibilityRole="button"
                            accessibilityLabel="Copy seed order list"
                        >
                            <BotanicalIcon name={copied ? 'check' : 'copy'} size={14} color={Colors.cream} />
                            <Text style={styles.copyBtnText}>{copied ? 'Copied' : 'Copy'}</Text>
                        </TouchableOpacity>
                    ) : null
                }
            />

            {/* Header Band */}
            <View style={styles.headerBand}>
                <Text style={styles.stepLabel}>PROCUREMENT</Text>
                <Text style={styles.heading}>Seed Order</Text>
            </View>

            {/* Summary bar (wraps 2×2 on <520px) */}
            <View style={[styles.summaryBar, isNarrow && styles.summaryBarNarrow]}>
                <View style={[styles.summaryChip, isNarrow && styles.summaryChipNarrow]}>
                    <Text style={styles.summaryChipNum}>{totalCrops}</Text>
                    <Text style={styles.summaryChipLabel}>Crops</Text>
                </View>
                <View style={[styles.summaryChip, isNarrow ? styles.summaryChipNarrow : { flex: 1.5 }]}>
                    <Text style={[styles.summaryChipNum, { fontSize: 12 }]}>
                        {totalOzAll > 0 ? `${Math.round(totalOzAll * 10) / 10}oz` : ''}
                        {totalOzAll > 0 && totalTPSeedsAll > 0 ? ' / ' : ''}
                        {totalTPSeedsAll > 0 ? `${totalTPSeedsAll.toLocaleString()} TP seeds` : ''}
                        {totalOzAll === 0 && totalTPSeedsAll === 0 ? '0' : ''}
                    </Text>
                    <Text style={styles.summaryChipLabel}>~{formattedTrueTotal} total seeds</Text>
                </View>
                <View style={[styles.summaryChip, isNarrow && styles.summaryChipNarrow]}>
                    <Text style={styles.summaryChipNum}>{waves.length}</Text>
                    <Text style={styles.summaryChipLabel}>Order Waves</Text>
                </View>
                <View style={[styles.summaryChip, isNarrow && styles.summaryChipNarrow]}>
                    <Text style={styles.summaryChipNum}>
                        {seedList.filter(s => s.seedType === 'DS').length} DS / {seedList.filter(s => s.seedType !== 'DS').length} TP
                    </Text>
                    <Text style={styles.summaryChipLabel}>Direct / Transplant</Text>
                </View>
            </View>

            {loading ? (
                <View style={styles.loadingWrap}>
                    <ActivityIndicator color={Colors.primaryGreen} size="large" />
                    <Text style={styles.loadingText}>Calculating seed requirements…</Text>
                </View>
            ) : seedList.length === 0 ? (
                <View style={styles.emptyWrap}>
                    <View style={styles.emptyIconWrap}>
                        <BotanicalIcon name="shopping-cart" size={28} color={Colors.primaryGreen} />
                    </View>
                    <Text style={styles.emptyTitle}>No seed data yet</Text>
                    <Text style={styles.emptyBody}>
                        Plan crops in your beds first. Your seed order list builds automatically from your planting plan.
                    </Text>
                    <ActionButton
                        label="Back to Plan"
                        icon="arrow-left"
                        onPress={() => navigation.goBack()}
                    />
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={styles.listContent}
                    showsVerticalScrollIndicator={false}
                    style={Platform.OS === 'web' ? { overflowY: 'scroll' } : undefined}
                >
                    <NeedSoonBanner urgentItems={urgentItems} />

                    <Text style={styles.sectionHint}>
                        Crops grouped by purchase month with planting-day breakdowns and per-bed splits.
                    </Text>

                    {waves.map((wave, waveIdx) => (
                        <View key={wave.isoKey} style={styles.waveBlock}>
                            <WaveHeader
                                label={wave.monthLabel}
                                waveNum={waveIdx + 1}
                                itemCount={wave.items.length}
                            />
                            <View style={styles.waveGrid}>
                                {wave.items.map(item => (
                                    <SeedCard
                                        key={item.cropId}
                                        item={item}
                                        precomputedVendors={precomputedVendors}
                                    />
                                ))}
                            </View>
                        </View>
                    ))}

                    <View style={{ height: 100 }} />
                </ScrollView>
            )}
        </View>
    );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...Platform.select({ web: { maxHeight: '100dvh', overflow: 'hidden' } }),
    },
    headerBand: {
        backgroundColor: Colors.deepForest,
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.sm,
        paddingBottom: Spacing.md,
        gap: 2,
    },
    stepLabel: { ...TypeScale.eyebrow, fontSize: 10, color: Colors.warmTan },
    heading: { fontFamily: FontFamily.display, fontSize: 26, lineHeight: 32, color: Colors.cream },
    copyBtn: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        backgroundColor: 'rgba(245,245,220,0.16)', borderRadius: Radius.full,
        paddingVertical: 7, paddingHorizontal: 13, borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.28)',
    },
    copyBtnDone: { backgroundColor: 'rgba(245,245,220,0.28)' },
    copyBtnText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.cream },

    summaryBar: {
        flexDirection: 'row',
        backgroundColor: Colors.inset,
        paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
        borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
        gap: 6,
    },
    summaryBarNarrow: {
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 10,
    },
    summaryChip: { flex: 1, alignItems: 'center', gap: 2 },
    summaryChipNarrow: { flex: undefined, width: '48%' },
    summaryChipNum: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    summaryChipLabel: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 10,
        color: Colors.textSecondary,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },

    loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
    loadingText: { fontFamily: FontFamily.sansMedium, fontSize: 14, color: Colors.textSecondary },

    emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
    emptyIconWrap: {
        width: 58, height: 58, borderRadius: 29,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: Colors.borderDecorative,
    },
    emptyTitle: { fontFamily: FontFamily.display, fontSize: 24, color: Colors.primaryGreen },
    emptyBody: { fontFamily: FontFamily.sansRegular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center', lineHeight: 21, maxWidth: 380 },

    listContent: { padding: Spacing.lg, gap: Spacing.md },
    sectionHint: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, marginBottom: 4, lineHeight: 18 },

    // ── Need Soon Banner ──────────────────────────────────────────────────────
    urgentBanner: {
        backgroundColor: Colors.warningBg, borderRadius: Radius.md, padding: Spacing.md,
        borderWidth: 1, borderColor: 'rgba(138,75,0,0.35)', gap: 4, marginBottom: 4,
    },
    urgentTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    urgentTitle: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.warningText },
    urgentBody: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textPrimary, lineHeight: 18, fontVariant: ['tabular-nums'] },

    // ── Wave Grouping ─────────────────────────────────────────────────────────
    waveBlock: { gap: Spacing.xs },
    waveHeader: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm,
        paddingVertical: 11, paddingHorizontal: Spacing.md,
    },
    waveGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        marginTop: 4,
    },
    waveHeaderLeft: { gap: 1 },
    waveNum: { ...TypeScale.eyebrow, fontSize: 9, color: Colors.warmTan },
    waveLabel: { fontFamily: FontFamily.display, fontSize: 19, lineHeight: 24, color: Colors.cream },
    waveCount: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.textInverseMuted, fontVariant: ['tabular-nums'] },

    // ── Seed Card ──────────────────────────────────────────────────────────────
    seedCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        padding: 12,
        flex: 1,
        minWidth: 230,
        maxWidth: 340,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    seedCardUrgent: { borderColor: Colors.warningText, backgroundColor: Colors.warningBg },

    cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
    cardImage: { width: 42, height: 42, borderRadius: Radius.sm, backgroundColor: Colors.inset },
    cardImgPlaceholder: {
        width: 42, height: 42, borderRadius: Radius.sm,
        backgroundColor: Colors.inset, alignItems: 'center', justifyContent: 'center',
    },
    cardEmoji: { fontSize: 22 },
    cardHeaderInfo: { flex: 1, justifyContent: 'center' },
    cardName: { fontFamily: FontFamily.sansBold, fontSize: 16, color: Colors.primaryGreen },
    cardVariety: { fontFamily: FontFamily.sansRegular, fontSize: 11, color: Colors.textSecondary },

    cardBody: { gap: 6 },
    cardSectionTitle: { ...TypeScale.eyebrow, fontSize: 9, color: Colors.textSecondary, marginTop: 4 },

    cardBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
    cardOzBadge: {
        flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primaryGreen,
        paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.sm,
    },
    cardOzText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.cream, fontVariant: ['tabular-nums'] },
    cardTpText: { fontFamily: FontFamily.sansSemiBold, fontSize: 10, color: Colors.textInverseMuted },

    cardPacketBadge: {
        flexDirection: 'row', alignItems: 'center', gap: 4,
        backgroundColor: Colors.warningBg, paddingHorizontal: 8, paddingVertical: 4,
        borderRadius: Radius.sm, borderWidth: 1, borderColor: 'rgba(138,75,0,0.28)',
    },
    cardPacketText: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.warningText, fontVariant: ['tabular-nums'] },

    cardDeadlineRow: { marginTop: 4, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: Colors.inset, borderRadius: Radius.sm, gap: 2 },
    cardDateInline: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    cardDateText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    cardDateUrgent: { color: Colors.accentText },

    cardBreakdownWrapper: { marginTop: 6, borderTopWidth: 1, borderTopColor: Colors.borderDecorative, paddingTop: 8 },
    cardBreakdownRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, gap: 6 },
    cardBreakdownDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: Colors.primaryGreen, opacity: 0.65 },
    cardBreakdownText: { flex: 1, fontFamily: FontFamily.sansRegular, fontSize: 11, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    cardBreakdownVal: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.accentText, fontVariant: ['tabular-nums'] },

    // ─── Find Vendor dropdown ────────────────────────────────────────────────
    vendorDropdownToggle: {
        marginTop: 10,
        paddingVertical: 9,
        paddingHorizontal: 10,
        borderRadius: Radius.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        backgroundColor: Colors.selectedBg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 40,
    },
    vendorDropdownToggleText: {
        flex: 1,
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    vendorDropdownList: {
        marginTop: 6,
        borderRadius: Radius.sm,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        backgroundColor: Colors.surface,
    },
    vendorDropdownHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 5,
        paddingHorizontal: 10,
        backgroundColor: Colors.primaryGreen,
        gap: 8,
    },
    vendorColHdrCarries: { width: 46, fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.textInverseMuted, letterSpacing: 0.4, textAlign: 'center' },
    vendorColHdrName: { flex: 1, fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.textInverseMuted, letterSpacing: 0.4 },
    vendorColHdrDist: { fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.textInverseMuted, letterSpacing: 0.4, width: 44, textAlign: 'right' },
    vendorDropdownRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 9,
        paddingHorizontal: 10,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: 8,
    },
    vendorDropdownRowLocal: { backgroundColor: Colors.selectedBg },
    vendorCarriesBadge: {
        width: 38,
        paddingVertical: 3,
        borderRadius: 4,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    vendorCarriesBadgeYes: { backgroundColor: Colors.successBg },
    vendorCarriesBadgeNo: { backgroundColor: Colors.inset },
    vendorCarriesBadgeText: { fontFamily: FontFamily.sansBold, fontSize: 9, letterSpacing: 0.5 },
    vendorCarriesTextYes: { color: Colors.successText },
    vendorCarriesTextNo:  { color: Colors.textSecondary },
    vendorNameWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, overflow: 'hidden' },
    vendorDropdownName: { fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.textPrimary, flexShrink: 1 },
    vendorDropdownNameLocal: { color: Colors.primaryGreen, fontFamily: FontFamily.sansBold },
    vendorLocalPill: { backgroundColor: Colors.primaryGreen, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, flexShrink: 0 },
    vendorLocalPillText: { fontFamily: FontFamily.sansBold, fontSize: 8, color: Colors.cream, letterSpacing: 0.4 },
    vendorDropdownDist: { fontFamily: FontFamily.sansSemiBold, fontSize: 11, color: Colors.textSecondary, width: 44, textAlign: 'right', flexShrink: 0, fontVariant: ['tabular-nums'] },
    vendorCarriesDisclaimer: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 10,
        color: Colors.textSecondary,
        fontStyle: 'italic',
        textAlign: 'center',
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative,
    },
});

// ─── Seed Savant Styles ───────────────────────────────────────────────────────
const savantStyles = StyleSheet.create({
    // FAB
    fab: {
        position: 'absolute', bottom: 20, left: 16, right: 16,
        flexDirection: 'row', alignItems: 'center', gap: 12,
        backgroundColor: '#1A3A0F',
        borderRadius: Radius.lg, paddingVertical: 14, paddingHorizontal: 18,
        shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3, shadowRadius: 10, elevation: 8,
    },
    fabEmoji: { fontSize: 22 },
    fabTitle: { fontSize: 14, fontWeight: '800', color: '#fff' },
    fabSub: { fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 1 },
    fabArrow: { marginLeft: 'auto', fontSize: 22, color: 'rgba(255,255,255,0.5)', fontWeight: '300' },

    // Modal
    overlay: {
        flex: 1, backgroundColor: 'rgba(0,0,0,0.55)',
        justifyContent: 'flex-end',
    },
    sheet: {
        backgroundColor: '#FAFAF7', borderTopLeftRadius: 24, borderTopRightRadius: 24,
        maxHeight: '90%', minHeight: 360,
        ...Platform.select({ web: { maxHeight: '88dvh' } }),
    },
    sheetHeader: {
        flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between',
        padding: 20, paddingBottom: 12,
        borderBottomWidth: 1, borderBottomColor: 'rgba(45,79,30,0.08)',
    },
    sheetTitle: { fontSize: 20, fontWeight: '900', color: Colors.primaryGreen },
    sheetSubtitle: { fontSize: 12, color: Colors.mutedText, marginTop: 2 },
    closeBtn: {
        width: 32, height: 32, borderRadius: 16,
        backgroundColor: 'rgba(0,0,0,0.07)',
        alignItems: 'center', justifyContent: 'center',
    },
    closeBtnText: { fontSize: 14, color: Colors.mutedText, fontWeight: '700' },

    // Idle state
    idleWrap: { padding: 24, alignItems: 'center', gap: 10 },
    idleEmoji: { fontSize: 40, marginBottom: 4 },
    idleTitle: { fontSize: 17, fontWeight: '800', color: Colors.primaryGreen, textAlign: 'center' },
    idleBody: { fontSize: 13, color: Colors.mutedText, textAlign: 'center', lineHeight: 19 },
    scanBtn: {
        backgroundColor: Colors.primaryGreen, borderRadius: Radius.full,
        paddingVertical: 14, paddingHorizontal: 32, marginTop: 8,
    },
    scanBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
    idleDisclaimer: { fontSize: 10, color: Colors.mutedText, textAlign: 'center', fontStyle: 'italic', marginTop: 4 },

    // Scanning
    scanningWrap: { padding: 40, alignItems: 'center', gap: 16 },
    scanningTitle: { fontSize: 17, fontWeight: '800', color: Colors.primaryGreen },
    scanningBody: { fontSize: 13, color: Colors.mutedText, textAlign: 'center' },

    // Results scroll
    resultsScroll: { flex: 1 },
    resultsContent: { padding: 16, paddingBottom: 40, gap: 12 },

    // Tab bar
    tabBar: {
        flexDirection: 'row', backgroundColor: 'rgba(45,79,30,0.07)',
        borderRadius: Radius.full, padding: 3, marginBottom: 4,
    },
    tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.full },
    tabActive: { backgroundColor: Colors.primaryGreen },
    tabText: { fontSize: 13, fontWeight: '700', color: Colors.mutedText },
    tabTextActive: { color: '#fff' },

    // Cart tab
    cartTab: { gap: 10 },
    savingsBanner: {
        flexDirection: 'row', alignItems: 'center', gap: 10,
        backgroundColor: '#ECFDF5', borderRadius: Radius.md,
        padding: 12, borderWidth: 1, borderColor: '#6EE7B7',
    },
    savingsEmoji: { fontSize: 24 },
    savingsTitle: { fontSize: 14, fontWeight: '800', color: '#065F46' },
    savingsBody: { fontSize: 11, color: '#047857', marginTop: 1 },
    sectionLabel: {
        fontSize: 9, fontWeight: '800', color: Colors.mutedText,
        letterSpacing: 1.4, marginTop: 4,
    },
    cartLabel: { fontSize: 13, fontWeight: '700', color: Colors.primaryGreen },
    cartCard: {
        borderWidth: 1.5, borderRadius: Radius.md,
        padding: 12, gap: 10,
    },
    cartCardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cartVendorEmoji: { fontSize: 20 },
    cartVendorLabel: { fontSize: 14, fontWeight: '800' },
    cartItemCount: { fontSize: 11, color: Colors.mutedText, marginTop: 1 },
    cartTotals: { marginLeft: 'auto', alignItems: 'flex-end' },
    cartFreeShip: { fontSize: 10, fontWeight: '700', color: '#16A34A', backgroundColor: '#DCFCE7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    cartShipCost: { fontSize: 10, color: Colors.mutedText },
    cartTotal: { fontSize: 18, fontWeight: '900', marginTop: 2 },
    cartBtn: {
        borderRadius: Radius.sm, paddingVertical: 10, alignItems: 'center',
    },
    cartBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
    grandTotalRow: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.07)',
    },
    grandTotalLabel: { fontSize: 12, color: Colors.mutedText, fontWeight: '600' },
    grandTotalValue: { fontSize: 22, fontWeight: '900', color: Colors.primaryGreen },
    rescanBtn: {
        alignSelf: 'center', marginTop: 8, paddingVertical: 8, paddingHorizontal: 20,
        borderRadius: Radius.full, borderWidth: 1.5, borderColor: 'rgba(45,79,30,0.2)',
    },
    rescanBtnText: { fontSize: 12, fontWeight: '700', color: Colors.mutedText },

    // Prices tab
    pricesTab: { gap: 16 },
    priceItem: {
        backgroundColor: '#fff', borderRadius: Radius.md, padding: 12,
        borderWidth: 1, borderColor: 'rgba(45,79,30,0.09)', gap: 6,
    },
    priceItemName: { fontSize: 14, fontWeight: '800', color: Colors.primaryGreen, marginBottom: 4 },
    vendorRow: {
        flexDirection: 'row', alignItems: 'center', gap: 10,
        borderLeftWidth: 3, paddingLeft: 8,
    },
    vendorEmoji: { fontSize: 14 },
    vendorInfo: { flex: 1 },
    vendorName: { fontSize: 12, fontWeight: '700', color: Colors.primaryGreen },
    vendorUnit: { fontSize: 10, color: Colors.mutedText },
    vendorPrice: { fontSize: 15, fontWeight: '900' },
    vendorOos: { fontSize: 11, color: '#9CA3AF', fontStyle: 'italic' },
});
