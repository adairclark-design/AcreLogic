import { photos, PhotoPanel } from '../components/ui/FieldPhoto';
import React, { useState, useCallback, useMemo } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, Text, StyleSheet, ScrollView, Platform, Clipboard, Alert, Linking, Share } from 'react-native';
import { PlanColors as Colors, PlanType as TypeScale } from '../theme';
import { ActionButton } from '../components/ui';
import { Workspace, Ledger, Expand, m } from '../components/ui/Market';
import { Link, e } from '../components/ui/Entry';
import { CropIdentity } from '../components/ui/PlanLayout';
import cropData from '../data/crops.json';
import GlobalNavBar from '../components/GlobalNavBar';
import { loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import { getSortedVendors, vendorCarriesCrop } from '../services/seedProcurementService';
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

function Vendors({ item, vendors }) {
    const [open, setOpen] = useState(false);
    const visit = vendor => {
        const url = vendor.searchBase + encodeURIComponent(item.name.trim());
        if (Platform.OS === 'web') window.open(url, '_blank', 'noopener,noreferrer');
        else Linking.openURL(url);
    };
    return <Expand title="Find vendor" open={open} toggle={() => setOpen(v => !v)}>
        {vendors.map(vendor => <Link key={vendor.id} icon="external-link" onPress={() => visit(vendor)}
            label={[vendor.name, vendor.isLocal && 'Local', vendor.distanceMiles != null && vendor.distanceMiles + ' mi',
                vendorCarriesCrop(vendor, item) && 'Likely stocked'].filter(Boolean).join(' · ')} />)}
    </Expand>;
}

export default function SeedOrderScreen({ navigation, route }) {
    const [manual, setManual] = useState(null);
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
            setManual(text);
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


    const handleExport = async () => {
        const message = formatOrderForCopy(waves, totalCrops, totalOzAll, trueTotalSeeds);
        if (Platform.OS !== 'web') {
            try { await Share.share({ message }); } catch { setManual(message); }
            return;
        }
        const url = URL.createObjectURL(new Blob([message], { type: 'text/plain;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'seed-order-' + today + '.txt';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
    };
    return <View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="SeedOrder" />
        <Workspace maxWidth={1200}>
            <View style={m.toolbar}>
                <Text style={[e.title, e.flex]} accessibilityRole="header">Seed order</Text>
                {!!totalCrops && <>
                    <Link icon="copy" label={copied ? 'Copied' : 'Copy'} onPress={handleCopy} />
                    <Link icon="download" label="Export" onPress={handleExport} />
                </>}
            </View>
            {loading ? <Text style={e.body}>Calculating seed requirements…</Text> : !totalCrops ?
                <View style={e.sheet}>
                    <Text style={e.label}>No seed data yet</Text>
                    <Text style={e.body}>Assign crops to beds to build a seed order.</Text>
                    <ActionButton label="Back to plan" variant="plan" onPress={() => navigation.goBack()} />
                </View> :
                <ScrollView contentContainerStyle={m.scroll}>
                    <PhotoPanel source={photos.pinch}>
                        <Text style={styles.summary}>{totalCrops} {totalCrops === 1 ? 'crop' : 'crops'} · About {formattedTrueTotal} seeds · {waves.length} order {waves.length === 1 ? 'wave' : 'waves'}</Text>
                        <Text style={e.body}>{seedList.filter(s => s.seedType === 'DS').length} DS / {seedList.filter(s => s.seedType !== 'DS').length} TP · Direct sow / transplant</Text>
                        {totalOzAll > 0 && <Text style={e.body}>{Math.round(totalOzAll * 10) / 10} oz ordered by weight</Text>}
                    </PhotoPanel>
                    {!!manual && <View style={e.sheet}><Text selectable style={e.body}>{manual}</Text><Link label="Close" onPress={() => setManual(null)} /></View>}
                    {!!urgentItems.length && <Text style={styles.alert}>Order soon · {urgentItems.map(item => item.name + ' by ' + fmtDate(item.earliestBuyDate)).join(' · ')}</Text>}
                    {waves.map((wave, i) => <View key={wave.isoKey} style={e.copy}>
                        <Text style={e.title}>{wave.monthLabel}</Text>
                        <Text style={e.caption}>Wave {i + 1} · {wave.items.length} {wave.items.length === 1 ? 'crop' : 'crops'}</Text>
                        <Ledger labels={['Crop', 'Requirement', 'Order size', 'Planting dates and beds']}
                            widths={['25%', '19%', '22%', '34%']} alignEnd={[1]} rows={wave.items}
                            rowKey={item => item.cropId} cells={item => [
                                <View style={e.copy}>
                                    <CropIdentity crop={{ cropId: item.cropId, cropName: item.name, variety: item.variety }} />
                                    <Text style={e.caption}>{item.seedType} · Order by {fmtDate(item.earliestBuyDate)}</Text>
                                </View>,
                                fmtReq(item),
                                <View style={e.copy}>
                                    <Text style={m.value}>{recommendPackets(item) || '—'}</Text>
                                    <Vendors item={item} vendors={precomputedVendors} />
                                </View>,
                                <View style={e.copy}>{[...item.plantingDays].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')).map((pd, n) =>
                                    <View key={n}>
                                        <Text style={e.label}>Sow {fmtDate(pd.date)} · {pd.blockName} · Bed {pd.bedNum}</Text>
                                        <Text style={e.body}>{fmtReq({ reqType: pd.req.type, totalOz: pd.req.val, totalSeeds: pd.req.val, cropId: item.cropId })}</Text>
                                    </View>)}</View>,
                            ]} />
                    </View>)}
                </ScrollView>}
        </Workspace>
    </View>;
}

const styles = StyleSheet.create({
    summary: { ...TypeScale.section, color: Colors.textPrimary },
    alert: { ...TypeScale.body, color: Colors.warningText, backgroundColor: Colors.warningBg, padding: 12, borderRadius: 8 },
});
