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
    View, Text, StyleSheet, TouchableOpacity, ScrollView,
    Animated, Platform, ActivityIndicator, useWindowDimensions, Image as RNImage,
} from 'react-native';
import { Colors, Typography, FontFamily, TypeScale, Spacing, Radius, Elevation, NATIVE_DRIVER } from '../theme';
import { BotanicalIcon } from '../components/ui';
import CROP_IMAGES from '../data/cropImages';
import { getCropsForWindow } from '../services/database';
import { loadRotationHistory, loadBlockBeds, saveBlockBeds, saveBedSuccessions } from '../services/persistence';
import { getSuccessionCandidatesRanked } from '../services/successionEngine';
import { resolveCropId } from '../services/cropCatalog';
import BedNoteModal from '../components/BedNoteModal';
import HomeLogoButton from '../components/HomeLogoButton';

const HEADER_H = 130; // approx header + status bar height in px
const TRAY_H = 160; // approximate crop palette tray height

// ─── Crop color palette (same as BedWorkspaceScreen) ─────────────────────────
// 24 visually-distinct colors — no two crops in this DB will share a color
const CROP_COLORS = [
    { bg: '#C8E6C9', text: '#1B5E20' }, // 0  deep green
    { bg: '#FFF9C4', text: '#F57F17' }, // 1  warm yellow
    { bg: '#FFCCBC', text: '#BF360C' }, // 2  salmon
    { bg: '#B2EBF2', text: '#006064' }, // 3  teal
    { bg: '#D7CCC8', text: '#4E342E' }, // 4  taupe
    { bg: '#F8BBD0', text: '#880E4F' }, // 5  rose
    { bg: '#DCEDC8', text: '#33691E' }, // 6  lime green
    { bg: '#FFE082', text: '#E65100' }, // 7  amber
    { bg: '#B3E5FC', text: '#01579B' }, // 8  sky blue
    { bg: '#E1BEE7', text: '#4A148C' }, // 9  lavender
    { bg: '#F0F4C3', text: '#827717' }, // 10 chartreuse (replaces duplicate salmon)
    { bg: '#C8F7C5', text: '#145A32' }, // 11 mint
    { bg: '#F5CBA7', text: '#784212' }, // 12 peach
    { bg: '#D5DBDB', text: '#2C3E50' }, // 13 silver
    { bg: '#FFDCE5', text: '#880E4F' }, // 14 blush
    { bg: '#E8D5C4', text: '#5D4037' }, // 15 tan
    { bg: '#C5E1A5', text: '#33691E' }, // 16 sage
    { bg: '#80CBC4', text: '#004D40' }, // 17 seafoam
    { bg: '#FFAB91', text: '#BF360C' }, // 18 coral
    { bg: '#CE93D8', text: '#4A148C' }, // 19 purple
    { bg: '#A5D6A7', text: '#1B5E20' }, // 20 forest
    { bg: '#FFF59D', text: '#F57F17' }, // 21 lemon
    { bg: '#90CAF9', text: '#0D47A1' }, // 22 periwinkle
    { bg: '#BCAAA4', text: '#3E2723' }, // 23 mauve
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

    const pendingHint = (isPhone || Platform.OS !== 'web') ? 'Tap to plant' : '⬇ Drop here';

    return (
        <TouchableOpacity
            style={[
                styles.bedTile,
                isPhone && styles.bedTilePhone,
                color && { backgroundColor: color.bg + '55', borderColor: color.text + '33' },
                isPending && styles.bedTilePending,
            ]}
            onPress={() => onPress(bedNum)}
            onLongPress={() => onLongPress?.(bedNum)}
            delayLongPress={700}
            activeOpacity={0.75}
            {...webProps}
        >
            {/* Bed number + remaining days (reserve right padding for explicit note/clear icon buttons) */}
            <View style={[styles.bedTileHeader, { paddingRight: hasCrops ? 78 : 40 }]}>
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
                                    <Text style={[styles.bedChipMeta, { color: c2.text + 'BB' }]}>
                                        {s.dtm}d · {s.variety ?? ''}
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
    const imgSrc = CROP_IMAGES[crop.id];

    const webProps = Platform.OS === 'web' ? {
        draggable: 'true',
        onDragStart: (e) => { e.dataTransfer.setData('cropId', crop.id); onDragStart?.(crop); },
    } : {};

    return (
        <TouchableOpacity
            style={[
                styles.cropCard,
                { backgroundColor: color.bg, borderColor: color.text + '60' },
                selected && styles.cropCardSelected,
            ]}
            onPress={() => onPress(crop)}
            activeOpacity={0.78}
            {...webProps}
        >
            {imgSrc
                ? <RNImage
                    source={imgSrc}
                    style={styles.cropCardImage}
                    resizeMode="cover"
                />
                : <Text style={styles.cropCardEmoji}>{crop.emoji ?? '🌱'}</Text>
            }
            <Text style={[styles.cropCardName, { color: color.text }]} numberOfLines={2}>{crop.name}</Text>
            <Text style={[styles.cropCardDtm, { color: color.text }]}>{crop.dtm}d</Text>
        </TouchableOpacity>
    );
};


// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function BedMapScreen({ navigation, route }) {
    const {
        farmProfile,
        bedSuccessions: initialSuccessions = {},
        frostFreeDays = 170,
        selectedCropIds = [],
        planId = null,
        block = null,
    } = route?.params ?? {};

    // Persist durably to block-bed storage (preserving shelterType) or 8-bed workspace storage
    const persistBedMap = useCallback((nextSuccessions) => {
        if (block?.id) {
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
    }, [block?.id]);

    const [noteBed, setNoteBed] = useState(null); // null = modal closed

    // Web scroll: inject a small CSS override that forces the React Navigation
    // screen wrapper (which has flex-shrink:0) to allow the page to scroll,
    // and fixes the tray using position:fixed viewport anchoring.
    const { width: winW, height: winH } = useWindowDimensions();
    const isPhone = winW < 600;
    const isLandscape = winW > winH && winH < 520;
    const [trayCollapsed, setTrayCollapsed] = useState(false);

    useEffect(() => {
        if (isLandscape) setTrayCollapsed(true);
    }, [isLandscape]);

    useEffect(() => {
        if (Platform.OS !== 'web') return;
        const style = document.createElement('style');
        style.id = 'bedmap-web-fix';
        style.textContent = `
            /* Fix tray to bottom via CSS (RNW doesn't support position:'fixed' as a JS style) */
            #bedmap-tray { position: fixed !important; bottom: 0 !important; left: 0 !important; right: 0 !important; }
        `;
        document.head.appendChild(style);
        return () => { const el = document.getElementById('bedmap-web-fix'); if (el) el.remove(); };
    }, []);

    const [bedSuccessions, setBedSuccessions] = useState(initialSuccessions);
    const [availableCrops, setAvailableCrops] = useState([]);
    const [selectedCrop, setSelectedCrop] = useState(null); // crop selected from tray
    const [loadingCrops, setLoadingCrops] = useState(true);
    const [plantingBed, setPlantingBed] = useState(null);  // bed currently animating plant
    const [statusMsg, setStatusMsg] = useState('Tap a crop, then tap a bed to assign it');
    const [hasChanges, setHasChanges] = useState(false);
    const [rotationHistory, setRotationHistory] = useState({});

    const trayAnim = useRef(new Animated.Value(200)).current;
    const statusOpacity = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        loadCrops();
        const history = loadRotationHistory();
        // Get the most recent season
        const years = Object.keys(history).sort();
        if (years.length > 0) {
            setRotationHistory(history[years[years.length - 1]] ?? {});
        }
        Animated.spring(trayAnim, {
            toValue: 0, tension: 55, friction: 11,
            useNativeDriver: NATIVE_DRIVER,
        }).start();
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

    const flashStatus = (msg) => {
        setStatusMsg(msg);
        Animated.sequence([
            Animated.timing(statusOpacity, { toValue: 1, duration: 0, useNativeDriver: NATIVE_DRIVER }),
            Animated.timing(statusOpacity, { toValue: 0.3, duration: 2000, useNativeDriver: NATIVE_DRIVER }),
            Animated.timing(statusOpacity, { toValue: 1, duration: 500, useNativeDriver: NATIVE_DRIVER }),
        ]).start();
    };

    const handleSelectCrop = useCallback((crop) => {
        setSelectedCrop(prev => prev?.id === crop.id ? null : crop);
        flashStatus(`"${crop.name}" selected — tap a bed to plant it`);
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
            flashStatus(`✓ ${cropToPlant.name} planted in Bed ${bedNum} — tap more beds or Done`);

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
        persistBedMap(bedSuccessions);
        if (block?.id && navigation.canGoBack()) {
            navigation.goBack();
            return;
        }
        navigation.navigate('FarmDesigner', {
            farmProfile,
            planId,
            bedSuccessions,
        });
    }, [bedSuccessions, farmProfile, planId, block?.id, navigation, persistBedMap]);

    const handleClearBed = useCallback((bedNum) => {
        const nextState = { ...bedSuccessions, [bedNum]: [] };
        setBedSuccessions(nextState);
        persistBedMap(nextState);
        setHasChanges(true);
        flashStatus(`Bed ${bedNum} cleared`);
    }, [bedSuccessions, persistBedMap]);

    const beds = Array.from({ length: 8 }, (_, i) => i + 1);

    return (
        <View style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity style={styles.backBtn} onPress={handleSaveAndBack}>
                    <BotanicalIcon name="chevron-left" size={24} color={Colors.cream} />
                </TouchableOpacity>
                <HomeLogoButton navigation={navigation} />
                <View style={styles.headerText}>
                    <Text style={styles.stepLabel}>FARM MAP</Text>
                    <Text style={styles.heading}>Visual Field Designer</Text>
                </View>
                {hasChanges && (
                    <TouchableOpacity style={styles.saveBtn} onPress={handleSaveAndBack}>
                        <Text style={styles.saveBtnText}>Save</Text>
                        <BotanicalIcon name="arrow-right" size={14} color={Colors.textInverse} />
                    </TouchableOpacity>
                )}
            </View>

            {/* Sticky multi-bed Tap-to-Plant banner */}
            {selectedCrop ? (
                <View style={styles.plantingBanner}>
                    <Text style={styles.plantingBannerText} numberOfLines={2}>
                        Planting: {selectedCrop.name} — Tap beds to assign
                    </Text>
                    <TouchableOpacity
                        style={styles.plantingDoneBtn}
                        onPress={() => setSelectedCrop(null)}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                        <Text style={styles.plantingDoneText}>Done</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <Animated.View style={[styles.statusBar, { opacity: statusOpacity }]}>
                    <Text style={styles.statusText}>{statusMsg}</Text>
                </Animated.View>
            )}

            {/* Farm grid — scrollable on all platforms */}
            <ScrollView
                style={styles.mapArea}
                contentContainerStyle={[
                    styles.mapContent,
                    { paddingBottom: trayCollapsed ? 96 : (isLandscape ? 170 : 240) },
                ]}
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.pathRow}>
                    <Text style={styles.pathLabel}>← 4 ft path →</Text>
                </View>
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
                                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                    accessibilityLabel={`Add note for Bed ${bedNum}`}
                                >
                                    <BotanicalIcon name="edit-3" size={14} color={Colors.primaryGreen} />
                                </TouchableOpacity>
                                {(bedSuccessions[bedNum]?.length ?? 0) > 0 && (
                                    <TouchableOpacity
                                        style={styles.clearBtn}
                                        onPress={() => handleClearBed(bedNum)}
                                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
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
                <View style={styles.legend}>
                    <Text style={styles.legendText}>● Planned  ○ Empty  {selectedCrop ? `  ✦ Planting: ${selectedCrop.name}` : ''}</Text>
                </View>
            </ScrollView>

            {/* Crop palette tray — nativeID lets CSS inject position:fixed on web */}
            <Animated.View
                nativeID="bedmap-tray"
                style={[
                    styles.tray,
                    isLandscape && styles.trayLandscape,
                    trayCollapsed && styles.trayCollapsed,
                    Platform.OS !== 'web' && { transform: [{ translateY: trayAnim }] },
                ]}
            >
                <TouchableOpacity
                    style={styles.trayHeader}
                    onPress={() => setTrayCollapsed(c => !c)}
                    activeOpacity={0.8}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <BotanicalIcon name="feather" size={14} color={Colors.primaryGreen} />
                        <Text style={styles.trayTitle}>
                            Crop Palette {selectedCrop ? `· ${selectedCrop.name}` : ''}
                        </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        {selectedCrop && (
                            <TouchableOpacity
                                onPress={(e) => { e?.stopPropagation?.(); setSelectedCrop(null); }}
                                style={styles.cancelSelect}
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                                <Text style={styles.cancelSelectText}>Done</Text>
                            </TouchableOpacity>
                        )}
                        <View style={styles.trayToggleBtn}>
                            <BotanicalIcon
                                name={trayCollapsed ? 'chevron-up' : 'chevron-down'}
                                size={16}
                                color={Colors.primaryGreen}
                            />
                        </View>
                    </View>
                </TouchableOpacity>
                {!trayCollapsed && (
                    loadingCrops ? (
                        <ActivityIndicator color={Colors.primaryGreen} style={{ marginVertical: 16 }} />
                    ) : (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trayScroll}>
                            {availableCrops.map(crop => (
                                <CropCard
                                    key={crop.id}
                                    crop={crop}
                                    selected={selectedCrop?.id === crop.id}
                                    onPress={handleSelectCrop}
                                    onDragStart={handleSelectCrop}
                                />
                            ))}
                        </ScrollView>
                    )
                )}
            </Animated.View>

            {/* Bed Note Modal (long-press any bed tile) */}
            <BedNoteModal
                visible={noteBed !== null}
                bedNum={noteBed}
                onClose={() => setNoteBed(null)}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        // maxHeight (not minHeight) gives flex:1 children a bounded height,
        // so the ScrollView inside actually has something to scroll against.
        ...(Platform.OS === 'web' ? { maxHeight: '100dvh', overflow: 'hidden' } : {}),
    },


    header: {
        flexDirection: 'row', alignItems: 'center',
        paddingTop: Platform.OS === 'web' ? Spacing.md : 56, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md,
        backgroundColor: Colors.primaryGreen, gap: Spacing.sm,
    },
    backBtn: { padding: 4 },
    backArrow: { fontSize: 28, color: Colors.cream, lineHeight: 30 },
    headerText: { flex: 1, gap: 2 },
    stepLabel: { ...TypeScale.eyebrow, color: Colors.warmTan },
    heading: { fontFamily: FontFamily.display, fontSize: 22, color: Colors.cream },
    saveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.accentBg, paddingVertical: 7, paddingHorizontal: 14, borderRadius: Radius.full },
    saveBtnText: { color: Colors.textInverse, fontFamily: FontFamily.sansBold, fontSize: Typography.sm },

    plantingBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Spacing.sm,
        backgroundColor: Colors.deepForest,
        paddingVertical: 8,
        paddingHorizontal: Spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(210,180,140,0.35)',
        zIndex: 20,
    },
    plantingBannerText: {
        flex: 1,
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.cream,
    },
    plantingDoneBtn: {
        backgroundColor: Colors.accentBg,
        paddingVertical: 6,
        paddingHorizontal: 14,
        borderRadius: Radius.full,
        minHeight: 34,
        justifyContent: 'center',
    },
    plantingDoneText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.textInverse,
    },

    statusBar: {
        backgroundColor: Colors.inset, paddingVertical: 7,
        paddingHorizontal: Spacing.lg, alignItems: 'center',
        borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
    },
    statusText: { fontFamily: FontFamily.sansMedium, fontSize: Typography.xs, color: Colors.primaryGreen },

    mapArea: {
        flex: 1,
        minHeight: 0,
        // On web: explicit overflow+height so React Native Web's ScrollView actually scrolls.
        // paddingBottom reserves space so last bed clears the fixed Crop Palette tray.
        ...(Platform.OS === 'web' ? {
            overflowY: 'scroll',
            WebkitOverflowScrolling: 'touch',
            paddingBottom: 0, // padding is on mapContent instead
        } : {}),
    },
    mapContent: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: 240 },

    pathRow: { alignItems: 'center', marginBottom: Spacing.sm },
    pathLabel: { fontFamily: FontFamily.sansMedium, fontSize: 10, color: Colors.textSecondary, letterSpacing: 0.8, fontStyle: 'italic' },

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
    bedTileHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, marginBottom: 2 },
    bedTileNum: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.textSecondary, letterSpacing: 0.4, fontVariant: ['tabular-nums'] },
    bedTileRemaining: { fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.primaryGreen, backgroundColor: Colors.selectedBg, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, fontVariant: ['tabular-nums'] },
    bedTileRemainingLow: { color: Colors.accentText, backgroundColor: Colors.accentSoft },
    bedTileChips: { flex: 1, gap: 3, justifyContent: 'flex-start' },
    bedChip: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, marginBottom: 1 },
    bedChipName: { fontFamily: FontFamily.sansBold, fontSize: 12, lineHeight: 14 },
    bedChipMeta: { fontFamily: FontFamily.sansMedium, fontSize: 10, lineHeight: 12, fontVariant: ['tabular-nums'] },
    bedTileEmptyBlock: { flex: 1, justifyContent: 'center', gap: 2, paddingVertical: 4 },
    bedTileEmpty: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, fontStyle: 'italic' },
    bedTileLastSeason: { fontFamily: FontFamily.sansRegular, fontSize: 10, color: Colors.textSecondary, fontStyle: 'italic' },
    bedTileCrop: { fontFamily: FontFamily.sansBold, fontSize: Typography.sm, lineHeight: 16 },
    bedTileMore: { fontSize: 9 },

    bedActionsRow: {
        position: 'absolute',
        top: 4,
        right: 4,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    noteBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: 'rgba(45,79,30,0.08)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    clearBtn: {
        width: 36, height: 36, borderRadius: 18,
        backgroundColor: Colors.dangerBg, alignItems: 'center', justifyContent: 'center',
    },
    clearBtnText: { fontSize: 10, color: Colors.dangerText, fontFamily: FontFamily.sansBold },

    plantingOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(253,251,247,0.7)',
        alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md,
    },

    legend: { marginTop: Spacing.md, alignItems: 'center' },
    legendText: { fontFamily: FontFamily.sansMedium, fontSize: 10, color: Colors.textSecondary },

    // – Crop tray –
    // On web: static flex child at bottom (flexShrink:0) so it's always visible.
    // On native: keep absolute positioning for the slide-up overlay.
    tray: {
        position: 'absolute', bottom: 0, left: 0, right: 0,
        backgroundColor: Colors.surface,
        borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
        borderTopWidth: 1, borderTopColor: Colors.borderDecorative,
        paddingTop: 8,
        paddingBottom: Platform.OS === 'web' ? 'max(14px, env(safe-area-inset-bottom, 0px))' : 24,
        ...Elevation.lifted,
    },
    trayLandscape: {
        paddingTop: 4,
        paddingBottom: 8,
    },
    trayCollapsed: {
        paddingBottom: Platform.OS === 'web' ? 'max(8px, env(safe-area-inset-bottom, 0px))' : 12,
    },
    trayStatic: {
        // Web-only tray: sits in normal flow at bottom, always visible
        flexShrink: 0, backgroundColor: Colors.surface,
        borderTopWidth: 1, borderTopColor: Colors.borderDecorative,
        paddingBottom: 12,
    },
    trayHandle: { width: 36, height: 4, backgroundColor: Colors.borderDecorative, borderRadius: 2, alignSelf: 'center', marginTop: 8, marginBottom: 4 },
    trayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.lg, paddingVertical: 6 },
    trayTitle: { fontFamily: FontFamily.sansBold, fontSize: Typography.sm, color: Colors.primaryGreen },
    trayToggleBtn: {
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: Colors.inset,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cancelSelect: { backgroundColor: Colors.inset, paddingVertical: 4, paddingHorizontal: 10, borderRadius: Radius.full },
    cancelSelectText: { fontFamily: FontFamily.sansSemiBold, fontSize: Typography.xs, color: Colors.primaryGreen },

    trayScroll: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
    cropCard: {
        width: 72, height: 80, borderRadius: Radius.sm,
        borderWidth: 1.5, padding: Spacing.xs,
        alignItems: 'center', justifyContent: 'center', gap: 2,
    },
    cropCardSelected: { borderWidth: 2.5, borderColor: Colors.primaryGreen, transform: [{ scale: 1.06 }] },
    cropCardEmoji: { fontSize: 20 },
    cropCardImage: { width: 48, height: 44, borderRadius: 4, marginBottom: 1 },
    cropCardName: { fontFamily: FontFamily.sansBold, fontSize: 9, textAlign: 'center', lineHeight: 11 },
    cropCardDtm: { fontFamily: FontFamily.sansMedium, fontSize: 8, opacity: 0.85, fontVariant: ['tabular-nums'] },
});
