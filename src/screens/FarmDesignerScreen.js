import { photos, PhotoStrip } from '../components/ui/FieldPhoto';
import React, { useState, useCallback, useEffect } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    Platform, Modal, TextInput, Alert, useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { PlanColors as Colors, FontFamily, TypeScale, Spacing, Radius, Elevation } from '../theme';
import { BotanicalIcon } from '../components/ui';
import { loadBlocks, loadBlocksForPlan, deleteBlock, saveBlock, loadBlockBeds, loadFarmPlans, loadPlanCrops } from '../services/persistence';
import { totalPlantedSqFt } from '../services/farmUtils';
import GlobalNavBar from '../components/GlobalNavBar';

import { Workspace, m } from '../components/ui/Market';
import { e, Link } from '../components/ui/Entry';
import { FieldDiagram } from '../components/ui/Spatial';
import { ActionButton } from '../components/ui';

const BlockTile = ({ block, tileWidth, onPress, onLongPress, onDeleteRequest }) => {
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

    return <View style={[e.sheet, { width: tileWidth }]}>
        <View style={e.row}>
            <View style={e.flex}>
                <Text style={e.title}>{block.name}</Text>
                <Text style={e.caption}>{[block.gridPosition?.label, familyShort, block.inputMode === 'autofill' && 'Auto'].filter(Boolean).join(' · ')}</Text>
            </View>
            <Link label={'Options for ' + block.name} iconOnly icon="more-horizontal" onPress={() => onLongPress(block)} />
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Open ' + block.name} {...webKeyProps}
            onPress={() => onPress(block)} onLongPress={() => onLongPress(block)} style={e.copy}>
            <FieldDiagram block={block} beds={bedsData} />
            <Text style={e.label}>{activeBedsCount} of {block.bedCount} planned · {occupancyPct}%</Text>
            <Text style={e.body}>{block.customBedLengths?.length ? 'Variable lengths' : block.bedLengthFt + ' ft'} × {block.bedWidthFt} ft · {sqFt.toLocaleString()} ft² · {acres} ac</Text>
            <View style={e.row}>
                <Text style={[e.caption, e.flex]}>{varietiesCount} {varietiesCount === 1 ? 'variety' : 'varieties'}</Text>
                <Text style={styles.open}>Open block</Text><BotanicalIcon name="arrow-right" color={Colors.primaryGreen} />
            </View>
        </TouchableOpacity>
    </View>;
};

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function FarmDesignerScreen({ navigation, route }) {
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

    useFocusEffect(useCallback(() => {
        setBlocks(loadBlocksForPlan(planId));
    }, [planId]));

    const totalBeds = blocks.reduce((sum, b) => sum + parseInt(b.bedCount || 0, 10), 0);
    const totalSqFt = blocks.reduce((sum, b) => sum + totalPlantedSqFt(b), 0);
    const totalAcres = (totalSqFt / 43560).toFixed(2);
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

    const [gridWidth, setGridWidth] = useState(0);
    const columns = gridWidth >= 1080 ? 3 : gridWidth >= 700 ? 2 : 1;
    const tileWidth = gridWidth ? (gridWidth - 20 * (columns - 1)) / columns : '100%';
    const add = () => navigation.navigate('BlockSetupWizard', { farmProfile, planId, selectedCropIds });
    const satellite = () => navigation.navigate('FarmSatellite', { farmProfile, planId });
    const actions = <View style={styles.emptyActionsRow}>
        <Link label="Satellite" icon="map" onPress={satellite} />
        <ActionButton variant="plan" label="New block" icon="plus" onPress={add} />
    </View>;
    return (<View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="FarmDesigner" />
        <Workspace>
            <ScrollView contentContainerStyle={m.scroll}>
                <View style={[m.wrap, styles.heading]}>
                    <View style={styles.identity}>
                        <Text style={e.title}>{farmProfile?.farmName || 'Farm layout'}</Text>
                        <Text style={e.caption}>{totalBeds} beds · {totalSqFt.toLocaleString()} ft² · {totalAcres} acres</Text>
                    </View>
                    {!!blocks.length && <Link label="Canvas" icon="layout" onPress={() => navigation.navigate('FarmCanvas', { farmProfile, planId })} />}
                    {!!blocks.length && actions}
                </View>
                <PhotoStrip source={photos.farm} />
                <View style={styles.grid} onLayout={ev => setGridWidth(ev.nativeEvent.layout.width)}>
                    {!blocks.length && <View style={[e.sheet, e.flex]}>
                        <Text style={e.title}>No blocks yet</Text>
                        <Text style={e.body}>Add beds by count or draw a block on the satellite map.</Text>
                        {actions}
                    </View>}
                    {blocks.map(block => <BlockTile key={block.id} block={block} tileWidth={tileWidth}
                        onPress={() => navigation.navigate('BlockDetail', { block, blockId: block.id, farmProfile, planId, selectedCropIds })}
                        onLongPress={handleLongPress} onDeleteRequest={confirmAndDeleteBlock} />)}
                </View>
            </ScrollView>
        </Workspace>
            <Modal
                transparent
                visible={!!contextMenuBlock}
                animationType="none"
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
                                    block: contextMenuBlock, selectedCropIds,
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

                        <Link label="Duplicate layout" icon="copy" onPress={() => {
                            const b = contextMenuBlock;
                            setContextMenuBlock(null);
                            navigation.navigate('BlockSetupWizard', { farmProfile, planId, selectedCropIds,
                                prefill: { blockName: b.name + ' copy', inputMode: b.inputMode === 'dimensions' ? 'dimensions' : 'beds',
                                    bedCount: b.bedCount, bedLengthFt: b.bedLengthFt, bedWidthFt: b.bedWidthFt,
                                    pathwayWidthFt: b.pathwayWidthFt, blockLengthFt: b.blockLengthFt, blockWidthFt: b.blockWidthFt,
                                    familyAssignment: b.familyAssignment, bisectingRoad: b.bisectingRoad } });
                        }} />
                        <Link label="Delete block" icon="trash-2" danger onPress={() => confirmAndDeleteBlock(contextMenuBlock)} />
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
                animationType="none"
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
                                <Text style={[styles.contextMenuBtnText, { color: Colors.textInverse, fontFamily: FontFamily.sansBold }]}>Save</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    modalOverlay: { flex:1, backgroundColor:Colors.scrim, alignItems:"center", justifyContent:"center" },
    grid: { flexDirection:'row', flexWrap:'wrap', gap:20 },
    heading: { paddingTop:12 },
    identity: { flexGrow:1, minWidth:170, gap:4 },
    open: { ...TypeScale.body, color:Colors.primaryGreen },
    contextMenuBox: { backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.borderDecorative, padding: 20, width: 310, ...Elevation.modal },
    contextMenuTitle: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.primaryGreen, marginBottom: 14, textAlign: 'center' },
    contextMenuBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 10, borderRadius: Radius.sm },
    contextMenuBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 16, color: Colors.textPrimary },
    contextMenuBtnDanger: { backgroundColor: Colors.dangerBg, marginTop: 4 },
    renameInput: { borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm, padding: 11, fontFamily: FontFamily.sansMedium, fontSize: 16, marginBottom: 16, color: Colors.textPrimary, backgroundColor: Colors.canvas },
    renameActions: { flexDirection: 'row', gap: 8 },

    // ── Empty State ───────────────────────────────────────────
    emptyActionsRow: { flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:8 },
});
