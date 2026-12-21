import CropPhoto from '../components/ui/CropPhoto';
import { Inspector } from '../components/ui/Spatial';
import { Link, e } from '../components/ui/Entry';
import { m } from '../components/ui/Market';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
/**
 * BedMapScreen — Visual Field Map
 * ════════════════════════════════
 * Full-screen farm overview with:
 *   • 8 beds rendered as realistic color-coded rectangles
 *   • 2-tap crop assignment: tap a crop in the tray → tap a bed to plant
 *   • Live succession state passed back to BedWorkspaceScreen
 *   • HTML5 drag-and-drop on web (progressive enhancement)
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput,
    Animated, Platform, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { PlanColors as Colors, Typography, FontFamily, TypeScale, Spacing, Radius, Elevation, NATIVE_DRIVER } from '../theme';
import { BotanicalIcon } from '../components/ui';
import { getCropsForWindow } from '../services/database';
import { loadRotationHistory, loadBlockBeds, saveBlockBeds, saveBedSuccessions, loadBlocks, loadSavedPlan, loadFarmPlans } from '../services/persistence';
import { getSuccessionCandidatesRanked } from '../services/successionEngine';
import { resolveCropId } from '../services/cropCatalog';
import BedNoteModal from '../components/BedNoteModal';
import HomeLogoButton from '../components/HomeLogoButton';

const HEADER_H = 130; // approx header + status bar height in px
const TRAY_H = 160; // approximate crop palette tray height

// ─── Crop color palette (same as BedWorkspaceScreen) ─────────────────────────
// 24 visually-distinct colors — no two crops in this DB will share a color
const CROP_COLORS = [
    { bg: Colors.successBg, text: Colors.successText },   // 0  deep green
    { bg: Colors.warningBg, text: Colors.warningText },   // 1  warm yellow
    { bg: Colors.accentSoft, text: Colors.accentText },   // 2  salmon
    { bg: Colors.infoBg, text: Colors.infoText },         // 3  teal
    { bg: Colors.inset, text: Colors.accentText },        // 4  taupe
    { bg: Colors.dangerBg, text: Colors.dangerText },     // 5  rose
    { bg: Colors.selectedBg, text: Colors.primaryGreen }, // 6  lime green
    { bg: Colors.warningBg, text: Colors.carrotFamily },  // 7  amber
    { bg: Colors.infoBg, text: Colors.direct },           // 8  sky blue
    { bg: Colors.infoBg, text: Colors.buy },              // 9  lavender
    { bg: Colors.selectedBg, text: Colors.aster },        // 10 chartreuse
    { bg: Colors.successBg, text: Colors.legume },        // 11 mint
    { bg: Colors.accentSoft, text: Colors.harvest },      // 12 peach
    { bg: Colors.inset, text: Colors.infoText },          // 13 silver
    { bg: Colors.dangerBg, text: Colors.nightshade },     // 14 blush
    { bg: Colors.warningBg, text: Colors.sun },           // 15 tan
    { bg: Colors.successBg, text: Colors.indoors },       // 16 sage
    { bg: Colors.hudRaised, text: Colors.hudActive },     // 17 seafoam
    { bg: Colors.accentSoft, text: Colors.nightshade },   // 18 coral
    { bg: Colors.dangerBg, text: Colors.amaranth },       // 19 purple
    { bg: Colors.selectedBg, text: Colors.cucurbit },     // 20 forest
    { bg: Colors.warningBg, text: Colors.transplant },    // 21 lemon
    { bg: Colors.infoBg, text: Colors.infoText },         // 22 periwinkle
    { bg: Colors.dangerBg, text: Colors.dangerText },     // 23 mauve
];

function cropColor(cropId) {
    if (!cropId) return CROP_COLORS[0];
    let h = 0;
    const s = String(cropId);
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff;
    return CROP_COLORS[h % CROP_COLORS.length];
}

// ─── Bed rectangle ─────────────────────────────────────────────────────────────
const BedTile = ({ bedNum, successions, selected, pendingCrop, lastSeason, onPress, onLongPress, onDrop, isPhone }) => {
    const primary = successions?.[0];
    const color = primary ? cropColor(primary.crop_id) : null;
    const isPending = selected;
    const hasCrops = successions.length > 0;

    // Web-only drag events via Platform.select
    const webProps = Platform.OS === 'web' ? {
        onDragOver: (e) => { e.preventDefault(); },
        onDrop: (e) => { e.preventDefault(); const id = e.dataTransfer.getData('cropId'); onDrop?.(bedNum, id); },
    } : {};

    // Compute remaining frost-free days (from last succession's end_date)
    const lastSucc = successions[successions.length - 1];
    const frostFreeRemaining = lastSucc?.end_date
        ? Math.max(0, Math.round((new Date(lastSucc.end_date) - new Date()) / 86400000))
        : null;

    const pendingHint = (isPhone || Platform.OS !== 'web') ? 'Tap to plant' : 'Drop here';

    return (
        <TouchableOpacity
            accessibilityRole="button" accessibilityLabel={"Bed "+bedNum}
            style={[
                styles.bedTile,
                isPhone && styles.bedTilePhone,
                color && { backgroundColor: Colors.surface, borderColor: Colors.borderControl },
                isPending && styles.bedTilePending,
            ]}
            onPress={() => onPress(bedNum)}
            onLongPress={() => onLongPress?.(bedNum)}
            delayLongPress={700}
            activeOpacity={0.75}
            {...webProps}
        >
            {/* Bed number + remaining days (reserve right padding for explicit note/clear icon buttons) */}
            <View style={[styles.bedTileHeader, { paddingRight: hasCrops ? 96 : 44 }]}>
                <Text style={[styles.bedTileNum, color && { color: color.text }]} numberOfLines={1}>Bed {bedNum}</Text>
                {frostFreeRemaining !== null && (
                    <Text style={[styles.bedTileRemaining, frostFreeRemaining < 30 && styles.bedTileRemainingLow]}>
                        {frostFreeRemaining}d
                    </Text>
                )}
            </View>
            {/* All succession crops as stacked chips */}
            {hasCrops ? (
                <View style={styles.bedTileChips}>
                    {successions.map((s, idx) => {
                        const c2 = cropColor(s.crop_id);
                        return (
                            <View key={idx} style={[styles.bedChip, { backgroundColor: c2.bg }]}>
                                <Text style={[styles.bedChipName, { color: c2.text }]} numberOfLines={1}>
                                    {s.crop_name}
                                </Text>
                                {s.dtm ? (
                                    <Text style={[styles.bedChipMeta, { color: Colors.textPrimary }]}>
                                        {s.dtm}d{s.variety ? ' · '+s.variety : ''}
                                    </Text>
                                ) : null}
                            </View>
                        );
                    })}
                </View>
            ) : (
                <View style={styles.bedTileEmptyBlock}>
                    <Text style={styles.bedTileEmpty}>{isPending ? pendingHint : 'Empty'}</Text>
                    {lastSeason && !isPending && (
                        <Text style={styles.bedTileLastSeason}>Last: {lastSeason.crop_name}</Text>
                    )}
                </View>
            )}
        </TouchableOpacity>
    );
};

// ─── Crop palette card ────────────────────────────────────────────────────────
const CropCard = ({ crop, selected, onPress, onDragStart }) => {
    const color = cropColor(crop.id);

    const webProps = Platform.OS === 'web' ? {
        draggable: 'true',
        onDragStart: (e) => { e.dataTransfer.setData('cropId', crop.id); onDragStart?.(crop); },
    } : {};

    return (
        <TouchableOpacity
            accessibilityRole="button" accessibilityLabel={crop.name} accessibilityState={{ selected }}
            style={[
                styles.cropCard,
                { backgroundColor: color.bg, borderColor: color.text },
                selected && styles.cropCardSelected,
            ]}
            onPress={() => onPress(crop)}
            activeOpacity={0.78}
            {...webProps}
        >
            <CropPhoto cropId={crop.id} size={46} />
            <Text style={[styles.cropCardName, { color: color.text }]} numberOfLines={2}>{crop.name}</Text>
            <Text style={[styles.cropCardDtm, { color: color.text }]}>{crop.dtm}d</Text>
        </TouchableOpacity>
    );
};


// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function BedMapScreen({ navigation, route }) {
    const {
        farmProfile: routeFarmProfile,
        frostFreeDays: routeFrostFreeDays,
        selectedCropIds = [],
        planId: routePlanId = null,
        block: routeBlock = null,
        blockId: routeBlockId = null,
    } = route?.params ?? {};

    const requestedBlockId = routeBlockId ?? routeBlock?.id ?? null;
    const [resolvedWorkspace] = useState(() => {
        if (requestedBlockId) {
            const match = loadBlocks().find(b => b.id === requestedBlockId && (!routePlanId || !b.planId || b.planId === routePlanId)) ?? null;
            if (!match) {
                return { missingBlock: true, block: null, planId: routePlanId, initialSuccessions: {}, hydrated: false };
            }
            const hasParamSuccessions = Boolean(
                route?.params &&
                Object.prototype.hasOwnProperty.call(route.params, 'bedSuccessions') &&
                route.params.bedSuccessions &&
                typeof route.params.bedSuccessions === 'object'
            );
            let initial = {};
            if (hasParamSuccessions) {
                initial = route.params.bedSuccessions;
            } else {
                const stored = loadBlockBeds(match.id) || {};
                for (const [k, v] of Object.entries(stored)) {
                    initial[k] = Array.isArray(v) ? v : (v?.successions ?? []);
                }
            }
            return { missingBlock: false, block: match, planId: routePlanId ?? match.planId ?? null, initialSuccessions: initial, hydrated: true };
        }
        const hasParamSuccessions = Boolean(
            route?.params &&
            Object.prototype.hasOwnProperty.call(route.params, 'bedSuccessions') &&
            route.params.bedSuccessions &&
            typeof route.params.bedSuccessions === 'object'
        );
        const saved = loadSavedPlan();
        const initial = hasParamSuccessions ? route.params.bedSuccessions : (saved?.bedSuccessions ?? {});
        return { missingBlock: false, block: null, planId: routePlanId ?? saved?.planId ?? null, initialSuccessions: initial, hydrated: true };
    });

    const missingBlock = resolvedWorkspace.missingBlock;
    const hydrated = resolvedWorkspace.hydrated;
    const block = resolvedWorkspace.block;
    const planId = resolvedWorkspace.planId;
    const farmProfile = routeFarmProfile
        ?? (planId ? loadFarmPlans().find(p => p.id === planId)?.farmProfile : null)
        ?? loadSavedPlan()?.farmProfile
        ?? null;
    const frostFreeDays = routeFrostFreeDays ?? farmProfile?.frost_free_days ?? 170;

    // Persist durably to block-bed storage (preserving shelterType) or 8-bed workspace storage
    const persistBedMap = useCallback((nextSuccessions) => {
        if (!hydrated || missingBlock) return;
        if (requestedBlockId) {
            if (!block?.id) return;
            const existing = loadBlockBeds(block.id) || {};
            const blockFormat = {};
            const allBedKeys = new Set([...Object.keys(existing), ...Object.keys(nextSuccessions || {})]);
            for (const bedKey of allBedKeys) {
                const prevBed = existing[bedKey];
                const shelterType = (prevBed && !Array.isArray(prevBed) && prevBed.shelterType) ? prevBed.shelterType : 'none';
                const succs = Object.prototype.hasOwnProperty.call(nextSuccessions || {}, bedKey)
                    ? (nextSuccessions[bedKey] ?? [])
                    : (Array.isArray(prevBed) ? prevBed : (prevBed?.successions ?? []));
                blockFormat[bedKey] = { successions: succs, shelterType };
            }
            saveBlockBeds(block.id, blockFormat);
        } else {
            saveBedSuccessions(nextSuccessions ?? {});
        }
    }, [hydrated, missingBlock, requestedBlockId, block?.id]);

    const [noteBed, setNoteBed] = useState(null); // null = modal closed

    const safe = useSafeAreaInsets();
    const { width:winW } = useWindowDimensions();
    const isPhone = winW < 600;
    const compact = winW < 900;
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [query, setQuery] = useState('');

    const [bedSuccessions, setBedSuccessions] = useState(resolvedWorkspace.initialSuccessions);
    const [availableCrops, setAvailableCrops] = useState([]);
    const [selectedCrop, setSelectedCrop] = useState(null); // crop selected from tray
    const [loadingCrops, setLoadingCrops] = useState(true);
    const [plantingBed, setPlantingBed] = useState(null);  // bed currently animating plant
    const [statusMsg, setStatusMsg] = useState('Tap a crop, then tap a bed to assign it');
    const [hasChanges, setHasChanges] = useState(false);
    const [rotationHistory, setRotationHistory] = useState({});

    useEffect(() => {
        loadCrops();
        const history = loadRotationHistory();
        // Get the most recent season
        const years = Object.keys(history).sort();
        if (years.length > 0) {
            setRotationHistory(history[years[years.length - 1]] ?? {});
        }
    }, []);

    const loadCrops = async () => {
        try {
            const allCrops = await getCropsForWindow(200, ['cool', 'warm'], ['Cover Crop']);
            // Filter to Phase 2 selections — makes the Map tab palette match what user chose.
            // If user skipped Phase 2 (no selections), fall back to showing all crops.
            const filtered = selectedCropIds.length > 0
                ? allCrops.filter(c => selectedCropIds.includes(c.id))
                : allCrops;
            setAvailableCrops(filtered);
        } catch (e) {
            console.error('[BedMap] loadCrops:', e);
        } finally {
            setLoadingCrops(false);
        }
    };

    const flashStatus = setStatusMsg;

    const handleSelectCrop = useCallback((crop) => {
        setSelectedCrop(prev => prev?.id === crop.id ? null : crop);
        setPaletteOpen(false);
        flashStatus('Tap a bed to plant. Choose Done to stop.');
    }, []);
    const handleBedPress = useCallback(async (bedNum, cropOverride = null) => {
        const cropToPlant = cropOverride ?? selectedCrop;
        if (!cropToPlant) {
            flashStatus('Tap a crop card first, then tap a bed');
            return;
        }

        setPlantingBed(bedNum);

        const currentSuccessions = bedSuccessions[bedNum] ?? [];

        // Same crop CAN appear multiple times in a bed (e.g. radish succession rounds)
        // Rotation enforcement happens cross-season via saveSeasonSnapshot

        try {
            // Get a dated succession candidate for the EXACT requested crop ID
            const candidates = await getSuccessionCandidatesRanked(
                { successions: currentSuccessions },
                farmProfile ?? { frost_free_days: frostFreeDays },
                { maxResults: 20, forceIncludeCropId: cropToPlant.id }
            );

            // STRICT exact crop match — NEVER substitute candidates[0] for a missing/ineligible crop
            const targetId = resolveCropId(cropToPlant.id);
            const best = candidates.find(c => resolveCropId(c.crop?.id) === targetId);

            if (!best || !best.fits) {
                flashStatus(`${cropToPlant.name} doesn't fit — not enough days left in Bed ${bedNum}`);
                setPlantingBed(null);
                return;
            }

            const newSlot = {
                crop_id: best.crop.id,
                crop_name: best.crop.name,
                variety: best.crop.variety,
                emoji: best.crop.emoji,
                dtm: best.crop.dtm,
                harvest_window_days: best.crop.harvest_window_days,
                feed_class: best.crop.feed_class,
                category: best.crop.category,
                start_date: best.start_date,
                end_date: best.end_date,
                succession_slot: currentSuccessions.length + 1,
            };

            const nextState = {
                ...bedSuccessions,
                [bedNum]: [...(bedSuccessions[bedNum] ?? []), newSlot],
            };
            setBedSuccessions(nextState);
            persistBedMap(nextState);
            setHasChanges(true);
            flashStatus(`${cropToPlant.name} planted in Bed ${bedNum} — tap more beds or Done`);

        } catch (err) {
            console.error('[BedMap] plant error:', err);
            flashStatus('Plant failed — try again');
        } finally {
            setPlantingBed(null);
        }
    }, [selectedCrop, bedSuccessions, farmProfile, frostFreeDays, persistBedMap]);

    // Web HTML5 drop handler — passes crop directly to avoid stale state closure
    const handleDrop = useCallback(async (bedNum, cropId) => {
        const canonicalId = resolveCropId(cropId);
        const crop = availableCrops.find(c => resolveCropId(c.id) === canonicalId);
        if (crop) {
            setSelectedCrop(crop);
            await handleBedPress(bedNum, crop);
        }
    }, [availableCrops, handleBedPress]);

    const handleSaveAndBack = useCallback(() => {
        if (hydrated && !missingBlock && hasChanges) {
            persistBedMap(bedSuccessions);
        }
        if (block?.id && navigation.canGoBack()) {
            navigation.goBack();
            return;
        }
        navigation.navigate('FarmDesigner', {
            farmProfile,
            planId,
            bedSuccessions,
        });
    }, [hydrated, missingBlock, hasChanges, bedSuccessions, farmProfile, planId, block?.id, navigation, persistBedMap]);

    const handleClearBed = useCallback((bedNum) => {
        const nextState = { ...bedSuccessions, [bedNum]: [] };
        setBedSuccessions(nextState);
        persistBedMap(nextState);
        setHasChanges(true);
        flashStatus(`Bed ${bedNum} cleared`);
    }, [bedSuccessions, persistBedMap]);

    if (missingBlock) {
        return (
            <View style={[m.page, { paddingTop: safe.top + 24, paddingBottom: safe.bottom + 24, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center' }]}>
                <View style={[e.sheet, { maxWidth: 440, width: '100%', gap: 12 }]}>
                    <BotanicalIcon name="alert-circle" size={28} color={Colors.warningText} />
                    <Text style={e.title}>Block not found</Text>
                    <Text style={e.body}>This block may have been deleted or belongs to a different device. No saved plantings were modified.</Text>
                    <Link label="Back to Farm Layout" icon="arrow-left" onPress={() => navigation.navigate(planId ? 'FarmDesigner' : 'FarmPlanList', planId ? { planId, farmProfile } : undefined)} />
                </View>
            </View>
        );
    }

    const beds = Array.from({ length: Number(block?.bedCount) || 8 }, (_, i) => i + 1);
    const palette = <>
        <TextInput style={e.field} accessibilityLabel="Search crops" placeholder="Search crops" placeholderTextColor={Colors.textMuted}
            value={query} onChangeText={setQuery} />
        {loadingCrops && <ActivityIndicator color={Colors.primaryGreen} />}
        <View style={styles.choices}>
            {availableCrops.filter(crop => [crop.name,crop.variety].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(crop =>
                <CropCard key={crop.id} crop={crop} selected={selectedCrop?.id === crop.id} onPress={handleSelectCrop} onDragStart={handleSelectCrop} />)}
        </View>
        {!loadingCrops && !availableCrops.length && <Text style={e.body}>No crops available for this window.</Text>}
    </>;
    return (
        <View style={[m.page,{paddingTop:safe.top,paddingBottom:safe.bottom,paddingLeft:safe.left,paddingRight:safe.right}]}>
            <View style={[m.toolbar,styles.top]}>
                <Link icon="arrow-left" iconOnly label="Save and return" onPress={handleSaveAndBack} />
                <View style={e.flex}>
                    <Text style={e.title}>Bed map</Text>
                    <Text style={e.caption}>{beds.length} beds · {block?.pathwayWidthFt ?? 4} ft paths</Text>
                </View>
                {compact && <Link label="Crops" icon="grid" onPress={() => setPaletteOpen(true)} />}
                <Link label="Save" onPress={handleSaveAndBack} />
            </View>
            <View style={styles.split}>
                {!compact && <ScrollView style={styles.palette} keyboardShouldPersistTaps="handled" contentContainerStyle={e.stack}>
                    <Text style={e.label}>Crop palette</Text>{palette}
                </ScrollView>}
                <View style={e.flex}>
                    <View style={e.row}>
                        <View style={e.flex}>
                            {selectedCrop && <Text style={e.label}>Planting · {selectedCrop.name}</Text>}
                            <Text accessibilityLiveRegion="polite" style={e.body}>{statusMsg}</Text>
                        </View>
                        {!!selectedCrop && <Link label="Done" icon="check" onPress={() => {setSelectedCrop(null);setStatusMsg('Select another crop to plant.');}} />}
                    </View>
                    <ScrollView contentContainerStyle={styles.mapContent}>
                <View style={styles.bedGrid}>
                    {beds.map(bedNum => (
                        <View key={bedNum} style={[styles.bedWrapper, isPhone && styles.bedWrapperPhone]}>
                            <BedTile
                                bedNum={bedNum}
                                successions={bedSuccessions[bedNum] ?? []}
                                selected={selectedCrop !== null}
                                pendingCrop={selectedCrop}
                                lastSeason={rotationHistory[bedNum]}
                                onPress={handleBedPress}
                                onLongPress={(n) => setNoteBed(n)}
                                onDrop={handleDrop}
                                isPhone={isPhone}
                            />
                            <View style={styles.bedActionsRow} pointerEvents="box-none">
                                <TouchableOpacity
                                    style={styles.noteBtn}
                                    onPress={() => setNoteBed(bedNum)}
                                    accessibilityLabel={`Add note for Bed ${bedNum}`}
                                >
                                    <BotanicalIcon name="edit-3" size={14} color={Colors.primaryGreen} />
                                </TouchableOpacity>
                                {(bedSuccessions[bedNum]?.length ?? 0) > 0 && (
                                    <TouchableOpacity
                                        style={styles.clearBtn}
                                        onPress={() => handleClearBed(bedNum)}
                                        accessibilityLabel={`Clear Bed ${bedNum}`}
                                    >
                                        <BotanicalIcon name="x" size={14} color={Colors.dangerText} />
                                    </TouchableOpacity>
                                )}
                            </View>
                            {plantingBed === bedNum && (
                                <View style={styles.plantingOverlay}>
                                    <ActivityIndicator color={Colors.primaryGreen} size="small" />
                                </View>
                            )}
                        </View>
                    ))}
                </View>
                    </ScrollView>
                </View>
            </View>
            {compact && paletteOpen && <Inspector title="Crop palette" close={() => setPaletteOpen(false)}>{palette}</Inspector>}
            {/* Bed Note Modal (long-press any bed tile) */}
            <BedNoteModal
                planId={planId}
                visible={noteBed !== null}
                bedNum={noteBed}
                onClose={() => setNoteBed(null)}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    top: { paddingHorizontal:12, backgroundColor:Colors.surface },
    split: { flex:1, flexDirection:'row', gap:16, padding:12, minHeight:0 },
    palette: { width:248, flexGrow:0, backgroundColor:Colors.surface, borderRadius:12, padding:12 },
    choices: { flexDirection:'row', flexWrap:'wrap', gap:8, paddingBottom:28 },
    mapContent: { paddingVertical:12 },
    bedGrid: {
        flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm,
        justifyContent: 'center',
    },

    bedWrapper: { position: 'relative', width: '48%' },
    bedWrapperPhone: { width: '100%' },

    bedTile: {
        width: '100%',
        minHeight: 96,
        backgroundColor: Colors.inset,
        borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderDecorative,
        padding: Spacing.sm, justifyContent: 'flex-start', gap: 4,
    },
    bedTilePhone: {
        minHeight: 88,
        paddingVertical: Spacing.sm + 2,
    },
    bedTilePending: {
        borderColor: Colors.primaryGreen, borderWidth: 2.5,
        borderStyle: 'dashed',
    },
    bedTileHeader: { minHeight:36, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, marginBottom: 2 },
    bedTileNum: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.textSecondary, letterSpacing: 0.4, fontVariant: ['tabular-nums'] },
    bedTileRemaining: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.primaryGreen, backgroundColor: Colors.selectedBg, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, fontVariant: ['tabular-nums'] },
    bedTileRemainingLow: { color: Colors.accentText, backgroundColor: Colors.accentSoft },
    bedTileChips: { flex: 1, gap: 3, justifyContent: 'flex-start' },
    bedChip: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, marginBottom: 1 },
    bedChipName: { fontFamily: FontFamily.sansBold, fontSize: 12, lineHeight: 14 },
    bedChipMeta: { fontFamily: FontFamily.sansMedium, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
    bedTileEmptyBlock: { flex: 1, justifyContent: 'center', gap: 2, paddingVertical: 4 },
    bedTileEmpty: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, fontStyle: 'italic' },
    bedTileLastSeason: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, fontStyle: 'italic' },
    bedTileCrop: { fontFamily: FontFamily.sansBold, fontSize: Typography.sm, lineHeight: 16 },
    bedTileMore: { fontSize: 12 },

    bedActionsRow: {
        position: 'absolute',
        top: 4,
        right: 4,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    noteBtn: {
        width: 44,
        height: 44,
        borderRadius: 18,
        backgroundColor: Colors.inset,
        alignItems: 'center',
        justifyContent: 'center',
    },
    clearBtn: {
        width: 44, height: 44, borderRadius: 18,
        backgroundColor: Colors.dangerBg, alignItems: 'center', justifyContent: 'center',
    },
    clearBtnText: { fontSize: 12, color: Colors.dangerText, fontFamily: FontFamily.sansBold },

    plantingOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: Colors.surface,
        alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md,
    },

    legend: { marginTop: Spacing.md, alignItems: 'center' },
    cropCard: {
        width: 108, minHeight: 112, borderRadius: Radius.sm,
        borderWidth: 1.5, padding: Spacing.xs,
        alignItems: 'center', justifyContent: 'center', gap: 2,
    },
    cropCardSelected: { borderWidth: 2.5, borderColor: Colors.primaryGreen },
    cropCardEmoji: { fontSize: 20 },
    cropCardImage: { width: 48, height: 44, borderRadius: 4, marginBottom: 1 },
    cropCardName: { fontFamily: FontFamily.sansBold, fontSize: 12, textAlign: 'center', lineHeight: 16 },
    cropCardDtm: { fontFamily: FontFamily.sansMedium, fontSize: 12, opacity: 0.85, fontVariant: ['tabular-nums'] },
});
