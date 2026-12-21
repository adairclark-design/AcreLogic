import React, { useState, useCallback, useEffect } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    Platform, Modal, TextInput, Alert, useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Colors, FontFamily, TypeScale, Spacing, Radius, Elevation } from '../theme';
import { BotanicalIcon } from '../components/ui';
import { loadBlocks, loadBlocksForPlan, deleteBlock, saveBlock, loadBlockBeds, loadFarmPlans, loadPlanCrops } from '../services/persistence';
import { totalPlantedSqFt } from '../services/farmUtils';
import GlobalNavBar from '../components/GlobalNavBar';

const SCROLL_ID = 'farm-designer-scrollview';

const FAMILY_COLORS = {
    'Brassica & Chicories': { bg: '#C8E6C9', text: '#1B5E20' },
    'Alliums': { bg: '#FFF9C4', text: '#F57F17' },
    'Nightshades': { bg: '#FFCCBC', text: '#BF360C' },
    'Summer Cucurbits': { bg: '#B2EBF2', text: '#006064' },
    'Winter Cucurbits': { bg: '#B2EBF2', text: '#006064' },
    'Legumes': { bg: '#DCEDC8', text: '#33691E' },
    'Root Crops': { bg: '#F5CBA7', text: '#784212' },
    'Greens & Herbs': { bg: '#C8F7C5', text: '#145A32' },
    'Cover Crop / Fallow': { bg: '#D5DBDB', text: '#2C3E50' },
};

function familyColor(assignment) {
    return FAMILY_COLORS[assignment] ?? { bg: 'rgba(45,79,30,0.07)', text: Colors.primaryGreen };
}

const DYNAMIC_GANTT_COLORS = [
    '#3A6328', '#527940', '#6A8E59', '#2E4C1D', '#466C32', '#7CA06B', '#1A3B0F'
];



// ─── Block Tile (compact grid card) ──────────────────────────────────────────
const BlockTile = ({ block, isPhone, onPress, onLongPress, onEditRequest, onDeleteRequest }) => {
    const bedsData = loadBlockBeds(block.id);
    const cropCounts = {};
    Object.values(bedsData).forEach(bed => {
        if (bed?.successions) {
            bed.successions.forEach(succ => {
                const name = succ.crop_name ?? succ.name ?? 'Unknown';
                cropCounts[name] = (cropCounts[name] || 0) + 1;
            });
        }
    });

    const activeBedsCount = Object.values(bedsData).filter(b => b?.successions?.length > 0).length;
    const occupancyPct = block.bedCount > 0 ? Math.round((activeBedsCount / block.bedCount) * 100) : 0;
    const sqFt = totalPlantedSqFt(block);  // uses customBedLengths[] when present
    const acres = (sqFt / 43560).toFixed(2);
    const familyShort = (block.familyAssignment ?? 'Mixed').replace('Mixed (no restriction)', 'Mixed').replace('Brassica & Chicories', 'Brassica').replace('Cover Crop / Fallow', 'Cover');
    const varietiesCount = Object.keys(cropCounts).length;

    const webKeyProps = Platform.OS === 'web' ? {
        tabIndex: 0,
        onKeyDown: (e) => {
            if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                onDeleteRequest?.(block);
            }
        },
    } : {};

    return (
        <TouchableOpacity
            style={[styles.blockTile, isPhone && styles.blockTilePhone, Elevation.card]}
            onPress={() => onPress(block)}
            onLongPress={() => onLongPress(block)}
            delayLongPress={600}
            activeOpacity={0.88}
            {...webKeyProps}
        >
            {/* Occupancy fill bar at top */}
            {occupancyPct > 0 && (
                <View style={[styles.tileOccupancyBar, { width: `${occupancyPct}%` }]} />
            )}

            {/* Icon + Name row */}
            <View style={styles.tileHeaderRow}>
                <View style={styles.tileIconBg}>
                    <BotanicalIcon name="grid" size={14} color={Colors.cream} />
                </View>
                <View style={{ flex: 1 }}>
                    <Text style={styles.tileName} numberOfLines={2}>
                        {block.name}
                        {block.gridPosition?.label && (
                            <Text style={styles.tileLocation}> · {block.gridPosition.label}</Text>
                        )}
                    </Text>
                    <Text style={styles.tileFamily}>{familyShort}</Text>
                </View>
                {occupancyPct > 0 && (
                    <Text style={styles.tilePct}>{occupancyPct}%</Text>
                )}
            </View>

            {/* Stats */}
            <View style={[styles.tileStats, { paddingBottom: 8 }]}>
                <Text style={styles.tileStat}>{block.bedCount} beds</Text>
                <Text style={styles.tileStatDot}>·</Text>
                <Text style={styles.tileStat}>{sqFt.toLocaleString()} ft²</Text>
                <Text style={styles.tileStatDot}>·</Text>
                <Text style={styles.tileStat}>{acres} ac</Text>
                {/* Autofill origin badge */}
                {block.inputMode === 'autofill' && (
                    <>
                        <Text style={styles.tileStatDot}>·</Text>
                        <View style={styles.autoBadge}>
                            <BotanicalIcon name="zap" size={10} color={Colors.successText} />
                            <Text style={styles.autoBadgeText}>Auto</Text>
                        </View>
                    </>
                )}
                {varietiesCount > 0 ? (
                    <>
                        <Text style={styles.tileStatDot}>·</Text>
                        <Text style={styles.tileStat}>{varietiesCount} {varietiesCount === 1 ? 'variety' : 'varieties'}</Text>
                    </>
                ) : (
                    <>
                        <Text style={styles.tileStatDot}>·</Text>
                        <Text style={[styles.tileStat, { fontStyle: 'italic', opacity: 0.7 }]}>Tap to plan</Text>
                    </>
                )}
            </View>

            {/* Explicit Edit / Delete action buttons (>= 40px touch targets) */}
            <View style={styles.tileActionsRow}>
                <TouchableOpacity
                    style={styles.tileActionBtn}
                    onPress={(e) => {
                        e?.stopPropagation?.();
                        onEditRequest?.(block);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${block.name}`}
                >
                    <BotanicalIcon name="edit-2" size={14} color={Colors.primaryGreen} />
                    <Text style={styles.tileActionText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    style={[styles.tileActionBtn, styles.tileActionBtnDanger]}
                    onPress={(e) => {
                        e?.stopPropagation?.();
                        onDeleteRequest?.(block);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${block.name}`}
                >
                    <BotanicalIcon name="trash-2" size={14} color={Colors.dangerText} />
                    <Text style={[styles.tileActionText, { color: Colors.dangerText }]}>Delete</Text>
                </TouchableOpacity>
            </View>
        </TouchableOpacity>
    );
};

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function FarmDesignerScreen({ navigation, route }) {
    const { width } = useWindowDimensions();
    const isPhone = width < 768;
    const farmProfile = route?.params?.farmProfile ?? null;
    
    // Get planId explicitly from route, or fallback to the most recent / default created plan
    const [planId] = useState(() => {
        if (route?.params?.planId) return route.params.planId;
        const plans = loadFarmPlans();
        return plans.length > 0 ? plans[0].id : null;
    });

    const [blocks, setBlocks] = useState([]);
    const [selectedCropIds, setSelectedCropIds] = useState([]);
    const [contextMenuBlock, setContextMenuBlock] = useState(null);
    const [renameBlockId, setRenameBlockId] = useState(null);
    const [renameText, setRenameText] = useState('');

    useFocusEffect(useCallback(() => {
        setSelectedCropIds(loadPlanCrops(planId) ?? []);
    }, [planId]));

    // ── Web scroll fix (injected stylesheet) ────────────────────────────────────
    useFocusEffect(useCallback(() => {
        if (Platform.OS !== 'web') return;
        const styleId = 'farm-scroll-fix';
        let styleEl = document.getElementById(styleId);
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = styleId;
            document.head.appendChild(styleEl);
        }
        styleEl.textContent = `
            #${SCROLL_ID} {
                flex: 1 !important;
                min-height: 0 !important;
                overflow-y: auto !important;
                -webkit-overflow-scrolling: touch !important;
            }
        `;
        return () => {
            const el = document.getElementById(styleId);
            if (el) el.remove();
        };
    }, []));

    useFocusEffect(useCallback(() => {
        setBlocks(loadBlocksForPlan(planId));
    }, [planId]));

    const totalBeds = blocks.reduce((sum, b) => sum + parseInt(b.bedCount || 0, 10), 0);
    const totalSqFt = blocks.reduce((sum, b) => sum + totalPlantedSqFt(b), 0);
    const totalAcres = (totalSqFt / 43560).toFixed(2);
    // Biointensive market farming standard: ~350-400 sq ft of intensively planted bed space per CSA share
    // (A typical 30"x50' bed is 125 sq ft. So 3 full beds per family/share).
    const estimatedShares = Math.floor(totalSqFt / 350);

    const handleLongPress = (block) => {
        setContextMenuBlock(block);
    };

    const confirmAndDeleteBlock = (target) => {
        if (!target) return;
        if (Platform.OS === 'web') {
            if (typeof window !== 'undefined' && window.confirm(`Delete "${target.name}"? This cannot be undone.`)) {
                deleteBlock(target.id);
                setBlocks(loadBlocksForPlan(planId));
            }
            setContextMenuBlock(null);
        } else {
            Alert.alert(
                'Delete Block',
                `Delete "${target.name}"? This cannot be undone.`,
                [
                    { text: 'Cancel', style: 'cancel', onPress: () => setContextMenuBlock(null) },
                    {
                        text: 'Delete', style: 'destructive', onPress: () => {
                            deleteBlock(target.id);
                            setBlocks(loadBlocksForPlan(planId));
                            setContextMenuBlock(null);
                        }
                    },
                ]
            );
        }
    };

    return (
        <View style={styles.container}>
            <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="FarmDesigner" rightAction={<View style={{width: 24}} />} />

            <ScrollView
                nativeID={SCROLL_ID}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.scrollContent, isPhone && { padding: Spacing.md }]}
                style={{ flex: 1 }}
            >
                <View style={styles.contentLayout}>
                    {/* Left Column: Main Content */}
                    <View style={styles.mainCol}>
                        {/* Page Header */}
                        <View style={styles.pageHeader}>
                            <View>
                                <Text style={styles.superTitle}>FARM DESIGNER</Text>
                                <Text style={styles.pageTitle}>My Farm</Text>
                                {/* Stat Badges */}
                                <View style={styles.statBadgesRow}>
                                    <View style={styles.statBadge}><Text style={styles.statBadgeText}>{totalBeds} beds</Text></View>
                                    <View style={styles.statBadge}><Text style={styles.statBadgeText}>{totalSqFt.toLocaleString()} ft²</Text></View>
                                    <View style={styles.statBadge}><Text style={styles.statBadgeText}>{totalAcres} acres</Text></View>
                                </View>
                            </View>
                            <View style={styles.headerButtons}>
                                <TouchableOpacity
                                    style={styles.addSatBtn}
                                    onPress={() => navigation.navigate('FarmSatellite', { farmProfile, planId })}
                                    activeOpacity={0.8}
                                >
                                    <BotanicalIcon name="map" size={14} color={Colors.primaryGreen} />
                                    <Text style={styles.addSatBtnText}>Add Blocks via Satellite</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.newBlockBtn}
                                    onPress={() => navigation.navigate('BlockSetupWizard', { farmProfile, planId })}
                                    activeOpacity={0.9}
                                >
                                    <BotanicalIcon name="plus" size={14} color={Colors.cream} />
                                    <Text style={styles.newBlockBtnText}>New Block</Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Block Grid */}
                        <View style={styles.blockGrid}>
                            {blocks.length === 0 ? (
                                <View style={styles.emptyView}>
                                    <View style={styles.emptyIconWrap}>
                                        <BotanicalIcon name="feather" size={30} color={Colors.primaryGreen} />
                                    </View>
                                    <Text style={styles.emptyTitle}>No blocks yet</Text>
                                    <Text style={styles.emptySubtitle}>Divide your farm into named blocks to start planning.</Text>
                                    <View style={styles.emptyActionsRow}>
                                        <TouchableOpacity
                                            style={styles.newBlockBtn}
                                            onPress={() => navigation.navigate('BlockSetupWizard', { farmProfile, planId })}
                                            activeOpacity={0.9}
                                        >
                                            <BotanicalIcon name="plus" size={14} color={Colors.cream} />
                                            <Text style={styles.newBlockBtnText}>New Block</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={styles.addSatBtn}
                                            onPress={() => navigation.navigate('FarmSatellite', { farmProfile, planId })}
                                            activeOpacity={0.8}
                                        >
                                            <BotanicalIcon name="map" size={14} color={Colors.primaryGreen} />
                                            <Text style={styles.addSatBtnText}>Add Blocks via Satellite</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            ) : (
                                blocks.map(b => (
                                    <BlockTile
                                        key={b.id}
                                        block={b}
                                        isPhone={isPhone}
                                        onPress={block => navigation.navigate('BlockDetail', {
                                            block,
                                            farmProfile,
                                            planId,
                                        })}
                                        onLongPress={handleLongPress}
                                        onEditRequest={block => navigation.navigate('BlockSetupWizard', {
                                            block,
                                            farmProfile,
                                            planId,
                                        })}
                                        onDeleteRequest={confirmAndDeleteBlock}
                                    />
                                ))
                            )}

                            {blocks.length > 0 && (
                                <TouchableOpacity
                                    style={[styles.addTileBtn, isPhone && styles.blockTilePhone]}
                                    onPress={() => navigation.navigate('BlockSetupWizard', { farmProfile, planId })}
                                    activeOpacity={0.7}
                                >
                                    <BotanicalIcon name="plus" size={24} color={Colors.textSecondary} />
                                    <Text style={styles.addTileText}>New Block</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </View>
            </ScrollView>

            {/* ── Context Menu Modal ─────────────────────────────────────── */}
            <Modal
                transparent
                visible={!!contextMenuBlock}
                animationType="fade"
                onRequestClose={() => setContextMenuBlock(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.contextMenuBox}>
                        <Text style={styles.contextMenuTitle}>{contextMenuBlock?.name}</Text>

                        {/* Edit */}
                        <TouchableOpacity
                            style={styles.contextMenuBtn}
                            onPress={() => {
                                navigation.navigate('BlockSetupWizard', {
                                    block: contextMenuBlock,
                                    farmProfile,
                                    planId,
                                });
                                setContextMenuBlock(null);
                            }}
                        >
                            <BotanicalIcon name="edit-2" size={16} color={Colors.textPrimary} />
                            <Text style={styles.contextMenuBtnText}>Edit Block</Text>
                        </TouchableOpacity>

                        {/* Rename */}
                        <TouchableOpacity
                            style={styles.contextMenuBtn}
                            onPress={() => {
                                setRenameBlockId(contextMenuBlock.id);
                                setRenameText(contextMenuBlock.name);
                                setContextMenuBlock(null);
                            }}
                        >
                            <BotanicalIcon name="tag" size={16} color={Colors.textPrimary} />
                            <Text style={styles.contextMenuBtnText}>Rename Block</Text>
                        </TouchableOpacity>

                        {/* Delete */}
                        <TouchableOpacity
                            style={[styles.contextMenuBtn, styles.contextMenuBtnDanger]}
                            onPress={() => {
                                const target = contextMenuBlock;
                                const confirmed = Platform.OS === 'web'
                                    ? window.confirm(`Delete "${target.name}"? This cannot be undone.`)
                                    : true;
                                if (!confirmed) { setContextMenuBlock(null); return; }
                                if (Platform.OS !== 'web') {
                                    Alert.alert(
                                        'Delete Block',
                                        `Delete "${target.name}"? This cannot be undone.`,
                                        [
                                            { text: 'Cancel', style: 'cancel', onPress: () => setContextMenuBlock(null) },
                                            {
                                                text: 'Delete', style: 'destructive', onPress: () => {
                                                    deleteBlock(target.id);
                                                    setBlocks(loadBlocksForPlan(planId));
                                                    setContextMenuBlock(null);
                                                }
                                            },
                                        ]
                                    );
                                } else {
                                    deleteBlock(target.id);
                                    setBlocks(loadBlocksForPlan(planId));
                                    setContextMenuBlock(null);
                                }
                            }}
                        >
                            <BotanicalIcon name="trash-2" size={16} color={Colors.dangerText} />
                            <Text style={[styles.contextMenuBtnText, { color: Colors.dangerText }]}>Delete Block</Text>
                        </TouchableOpacity>

                        {/* Cancel */}
                        <TouchableOpacity
                            style={[styles.contextMenuBtn, { marginTop: 4, borderTopWidth: 1, borderTopColor: Colors.borderDecorative, justifyContent: 'center' }]}
                            onPress={() => setContextMenuBlock(null)}
                        >
                            <Text style={[styles.contextMenuBtnText, { color: Colors.textSecondary }]}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ── Rename Prompt Modal ────────────────────────────────────── */}
            <Modal
                transparent
                visible={!!renameBlockId}
                animationType="fade"
                onRequestClose={() => setRenameBlockId(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.contextMenuBox}>
                        <Text style={styles.contextMenuTitle}>Rename Block</Text>
                        <TextInput
                            style={styles.renameInput}
                            value={renameText}
                            onChangeText={setRenameText}
                            autoFocus
                            selectTextOnFocus
                            placeholder="Block name"
                        />
                        <View style={styles.renameActions}>
                            <TouchableOpacity
                                style={[styles.contextMenuBtn, { flex: 1, justifyContent: 'center', borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.borderDecorative }]}
                                onPress={() => { setRenameBlockId(null); setRenameText(''); }}
                            >
                                <Text style={[styles.contextMenuBtnText, { color: Colors.textSecondary }]}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.contextMenuBtn, { flex: 1, justifyContent: 'center', backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm }]}
                                onPress={() => {
                                    const newName = renameText.trim();
                                    if (!newName) return;
                                    const isDupe = blocks.some(
                                        b => b.id !== renameBlockId && b.name.toLowerCase() === newName.toLowerCase()
                                    );
                                    if (isDupe) {
                                        Alert.alert('Name already in use');
                                        return;
                                    }
                                    const targetBlock = blocks.find(b => b.id === renameBlockId);
                                    if (targetBlock) {
                                        saveBlock({ ...targetBlock, name: newName });
                                        setBlocks(loadBlocksForPlan(planId));
                                    }
                                    setRenameBlockId(null);
                                    setRenameText('');
                                }}
                            >
                                <Text style={[styles.contextMenuBtnText, { color: Colors.cream, fontFamily: FontFamily.sansBold }]}>Save</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...Platform.select({ web: { height: '100dvh', overflow: 'hidden' } }),
    },
    scrollContent: { padding: Spacing.xl },



    // ── Layout ───────────────────────────────────────────────────────────
    contentLayout: { flexDirection: 'row', gap: 32, alignItems: 'flex-start', maxWidth: 1200, alignSelf: 'center', width: '100%' },
    mainCol: { flex: 1, minWidth: 0 },

    // ── Page Header ──────────────────────────────────────────────────────
    pageHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 16 },
    superTitle: { ...TypeScale.eyebrow, color: Colors.textSecondary, marginBottom: 4 },
    pageTitle: { ...TypeScale.pageTitle, color: Colors.primaryGreen, marginBottom: 12 },
    statBadgesRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    statBadge: { backgroundColor: Colors.selectedBg, borderWidth: 1, borderColor: Colors.borderDecorative, paddingVertical: 4, paddingHorizontal: 12, borderRadius: Radius.full },
    statBadgeText: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },

    headerButtons: { flexDirection: 'row', gap: 10, marginTop: 8, flexWrap: 'wrap', flexShrink: 1, maxWidth: '100%' },
    addSatBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 16, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.primaryGreen, backgroundColor: Colors.surface, gap: 6 },
    addSatBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen },

    newBlockBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 18, borderRadius: Radius.full, backgroundColor: Colors.primaryGreen, ...Elevation.subtle },
    newBlockBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.cream },

    // ── Block Grid ────────────────────────────────────────────
    blockGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 16,
    },
    blockTile: {
        // 3-column grid using flexBasis (avoids calc() which crashes RN)
        flexBasis: '31%',
        flexGrow: 1,
        maxWidth: '33%',
        minWidth: 200,
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        overflow: 'hidden',
        padding: 16,
        gap: 8,
    },
    blockTilePhone: {
        flexBasis: '100%',
        maxWidth: '100%',
        minWidth: 0,
        width: '100%',
    },
    tileActionsRow: {
        flexDirection: 'row',
        gap: 8,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative,
    },
    tileActionBtn: {
        flex: 1,
        minHeight: 40,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        borderRadius: Radius.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        backgroundColor: Colors.canvas,
        paddingHorizontal: 10,
    },
    tileActionBtnDanger: {
        backgroundColor: Colors.dangerBg,
        borderColor: 'rgba(158,31,31,0.25)',
    },
    tileActionText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.primaryGreen,
    },
    tileOccupancyBar: {
        height: 3,
        backgroundColor: Colors.primaryGreen,
        borderRadius: 2,
        position: 'absolute',
        top: 0, left: 0,
        opacity: 0.65,
    },
    tileHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingTop: 6,
    },
    tileIconBg: {
        width: 30, height: 30,
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.sm,
        alignItems: 'center',
        justifyContent: 'center',
    },
    tileName: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.textPrimary,
        lineHeight: 20,
    },
    tileFamily: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textSecondary,
        marginTop: 1,
    },
    tileLocation: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.primaryGreen,
    },
    tilePct: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    tileStats: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        flexWrap: 'wrap',
    },
    tileStat: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },
    tileStatDot: {
        fontSize: 10,
        color: Colors.textSecondary,
        opacity: 0.5,
    },
    autoBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: Colors.successBg,
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: Radius.full,
    },
    autoBadgeText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 10,
        color: Colors.successText,
    },

    addTileBtn: {
        flexBasis: '31%',
        flexGrow: 1,
        maxWidth: '33%',
        minWidth: 200,
        minHeight: 120,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: Colors.borderControl,
        borderRadius: Radius.lg,
        backgroundColor: Colors.inset,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    addTileText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.textSecondary,
    },

    // ── Right Sidebar ─────────────────────────────────────────
    totalsCard: { backgroundColor: Colors.deepForest, borderRadius: Radius.lg, padding: 20 },
    totalsHeader: { color: '#BDE561', ...TypeScale.eyebrow, marginBottom: 16 },
    totalsInner: { gap: 12 },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    totalLabel: { color: Colors.textInverseMuted, fontFamily: FontFamily.sansMedium, fontSize: 12 },
    totalVal: { color: Colors.textInverse, fontFamily: FontFamily.sansBold, fontSize: 16, fontVariant: ['tabular-nums'] },
    totalDiv: { height: 1, backgroundColor: 'rgba(245,245,220,0.14)' },

    satBtn: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.borderDecorative, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
    satBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen },

    // ── Floating Action Button ───────────────────────────────────
    fabBtn: { position: 'absolute', bottom: 32, right: 32, backgroundColor: Colors.primaryGreen, paddingVertical: 12, paddingHorizontal: 20, borderRadius: Radius.full, ...Elevation.lifted },
    fabBtnText: { color: Colors.cream, fontFamily: FontFamily.sansBold, fontSize: 14 },

    // ── Modals ────────────────────────────────────────────────────
    modalOverlay: { flex: 1, backgroundColor: Colors.overlayDark, justifyContent: 'center', alignItems: 'center' },
    contextMenuBox: { backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.borderDecorative, padding: 20, width: 310, ...Elevation.modal },
    contextMenuTitle: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.primaryGreen, marginBottom: 14, textAlign: 'center' },
    contextMenuBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 10, borderRadius: Radius.sm },
    contextMenuBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 15, color: Colors.textPrimary },
    contextMenuBtnDanger: { backgroundColor: Colors.dangerBg, marginTop: 4 },
    renameInput: { borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm, padding: 11, fontFamily: FontFamily.sansMedium, fontSize: 15, marginBottom: 16, color: Colors.textPrimary, backgroundColor: Colors.canvas },
    renameActions: { flexDirection: 'row', gap: 8 },

    // ── Empty State ───────────────────────────────────────────
    emptyView: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 32, width: '100%', gap: 12, backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.borderDecorative, ...Elevation.card },
    emptyIconWrap: { width: 64, height: 64, borderRadius: Radius.full, backgroundColor: Colors.selectedBg, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
    emptyTitle: { ...TypeScale.pageTitleMobile, color: Colors.primaryGreen },
    emptySubtitle: { ...TypeScale.body, color: Colors.textSecondary, textAlign: 'center' },
    emptyActionsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 8 },
});
