/**
 * BlockDetailScreen.js
 * ═════════════════════
 * Per-block bed browsing + crop planning:
 *   • E / W side selector (compass orientation)
 *   • Scrollable vertical bed list
 *   • Tap bed → crop detail modal (succession stack, DTM, notes)
 *   • Quick journal entry from any bed
 *   • Edit block / add beds buttons
 */
import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    Modal, TextInput, Platform, Alert, Animated, Image as RNImage,
    FlatList, ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Colors, Typography, FontFamily, TypeScale, Spacing, Radius, Elevation } from '../theme';
import { BotanicalIcon } from '../components/ui';
import { loadBlockBeds, saveBlockBeds, saveJournalEntry, loadJournalEntries, loadPlanCrops, getClipboardBeds, setClipboardBeds, loadBlocks, deleteBlock } from '../services/persistence';
import { blockSummaryLine } from '../services/farmUtils';
import cropData from '../data/crops.json';
import { getSuccessionCandidatesRanked } from '../services/successionEngine';
import { addDays } from '../services/climateService';
import { SHELTER_CONFIG, getShelterSpringOffset } from '../services/shelterConfig';
import CROP_IMAGES from '../data/cropImages';
import GlobalNavBar from '../components/GlobalNavBar';

const BLOCK_DETAIL_SCROLL_ID = 'block-detail-scrollview';

// ─── Color helpers (mirrored from BedMapScreen) ───────────────────────────────
const BED_PALETTE = [
    { bg: '#C8E6C9', text: '#1B5E20' }, { bg: '#FFF9C4', text: '#F57F17' },
    { bg: '#FFCCBC', text: '#BF360C' }, { bg: '#B2EBF2', text: '#006064' },
    { bg: '#D7CCC8', text: '#4E342E' }, { bg: '#F8BBD0', text: '#880E4F' },
    { bg: '#DCEDC8', text: '#33691E' }, { bg: '#FFE082', text: '#E65100' },
    { bg: '#B3E5FC', text: '#01579B' }, { bg: '#E1BEE7', text: '#4A148C' },
    { bg: '#F0F4C3', text: '#827717' }, { bg: '#C8F7C5', text: '#145A32' },
    { bg: '#F5CBA7', text: '#784212' }, { bg: '#D5DBDB', text: '#2C3E50' },
    { bg: '#FFDCE5', text: '#880E4F' }, { bg: '#E8D5C4', text: '#5D4037' },
];
function bedColor(bedNum) {
    return BED_PALETTE[(bedNum - 1) % BED_PALETTE.length];
}
function cropMeta(cropId) {
    return cropData.crops.find(c => c.id === cropId);
}

// Shelter extension constants (sourced from single-source shelterConfig)
const SHELTER_EXTENSION = {
    none:       { days: SHELTER_CONFIG.none.totalExtensionDays,       label: '🌿 Open',       ext: SHELTER_CONFIG.none.extBadge },
    rowCover:   { days: SHELTER_CONFIG.rowCover.totalExtensionDays,   label: '☔️ Row Cover',  ext: SHELTER_CONFIG.rowCover.extBadge },
    greenhouse: { days: SHELTER_CONFIG.greenhouse.totalExtensionDays, label: '🏡 Greenhouse', ext: SHELTER_CONFIG.greenhouse.extBadge },
};

function buildShelterProfile(farmProfile, shelterType) {
    if (!farmProfile) return farmProfile;
    const ext = SHELTER_EXTENSION[shelterType]?.days ?? 0;
    if (ext === 0) return farmProfile;
    return {
        ...farmProfile,
        frost_free_days: (farmProfile.frost_free_days ?? 180) + ext * 2,
        last_frost_date: farmProfile.last_frost_date
            ? addDays(farmProfile.last_frost_date, -ext) : farmProfile.last_frost_date,
        first_frost_date: farmProfile.first_frost_date
            ? addDays(farmProfile.first_frost_date, ext) : farmProfile.first_frost_date,
    };
}

function fmtShortDate(iso) {
    if (!iso) return null;
    const d = new Date(iso + 'T12:00:00');
    return (d.getMonth() + 1) + '/' + String(d.getDate()).padStart(2, '0');
}

// ─── Bed Row ─────────────────────────────────────────────────────────────────
function cropColor(cropId) {
    if (!cropId) return BED_PALETTE[0];
    let hash = 0; const s = String(cropId);
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) & 0xffff;
    return BED_PALETTE[hash % BED_PALETTE.length];
}
const BedRow = ({ block, bedNum, bedLengthFt, successions, shelterType, farmProfile, onPress, onLongPress, isSelected, onToggleSelect, isSelectMode }) => {
    const bc = bedColor(bedNum);
    const hasCrops = successions && successions.length > 0;

    return (
        <TouchableOpacity
            style={[styles.bedRow, { borderLeftColor: bc.text, borderLeftWidth: 3 }, isSelected && styles.bedRowSelected]}
            onPress={(e) => {
                const shift = Platform.OS === 'web' && e?.nativeEvent?.shiftKey;
                if (shift || isSelectMode || isSelected) {
                    onToggleSelect?.(bedNum, shift);
                } else {
                    onPress(bedNum);
                }
            }}
            onLongPress={() => {
                if (isSelectMode || isSelected) return;
                onLongPress?.(bedNum);
            }}
            delayLongPress={600}
            activeOpacity={0.78}
        >
            {/* Bed number + shelter badge */}
            <Text style={styles.bedLengthLabel}>{bedLengthFt}ft</Text>
            <View style={[styles.bedNumBadge, { backgroundColor: bc.bg }]}>
                <Text style={[styles.bedNumText, { color: bc.text }]}>{bedNum}</Text>
                {shelterType && shelterType !== 'none' && (
                    <Text style={styles.shelterBadge}>
                        {shelterType === 'greenhouse' ? '🏡' : '☔️'}
                    </Text>
                )}
            </View>

            {/* Compact crop chips — one line per crop, grouped by cohort date */}
            <View style={[styles.bedRowContent, { flexWrap: 'wrap', minWidth: 0, flex: 1 }]}>
                {hasCrops ? (() => {
                    const CLUSTER_THRESHOLD_MS = 5 * 86400000; // 5 days in ms
                    const sorted = [...successions].sort((a, b) => {
                        if (!a.start_date) return 1;
                        if (!b.start_date) return -1;
                        return a.start_date.localeCompare(b.start_date);
                    });
                    // Rolling cluster: group items whose start_date is within 5 days of the cohort anchor
                    const cohortMap = new Map(); // anchor ISO string → [successions]
                    const sortedKeys = [];
                    sorted.forEach(s => {
                        if (!s.start_date) {
                            const key = '__no_date__';
                            if (!cohortMap.has(key)) { cohortMap.set(key, []); sortedKeys.push(key); }
                            cohortMap.get(key).push(s);
                            return;
                        }
                        const ms = new Date(s.start_date + 'T12:00:00').getTime();
                        let matched = false;
                        for (const key of sortedKeys) {
                            if (key === '__no_date__') continue;
                            const anchorMs = new Date(key + 'T12:00:00').getTime();
                            if (Math.abs(ms - anchorMs) <= CLUSTER_THRESHOLD_MS) {
                                cohortMap.get(key).push(s);
                                matched = true;
                                break;
                            }
                        }
                        if (!matched) {
                            const key = s.start_date.slice(0, 10);
                            cohortMap.set(key, [s]);
                            sortedKeys.push(key);
                        }
                    });

                    return sortedKeys.map((dateKey, cIdx) => {
                        const crops = cohortMap.get(dateKey);
                        return (
                            <View key={`cohort-${cIdx}-${dateKey}`} style={[styles.cohortColumn, { flexShrink: 1, maxWidth: '100%', alignSelf: 'flex-start' }]}>
                                {crops.map((s, si) => {
                                    const meta = cropMeta(s.crop_id);
                                    const frac = s.coverage ?? s.coverage_fraction ?? 1;
                                    const fracLabel = frac >= 0.99 ? '1/1' : frac >= 0.74 ? '3/4' : frac >= 0.49 ? '1/2' : '1/4';

                                    let igd = 0;
                                    if (s.start_date && s.end_date) {
                                        const startMs = new Date(s.start_date + 'T12:00:00').getTime();
                                        const endMs   = new Date(s.end_date   + 'T12:00:00').getTime();
                                        igd = Math.round((endMs - startMs) / 86400000);
                                    } else {
                                        igd = (meta?.dtm ?? s.dtm ?? 0) + (meta?.harvest_window_days ?? 14);
                                    }

                                    const startStr = s.start_date ? fmtShortDate(s.start_date) : null;
                                    const endStr   = s.end_date   ? fmtShortDate(s.end_date)   : null;
                                    const cc       = cropColor(s.crop_id);

                                    const fullName  = meta?.variety ?? s.variety ?? s.crop_name ?? s.name ?? '—';
                                    const shortName = fullName.length > 13 ? fullName.slice(0, 13) + '…' : fullName;
                                    const dateRange = startStr && endStr ? `${startStr}-${endStr}` : startStr ?? '';
                                    const chipLabel = `[${fracLabel}] ${shortName}${igd ? ' ' + igd + 'IGD' : ''}${dateRange ? ' ' + dateRange : ''}`;

                                    return (
                                        <View key={`chip-${si}`} style={[styles.compactChip, { backgroundColor: cc.bg, borderColor: cc.text, maxWidth: '100%', flexShrink: 1 }]}>
                                            <Text style={[styles.compactChipText, { color: '#1e293b', flexShrink: 1 }]} numberOfLines={1}>
                                                {chipLabel}
                                            </Text>
                                        </View>
                                    );
                                })}
                            </View>
                        );
                    });
                })() : (
                    <Text style={styles.bedEmpty}>Empty — tap to plan</Text>
                )}
            </View>

            {/* Crop action button */}
            <TouchableOpacity
                style={styles.cropActionBtn}
                onPress={() => onPress(bedNum)}
                activeOpacity={0.7}
            >
                <Text style={styles.cropActionBtnText}>Crop</Text>
            </TouchableOpacity>
        </TouchableOpacity>
    );
};



// ─── Crop Detail Modal ─────────────────────────────────────────────────────────
// Shows crop info AND past field notes for this bed.
const CropDetailModal = ({
    visible, blockId, bedNum, bedLengthFt,
    successions, shelterType = 'none',
    onClose, onSaveNote,
    onAddCrop, onRemoveCrop, onUpdateCoverage, onSetShelter,
    isPickerMode = false, onPickCrop,
    selectedCropIds = []
}) => {
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [savedNotes, setSavedNotes] = useState([]);
    const [cropSearch, setCropSearch] = useState('');
    const [pendingCrop, setPendingCrop] = useState(null);

    const filteredCrops = useMemo(() => {
        const q = cropSearch.toLowerCase().trim();
        let list = cropData.crops;
        if (selectedCropIds && selectedCropIds.length > 0) {
            list = list.filter(c => selectedCropIds.includes(c.id));
        }
        return q
            ? list.filter(c => c.name.toLowerCase().includes(q))
            : list;
    }, [cropSearch, selectedCropIds]);

    React.useEffect(() => {
        if (!visible) return;
        setSaved(false);
        setNote('');
        setCropSearch('');
        const bedTag = `${blockId} Bed ${bedNum}`;
        const all = loadJournalEntries();
        setSavedNotes(all.filter(e => e.bedTag === bedTag).slice(0, 5));
    }, [visible, blockId, bedNum]);

    const handleSaveNote = () => {
        if (!note.trim()) return;
        setSaving(true);
        const bedTag = `${blockId} Bed ${bedNum}`;
        const entry = saveJournalEntry({ bedTag, text: note.trim() });
        setSavedNotes(prev => [entry, ...prev].slice(0, 5));
        setSaved(true);
        setNote('');
        setSaving(false);
        onSaveNote?.();
        setTimeout(() => setSaved(false), 2000);
    };

    const SHELTER_OPTS = [
        { key: 'none',       label: '🌿 Open',       },
        { key: 'rowCover',   label: '☔️ Row Cover', },
        { key: 'greenhouse', label: '🏡 Greenhouse', },
    ];

    return (
        <Modal
            visible={visible}
            transparent
            animationType="slide"
            onRequestClose={() => (pendingCrop ? setPendingCrop(null) : onClose?.())}
        >
            {pendingCrop ? (
                <View style={modStyles.modalContainer}>
                    <TouchableOpacity style={modStyles.backdrop} activeOpacity={1} onPress={() => setPendingCrop(null)} />
                    <View style={[modStyles.sheet, { minHeight: 0, paddingBottom: 24, paddingHorizontal: 20 }]}>
                        <Text style={[modStyles.titleRow, { textAlign: 'center', marginTop: 10 }]}>
                            What bed % should {pendingCrop?.name} fill?
                        </Text>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 20, gap: 10 }}>
                            {[
                                { value: 0.25, label: '¼' },
                                { value: 0.5,  label: '½' },
                                { value: 0.75, label: '¾' },
                                { value: 1.0,  label: 'Full' },
                            ].map(f => (
                                <TouchableOpacity
                                    key={f.value}
                                    style={{ flex: 1, paddingVertical: 14, backgroundColor: '#F4F5F0', borderRadius: 8, borderWidth: 1, borderColor: '#D7D6CB', alignItems: 'center' }}
                                    onPress={() => {
                                        const c = pendingCrop;
                                        setPendingCrop(null);
                                        onPickCrop?.({
                                            crop_id: c.id,
                                            crop_name: c.name,
                                            coverage: f.value,
                                            start_date: null, end_date: null,
                                        });
                                    }}
                                >
                                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#1B3B1A' }}>{f.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        <TouchableOpacity style={{ marginTop: 20, paddingVertical: 12, alignItems: 'center' }} onPress={() => setPendingCrop(null)}>
                            <Text style={{ fontSize: 15, fontWeight: '600', color: '#5A6454' }}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            ) : (
            <View style={modStyles.modalContainer}>
                <TouchableOpacity style={modStyles.backdrop} activeOpacity={1} onPress={onClose} />
                <View style={modStyles.sheet}>
                    <View style={modStyles.handle} />

                    {/* ─── Header ───────────────────────────────────────── */}
                    <Text style={modStyles.titleRow}>
                        Bed {bedNum}
                        <Text style={modStyles.titleSub}> · {bedLengthFt}ft</Text>
                    </Text>

                    {/* ─── Shelter toggle ─────────────────────────────── */}
                    <View style={modStyles.shelterRow}>
                        {SHELTER_OPTS.map(opt => (
                            <TouchableOpacity
                                key={opt.key}
                                style={[modStyles.shelterBtn, shelterType === opt.key && modStyles.shelterBtnActive]}
                                onPress={() => onSetShelter?.(opt.key)}
                            >
                                <Text style={[modStyles.shelterBtnText, shelterType === opt.key && modStyles.shelterBtnTextActive]}>
                                    {opt.label}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    {/* ─── Crop picker (isPickerMode) ─────────────────── */}
                    {isPickerMode ? (
                        <>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <BotanicalIcon name="feather" size={12} color={Colors.primaryGreen} />
                                <Text style={modStyles.noteLabel}>Choose a Crop</Text>
                            </View>
                            <TextInput
                                style={modStyles.noteInput}
                                value={cropSearch}
                                onChangeText={setCropSearch}
                                placeholder="Search crops…"
                                placeholderTextColor={Colors.mutedText}
                            />
                            <ScrollView style={{ flexShrink: 1, maxHeight: 300 }} contentContainerStyle={modStyles.cropGrid}
                                showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                {filteredCrops.map(crop => {
                                    const img = CROP_IMAGES[crop.id];
                                    return (
                                        <TouchableOpacity
                                            key={crop.id}
                                            style={modStyles.cropCard}
                                            onPress={() => setPendingCrop(crop)}
                                        >
                                            {img
                                                ? <RNImage source={img} style={modStyles.cropImg} resizeMode="cover" />
                                                : <Text style={{ fontSize: 28 }}>{crop.emoji ?? '🌱'}</Text>
                                            }
                                            <Text style={modStyles.cropCardName} numberOfLines={2}>{crop.name}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </>
                    ) : (
                        /* ─── Normal view: successions list + notes ─── */
                        <ScrollView showsVerticalScrollIndicator={false} style={{ flexShrink: 1 }}
                            keyboardShouldPersistTaps="handled">

                            {/* Successions */}
                            {(!successions || successions.length === 0) ? (
                                <Text style={modStyles.emptyText}>No crops planned yet for this bed.</Text>
                            ) : (
                                successions.map((s, i) => {
                                    const meta = cropMeta(s.crop_id);
                                    const frac = s.coverage ?? s.coverage_fraction ?? 1;
                                    return (
                                        <View key={i} style={modStyles.successionCard}>
                                            <View style={modStyles.successionHeader}>
                                                <Text style={modStyles.successionEmoji}>{meta?.emoji ?? '🌱'}</Text>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={modStyles.successionName}>{s.crop_name ?? s.name}</Text>
                                                    <Text style={modStyles.successionVariety}>{meta?.variety ?? s.variety ?? ''}</Text>
                                                </View>
                                                {meta?.dtm && <Text style={modStyles.dtmBadge}>{meta.dtm}d</Text>}
                                                {/* Remove button */}
                                                <TouchableOpacity
                                                    style={modStyles.removeBtn}
                                                    onPress={() => onRemoveCrop?.(i)}
                                                >
                                                    <BotanicalIcon name="x" size={12} color={Colors.dangerText} />
                                                </TouchableOpacity>
                                            </View>

                                            {/* ½ / Full coverage toggle */}
                                            <View style={modStyles.coverageRow}>
                                                <Text style={modStyles.coverageLabel}>Coverage:</Text>
                                                {[{ v: 0.5, l: '½ Bed' }, { v: 1, l: 'Full' }].map(opt => (
                                                    <TouchableOpacity
                                                        key={opt.v}
                                                        style={[modStyles.coverageBtn, Math.abs(frac - opt.v) < 0.1 && modStyles.coverageBtnActive]}
                                                        onPress={() => onUpdateCoverage?.(i, opt.v)}
                                                    >
                                                        <Text style={[modStyles.coverageBtnText, Math.abs(frac - opt.v) < 0.1 && modStyles.coverageBtnTextActive]}>
                                                            {opt.l}
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </View>

                                            {meta?.harvest_notes && (
                                                <Text style={modStyles.harvestNote}>{meta.harvest_notes}</Text>
                                            )}
                                        </View>
                                    );
                                })
                            )}

                            {/* Add Crop button */}
                            <TouchableOpacity style={modStyles.addCropBtn} onPress={onAddCrop}>
                                <Text style={modStyles.addCropBtnText}>＋ Add Crop</Text>
                            </TouchableOpacity>

                            {/* Past notes */}
                            {savedNotes.length > 0 && (
                                <View style={modStyles.pastNotesSection}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                        <BotanicalIcon name="book-open" size={12} color={Colors.primaryGreen} />
                                        <Text style={modStyles.noteLabel}>Previous Notes</Text>
                                    </View>
                                    {savedNotes.map(n => (
                                        <View key={n.id} style={modStyles.pastNoteCard}>
                                            <Text style={modStyles.pastNoteDate}>
                                                {new Date(n.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                                            </Text>
                                            <Text style={modStyles.pastNoteText}>{n.text}</Text>
                                        </View>
                                    ))}
                                </View>
                            )}
                        </ScrollView>
                    )}

                    {/* Save confirmation banner */}
                    {saved && (
                        <View style={modStyles.savedBanner}>
                            <Text style={modStyles.savedBannerText}>✓ Note saved</Text>
                        </View>
                    )}

                    {/* Quick field note (hidden in picker mode) */}
                    {!isPickerMode && (
                        <View style={modStyles.noteSection}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <BotanicalIcon name="edit-3" size={12} color={Colors.primaryGreen} />
                                <Text style={modStyles.noteLabel}>Add Field Note</Text>
                            </View>
                            <TextInput
                                style={modStyles.noteInput}
                                value={note}
                                onChangeText={setNote}
                                placeholder="Observations, pests, weather, soil…"
                                placeholderTextColor={Colors.mutedText}
                                multiline
                                maxLength={400}
                            />
                            <TouchableOpacity
                                style={[modStyles.saveBtn, (!note.trim() || saving) && modStyles.saveBtnDisabled]}
                                onPress={handleSaveNote}
                                disabled={!note.trim() || saving}
                            >
                                <Text style={modStyles.saveBtnText}>Save Note</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    <TouchableOpacity style={modStyles.closeBtn} onPress={onClose}>
                        <Text style={modStyles.closeBtnText}>Done</Text>
                    </TouchableOpacity>
                </View>
            </View>
            )}
        </Modal>
    );
};

const modStyles = StyleSheet.create({
    modalContainer: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.overlayDark },
    sheet: { backgroundColor: Colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.sm, paddingBottom: 40, maxHeight: '85%', ...Elevation.modal },
    handle: { width: 36, height: 4, backgroundColor: Colors.borderDecorative, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
    titleRow: { fontFamily: FontFamily.display, fontSize: 22, color: Colors.primaryGreen },
    titleSub: { fontFamily: FontFamily.sansRegular, fontSize: 14, color: Colors.textSecondary },

    emptyText: { fontFamily: FontFamily.sansRegular, fontSize: Typography.sm, color: Colors.textSecondary, fontStyle: 'italic', paddingVertical: Spacing.md, textAlign: 'center' },

    successionCard: { backgroundColor: Colors.inset, borderRadius: Radius.sm, padding: Spacing.sm, gap: 4, marginBottom: 6, borderWidth: 1, borderColor: Colors.borderDecorative },
    successionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    successionEmoji: { fontSize: 24 },
    successionName: { fontFamily: FontFamily.sansBold, fontSize: Typography.sm, color: Colors.primaryGreen },
    successionVariety: { fontFamily: FontFamily.sansRegular, fontSize: Typography.xs, color: Colors.textSecondary },
    dtmBadge: { fontFamily: FontFamily.sansBold, fontSize: Typography.xs, color: Colors.primaryGreen, backgroundColor: Colors.selectedBg, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, fontVariant: ['tabular-nums'] },
    harvestNote: { fontFamily: FontFamily.sansRegular, fontSize: Typography.xs, color: Colors.textPrimary, lineHeight: 16 },
    metaLine: { fontFamily: FontFamily.sansRegular, fontSize: Typography.xs, color: Colors.textSecondary, lineHeight: 16 },

    noteSection: { gap: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.borderDecorative, paddingTop: Spacing.sm },
    noteLabel: { ...TypeScale.eyebrow, color: Colors.primaryGreen, letterSpacing: 0.8 },
    noteInput: { borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm, padding: 10, fontFamily: FontFamily.sansRegular, fontSize: Typography.sm, color: Colors.textPrimary, minHeight: 72, textAlignVertical: 'top', backgroundColor: Colors.canvas },
    saveBtn: { backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm, paddingVertical: 11, alignItems: 'center' },
    saveBtnDisabled: { opacity: 0.4 },
    saveBtnText: { color: Colors.cream, fontFamily: FontFamily.sansBold, fontSize: Typography.sm },

    savedBanner: { backgroundColor: Colors.successBg, borderRadius: Radius.sm, paddingVertical: 8, alignItems: 'center', marginBottom: 4 },
    savedBannerText: { color: Colors.successText, fontFamily: FontFamily.sansBold, fontSize: Typography.sm },

    pastNotesSection: { marginTop: Spacing.sm, gap: 6, borderTopWidth: 1, borderTopColor: Colors.borderDecorative, paddingTop: Spacing.sm },
    pastNoteCard: { backgroundColor: Colors.inset, borderRadius: 6, padding: 8, gap: 2 },
    pastNoteDate: { fontFamily: FontFamily.sansSemiBold, fontSize: 10, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
    pastNoteText: { fontFamily: FontFamily.sansRegular, fontSize: Typography.xs, color: Colors.textPrimary, lineHeight: 16 },

    closeBtn: { borderWidth: 1.5, borderColor: Colors.borderDecorative, borderRadius: Radius.sm, paddingVertical: 12, alignItems: 'center', backgroundColor: Colors.canvas },
    closeBtnText: { fontFamily: FontFamily.sansSemiBold, color: Colors.textSecondary },

    // Shelter row
    shelterRow: { flexDirection: 'row', gap: 6, marginBottom: 8 },
    shelterBtn: { flex: 1, paddingVertical: 8, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: Colors.borderDecorative, backgroundColor: Colors.canvas, alignItems: 'center' },
    shelterBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    shelterBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 11, color: Colors.primaryGreen },
    shelterBtnTextActive: { color: Colors.cream },

    // Remove crop button
    removeBtn: { width: 26, height: 26, borderRadius: 13, backgroundColor: Colors.dangerBg, alignItems: 'center', justifyContent: 'center' },
    removeBtnText: { fontSize: 11, fontFamily: FontFamily.sansBold, color: Colors.dangerText },

    // Coverage toggle
    coverageRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    coverageLabel: { fontFamily: FontFamily.sansSemiBold, fontSize: 10, color: Colors.textSecondary },
    coverageBtn: { minHeight: 36, paddingVertical: 5, paddingHorizontal: 12, justifyContent: 'center', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.borderDecorative, backgroundColor: Colors.surface },
    coverageBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    coverageBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 10, color: Colors.primaryGreen },
    coverageBtnTextActive: { color: Colors.cream },

    // Add Crop button
    addCropBtn: { marginTop: 8, borderWidth: 1.5, borderColor: Colors.primaryGreen, borderRadius: Radius.sm, paddingVertical: 10, alignItems: 'center', backgroundColor: Colors.surface },
    addCropBtnText: { fontFamily: FontFamily.sansBold, fontSize: Typography.sm, color: Colors.primaryGreen },

    // Crop picker grid
    cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 8 },
    cropCard: { width: 72, alignItems: 'center', padding: 6, borderRadius: Radius.sm, backgroundColor: Colors.inset, borderWidth: 1, borderColor: Colors.borderDecorative },
    cropImg: { width: 48, height: 48, borderRadius: 6, marginBottom: 3 },
    cropCardName: { fontFamily: FontFamily.sansSemiBold, fontSize: 9, color: Colors.primaryGreen, textAlign: 'center' },

    // Bed Action Popup Modal (replaces old floating action bar)
    bedActionOverlay: {
        flex: 1,
        minHeight: '100%',
        backgroundColor: Colors.overlayDark,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 24,
    },
    bedActionPopup: {
        backgroundColor: Colors.deepForest,
        borderRadius: Radius.lg,
        paddingVertical: 24,
        paddingHorizontal: 20,
        width: '100%',
        maxWidth: 380,
        ...Elevation.modal,
    },
    bedActionTitle: {
        color: Colors.cream,
        fontFamily: FontFamily.display,
        fontSize: 20,
        textAlign: 'center',
        marginBottom: 16,
    },
    bedActionGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        justifyContent: 'center',
    },
    bedActionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: 'rgba(245,245,220,0.12)',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: Radius.sm,
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.22)',
        minWidth: 100,
    },
    bedActionBtnPaste: {
        backgroundColor: Colors.accentBg,
        borderColor: Colors.accentBg,
    },
    bedActionBtnText: {
        color: Colors.cream,
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
    },
    bedActionCancel: {
        marginTop: 18,
        paddingVertical: 12,
        alignItems: 'center',
    },
    bedActionCancelText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.textInverseMuted,
    },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function BlockDetailScreen({ navigation, route }) {
    const { block: navBlock, farmProfile, planId: routePlanId } = route?.params ?? {};

    // Always re-read the live block from storage on focus so stale nav-param
    // snapshots (e.g. from PWA navigation-state restoration) never bleed through.
    const [liveBlock, setLiveBlock] = useState(navBlock ?? null);
    useFocusEffect(useCallback(() => {
        if (!navBlock?.id) return;
        const fresh = loadBlocks().find(b => b.id === navBlock.id);
        setLiveBlock(fresh ?? navBlock);
    }, [navBlock?.id]));

    const block = liveBlock;  // single source of truth from here down
    const planId = routePlanId ?? block?.planId;

    const [selectedCropIds, setSelectedCropIds] = useState([]);
    useFocusEffect(useCallback(() => {
        setSelectedCropIds(loadPlanCrops(planId) ?? []);
    }, [planId]));
    const [side, setSide] = useState('W');
    const [bedData, setBedData] = useState({}); // { [bedNum]: { successions, shelterType } }
    const [modalBed, setModalBed] = useState(null);
    const [pickerBed, setPickerBed] = useState(null);

    const getBedSuccessions = (bedNum) => bedData[bedNum]?.successions ?? [];
    const getBedShelter     = (bedNum) => bedData[bedNum]?.shelterType ?? 'none';

    // ─── Multi-Select State ───────────────────────────────────────────────
    const [selectedBeds, setSelectedBeds] = useState([]);
    const [isSelectMode, setIsSelectMode] = useState(false);

    const handleToggleSelect = useCallback((bedNum) => {
        setSelectedBeds(prev => {
            const next = [...prev];
            const idx = next.indexOf(bedNum);
            
            if (idx >= 0) {
                next.splice(idx, 1);
            } else {
                next.push(bedNum);
            }
            
            return next;
        });
    }, []);

    // ─── Crop Manipulation ────────────────────────────────────────────────
    const handleAddCrop = (bedNum, cropEntry) => {
        setBedData(prev => {
            const existing = prev[bedNum] ?? { successions: [], shelterType: 'none' };
            const updated = { ...prev, [bedNum]: { ...existing, successions: [...existing.successions, cropEntry] } };
            saveBlockBeds(block.id, updated);
            return updated;
        });
    };

    const handleRemoveCrop = (bedNum, idx) => {
        setBedData(prev => {
            const existing = prev[bedNum] ?? { successions: [], shelterType: 'none' };
            const succs = [...existing.successions]; succs.splice(idx, 1);
            const updated = { ...prev, [bedNum]: { ...existing, successions: succs } };
            saveBlockBeds(block.id, updated);
            return updated;
        });
    };

    const handleUpdateCropCoverage = (bedNum, idx, coverage) => {
        setBedData(prev => {
            const existing = prev[bedNum] ?? { successions: [], shelterType: 'none' };
            const succs = existing.successions.map((s, i) =>
                i === idx ? { ...s, coverage, coverage_fraction: coverage } : s
            );
            const updated = { ...prev, [bedNum]: { ...existing, successions: succs } };
            saveBlockBeds(block.id, updated);
            return updated;
        });
    };

    const handleSetShelter = (bedNum, shelterType) => {
        setBedData(prev => {
            const existing = prev[bedNum] ?? { successions: [], shelterType: 'none' };
            const updated = { ...prev, [bedNum]: { ...existing, shelterType } };
            saveBlockBeds(block.id, updated);
            return updated;
        });
    };

    // ─── Bulk Action Handlers ─────────────────────────────────────────────
    const [showMimicPicker, setShowMimicPicker] = useState(false);
    const [mimicCandidates, setMimicCandidates] = useState([]);
    const [showCoverPicker, setShowCoverPicker] = useState(false);

    const handleClearSelected = () => {
        setBedData(prev => {
            const next = { ...prev };
            selectedBeds.forEach(bedNum => {
                if (next[bedNum]) {
                    next[bedNum] = { ...next[bedNum], successions: [] };
                }
            });
            saveBlockBeds(block.id, next);
            return next;
        });
        setSelectedBeds([]); setIsSelectMode(false);
    };

    const handleBulkShelter = (type) => {
        setBedData(prev => {
            const next = { ...prev };
            selectedBeds.forEach(bedNum => {
                const existing = next[bedNum] ?? { successions: [], shelterType: 'none' };
                const prevShelter = existing.shelterType ?? 'none';
                if (prevShelter === type) return;

                const delta = getShelterSpringOffset(type) - getShelterSpringOffset(prevShelter);

                let updatedSuccs = existing.successions;
                if (delta !== 0 && existing.successions.length > 0) {
                    updatedSuccs = existing.successions.map(succ => ({
                        ...succ,
                        start_date: succ.start_date ? addDays(succ.start_date, delta) : succ.start_date,
                        end_date: succ.end_date ? addDays(succ.end_date, delta) : succ.end_date
                    }));
                }

                next[bedNum] = { ...existing, shelterType: type, successions: updatedSuccs };
            });
            saveBlockBeds(block.id, next);
            return next;
        });
        setShowCoverPicker(false);
    };

    const handleMimicRequest = () => {
        // Build a deduplicated list of unique bed templates.
        // Fingerprint = sorted crop_ids joined + shelter type.
        const seen = new Set();
        const uniqueCandidates = []; // [{ bedNum, label }]
        for (let i = 1; i <= block.bedCount; i++) {
            const data = bedData[i];
            if (!data || data.successions.length === 0) continue;
            const cropKey = [...data.successions]
                .map(s => s.crop_id ?? s.crop_name ?? '')
                .sort()
                .join('|');
            const fingerprint = `${cropKey}::${data.shelterType ?? 'none'}`;
            if (seen.has(fingerprint)) continue;
            seen.add(fingerprint);
            const cropNames = data.successions.map(s => {
                const base = s.crop_name ?? s.name ?? s.crop_id ?? '?';
                const variety = s.variety ?? s.variety_name ?? s.full_name ?? null;
                return variety ? `${base} (${variety})` : base;
            }).join(', ');
            const shelterTag = data.shelterType && data.shelterType !== 'none'
                ? ` (${data.shelterType === 'greenhouse' ? '🏡 GH' : '☔ RC'})`
                : '';
            uniqueCandidates.push({ bedNum: i, label: `${cropNames}${shelterTag}` });
        }
        if (uniqueCandidates.length === 0) {
            Alert.alert("No planned beds", "There are no planned beds in this block to mimic.");
            return;
        }
        if (uniqueCandidates.length === 1) {
            executeMimic(uniqueCandidates[0].bedNum);
        } else {
            setMimicCandidates(uniqueCandidates);
            setShowMimicPicker(true);
        }
    };

    const executeMimic = (sourceBedNum) => {
        const sourceData = bedData[sourceBedNum];
        if (!sourceData) return;
        setBedData(prev => {
            const next = { ...prev };
            selectedBeds.forEach(bedNum => {
                if (bedNum !== sourceBedNum) {
                    next[bedNum] = JSON.parse(JSON.stringify(sourceData));
                }
            });
            saveBlockBeds(block.id, next);
            return next;
        });
        setShowMimicPicker(false);
        setSelectedBeds([]); setIsSelectMode(false);
    };

    const handleCopy = () => {
        const sorted = [...selectedBeds].sort((a,b)=>a-b);
        const toCopy = sorted.map(bedNum => bedData[bedNum] ?? { successions: [], shelterType: 'none' });
        setClipboardBeds(toCopy);
        setSelectedBeds([]); setIsSelectMode(false);
        if (Platform.OS !== 'web') {
            Alert.alert("Copied", `${toCopy.length} bed layouts copied!`);
        }
    };

    const handlePaste = () => {
        const clipboard = getClipboardBeds();
        if (!clipboard || clipboard.length === 0) return;
        
        const minBed = Math.min(...selectedBeds);
        setBedData(prev => {
            const next = { ...prev };
            clipboard.forEach((clipData, i) => {
                const targetBed = minBed + i;
                if (targetBed <= block.bedCount) {
                    next[targetBed] = JSON.parse(JSON.stringify(clipData));
                }
            });
            saveBlockBeds(block.id, next);
            return next;
        });
        setSelectedBeds([]); setIsSelectMode(false);
    };


    // Web scroll fix: inject CSS to force max-height + overflow-y on the bed list ScrollView
    useFocusEffect(useCallback(() => {
        if (Platform.OS !== 'web') return;
        const styleId = 'block-detail-scroll-fix';
        let styleEl = document.getElementById(styleId);
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = styleId;
            document.head.appendChild(styleEl);
        }
        styleEl.textContent = `
            #${BLOCK_DETAIL_SCROLL_ID} {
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
        setBedData(loadBlockBeds(block?.id ?? ''));
        // Clear ALL selection + modal state every time this screen gains focus.
        // On Expo Web/PWA screens are never unmounted between navigations, so
        // any state not reset here will persist when the user returns.
        setSelectedBeds([]);
        setIsSelectMode(false);
        setShowCoverPicker(false);
        setShowMimicPicker(false);
        setMimicCandidates([]);
    }, [block?.id]));

    const bedCount = block?.bedCount ?? 0;
    const hasBisectingRoad = block?.bisectingRoad?.enabled === true;
    const half = Math.ceil(bedCount / 2);

    // Only split into W/E sides when the user explicitly enabled a bisecting road
    const westBeds = hasBisectingRoad ? Array.from({ length: half }, (_, i) => i + 1) : [];
    const eastBeds = hasBisectingRoad ? Array.from({ length: bedCount - half }, (_, i) => half + i + 1) : [];
    const allBeds  = Array.from({ length: bedCount }, (_, i) => i + 1);

    // Sort beds descending by exact length when customBedLengths is available
    const sortedBeds = (beds) => {
        if (!Array.isArray(block?.customBedLengths) || block.customBedLengths.length === 0) return beds;
        return [...beds].sort((a, b) => {
            const lenA = Number(block.customBedLengths[a - 1]) || 0;
            const lenB = Number(block.customBedLengths[b - 1]) || 0;
            return lenB - lenA;
        });
    };
    const displayedBeds = sortedBeds(hasBisectingRoad ? (side === 'W' ? westBeds : eastBeds) : allBeds);

    const handleLongPress = (bedNum) => {
        // Quick shortcut: long-press opens Field Journal pre-tagged to this bed
        navigation.navigate('FieldJournal', {
            farmProfile,
            initialBedTag: `${block.name} Bed ${bedNum}`,
        });
    };

    if (!block) return null;

    return (
        <View style={styles.container}>
            <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="FarmDesigner" />
            {/* Clean light editorial page header */}
            <View style={styles.header}>
                <View style={styles.headerTitleCol}>
                    <Text style={styles.stepLabel}>FARM DESIGNER</Text>
                    <Text style={styles.heading} numberOfLines={2}>{block.name}</Text>
                </View>
                <View style={styles.headerActions}>
                    {/* Select Mode Toggle */}
                    <TouchableOpacity
                        style={[styles.editBtn, isSelectMode && styles.editBtnActive]}
                        onPress={() => {
                            setIsSelectMode(!isSelectMode);
                            if (isSelectMode) setSelectedBeds([]); // clear on exiting
                        }}
                    >
                        <Text style={[styles.editBtnText, isSelectMode && styles.editBtnTextActive]}>
                            {isSelectMode ? 'Done' : 'Select'}
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.editBtn}
                        onPress={() => navigation.navigate('BlockSetupWizard', { block, farmProfile, planId, selectedCropIds })}
                    >
                        <Text style={styles.editBtnText}>Edit</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {/* Block summary */}
            <View style={styles.summaryBar}>
                {block.familyAssignment && block.familyAssignment !== 'Mixed (no restriction)' && (
                    <Text style={styles.familyLabel}>{block.familyAssignment} — {block.name}</Text>
                )}
                <Text style={styles.summaryText}>{blockSummaryLine(block)}</Text>
                <Text style={styles.summarySubText}>
                    {block.bedWidthFt ?? 2.5}ft × {block.customBedLengths && block.customBedLengths.length > 0 ? 'Variable Length' : `${block.bedLengthFt ?? 100}ft`} beds
                    {block.bedWidthFt && block.bedLengthFt && block.bedCount
                        ? ` · ${((block.bedCount * (block.bedWidthFt ?? 2.5) * (block.bedLengthFt ?? 100)) / 43560).toFixed(3)} ac`
                        : ''}
                </Text>
            </View>

            {/* E / W side picker — only rendered when a bisecting road is enabled */}
            {hasBisectingRoad && (
                <View style={styles.sideRow}>
                    <Text style={styles.sideLabel}>↑ N</Text>
                    <View style={styles.sidePicker}>
                        {['W', 'E'].map(s => (
                            <TouchableOpacity
                                key={s}
                                style={[styles.sideBtn, side === s && styles.sideBtnActive]}
                                onPress={() => setSide(s)}
                            >
                                <Text style={[styles.sideBtnText, side === s && styles.sideBtnTextActive]}>
                                    {s} Side ({s === 'W' ? westBeds.length : eastBeds.length} beds)
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            )}

            {/* Bed list */}
            <ScrollView
                nativeID={BLOCK_DETAIL_SCROLL_ID}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 40, gap: 8, padding: Spacing.lg }}
                style={{ flex: 1 }}
                keyboardShouldPersistTaps="handled"
            >
                {displayedBeds.map(bedNum => (
                    <BedRow
                        key={bedNum}
                        block={block}
                        bedNum={bedNum}
                        bedLengthFt={block?.customBedLengths?.[bedNum - 1] ?? block?.bedLengthFt ?? '—'}
                        successions={getBedSuccessions(bedNum)}
                        shelterType={getBedShelter(bedNum)}
                        farmProfile={farmProfile}
                        isSelected={selectedBeds.includes(bedNum)}
                        isSelectMode={isSelectMode}
                        onToggleSelect={handleToggleSelect}
                        onPress={num => {
                            navigation.navigate('BedWorkspace', {
                                block,
                                farmProfile,
                                planId,
                                initialBed: num,
                                singleBedMode: true,
                                initialBedData: bedData,
                            });
                        }}
                        onLongPress={handleLongPress}
                    />
                ))}
                {displayedBeds.length === 0 && (
                    <Text style={styles.noBedsText}>No beds on {side} side.</Text>
                )}

                {/* Delete Block Button — placed at bottom of scrollable list away from bottom thumb taps */}
                {!isSelectMode && selectedBeds.length === 0 && (
                    <TouchableOpacity
                        id="block-detail-delete-btn"
                        style={styles.deleteBlockBtn}
                        onPress={() => {
                            if (Platform.OS === 'web') {
                                if (typeof window !== 'undefined' && window.confirm(`Delete "${block.name}"? This cannot be undone.`)) {
                                    deleteBlock(block.id);
                                    navigation.goBack();
                                }
                            } else {
                                Alert.alert(
                                    'Delete Block',
                                    `Delete "${block.name}"? This cannot be undone.`,
                                    [
                                        { text: 'Cancel', style: 'cancel' },
                                        {
                                            text: 'Delete', style: 'destructive', onPress: () => {
                                                deleteBlock(block.id);
                                                navigation.goBack();
                                            }
                                        },
                                    ]
                                );
                            }
                        }}
                    >
                        <BotanicalIcon name="trash-2" size={15} color={Colors.dangerText} />
                        <Text style={styles.deleteBlockBtnText}>Delete Block</Text>
                    </TouchableOpacity>
                )}
            </ScrollView>

            {/* Crop detail modal */}
            <CropDetailModal
                visible={modalBed !== null}
                blockId={block.id}
                bedNum={modalBed}
                bedLengthFt={block?.customBedLengths?.[modalBed - 1] ?? block?.bedLengthFt ?? 100}
                successions={modalBed !== null ? getBedSuccessions(modalBed) : []}
                shelterType={modalBed !== null ? getBedShelter(modalBed) : 'none'}
                onClose={() => setModalBed(null)}
                onSaveNote={() => {}}
                onAddCrop={() => {
                    const bedNum = modalBed;
                    setModalBed(null);
                    setTimeout(() => setPickerBed(bedNum), 300);
                }}
                onRemoveCrop={(idx) => { handleRemoveCrop(modalBed, idx); }}
                onUpdateCoverage={(idx, coverage) => { if (modalBed !== null) handleUpdateCropCoverage(modalBed, idx, coverage); }}
                onSetShelter={(s) => { if (modalBed !== null) handleSetShelter(modalBed, s); }}
            />

            {/* Crop Picker Modal */}
            {pickerBed !== null && (
                <CropDetailModal
                    visible={true}
                    blockId={block.id}
                    bedNum={pickerBed}
                    bedLengthFt={block.bedLengthFt}
                    successions={[]}
                    shelterType={getBedShelter(pickerBed)}
                    onClose={() => setPickerBed(null)}
                    onSaveNote={() => {}}
                    onAddCrop={() => {}}
                    onRemoveCrop={() => {}}
                    onSetShelter={(s) => handleSetShelter(pickerBed, s)}
                    isPickerMode={true}
                    selectedCropIds={selectedCropIds}
                    onPickCrop={(cropEntry) => { handleAddCrop(pickerBed, cropEntry); setPickerBed(null); }}
                />
            )}

            {/* Bed Action Modal — replaces the old positional floating bar */}
            <Modal
                visible={selectedBeds.length > 0}
                transparent
                animationType="fade"
                onRequestClose={() => { setSelectedBeds([]); setIsSelectMode(false); }}
            >
                <TouchableOpacity
                    style={modStyles.bedActionOverlay}
                    activeOpacity={1}
                    onPress={() => { setSelectedBeds([]); setIsSelectMode(false); }}
                >
                    <TouchableOpacity activeOpacity={1} onPress={e => e.stopPropagation()}>
                        <View style={modStyles.bedActionPopup}>
                            <Text style={modStyles.bedActionTitle}>{selectedBeds.length} Bed{selectedBeds.length > 1 ? 's' : ''} Selected</Text>
                            <View style={modStyles.bedActionGrid}>
                                <TouchableOpacity style={modStyles.bedActionBtn} onPress={() => { setShowCoverPicker(true); }}>
                                    <BotanicalIcon name="shield" size={14} color={Colors.cream} />
                                    <Text style={modStyles.bedActionBtnText}>Cover</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={modStyles.bedActionBtn} onPress={handleClearSelected}>
                                    <BotanicalIcon name="x" size={14} color={Colors.cream} />
                                    <Text style={modStyles.bedActionBtnText}>Clear</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={modStyles.bedActionBtn} onPress={handleMimicRequest}>
                                    <BotanicalIcon name="layers" size={14} color={Colors.cream} />
                                    <Text style={modStyles.bedActionBtnText}>Mimic</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={modStyles.bedActionBtn} onPress={handleCopy}>
                                    <BotanicalIcon name="copy" size={14} color={Colors.cream} />
                                    <Text style={modStyles.bedActionBtnText}>Copy</Text>
                                </TouchableOpacity>
                                {(getClipboardBeds()?.length > 0) && (
                                    <TouchableOpacity style={[modStyles.bedActionBtn, modStyles.bedActionBtnPaste]} onPress={handlePaste}>
                                        <BotanicalIcon name="clipboard" size={14} color={Colors.textInverse} />
                                        <Text style={[modStyles.bedActionBtnText, { color: Colors.textInverse }]}>Paste</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                            <TouchableOpacity
                                style={modStyles.bedActionCancel}
                                onPress={() => { setSelectedBeds([]); setIsSelectMode(false); }}
                            >
                                <Text style={modStyles.bedActionCancelText}>Dismiss</Text>
                            </TouchableOpacity>
                        </View>
                    </TouchableOpacity>
                </TouchableOpacity>
            </Modal>

            {/* Cover Picker Modal for Bulk */}
            <Modal visible={showCoverPicker} transparent animationType="fade" onRequestClose={() => setShowCoverPicker(false)}>
                <View style={modStyles.modalContainer}>
                    <View style={modStyles.sheet}>
                        <Text style={[modStyles.titleRow, { textAlign: 'center', marginBottom: 12 }]}>Set Cover for {selectedBeds.length} Beds</Text>
                        <View style={{ flexDirection: 'column', gap: 10 }}>
                            {[{ key: 'none', label: '🌿 Open' }, { key: 'rowCover', label: '☔️ Row Cover' }, { key: 'greenhouse', label: '🏡 Greenhouse' }].map(opt => (
                                <TouchableOpacity
                                    key={opt.key}
                                    style={{ paddingVertical: 14, backgroundColor: '#F4F5F0', borderRadius: 8, borderWidth: 1, borderColor: '#D7D6CB', alignItems: 'center' }}
                                    onPress={() => handleBulkShelter(opt.key)}
                                >
                                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#1B3B1A' }}>{opt.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        <TouchableOpacity style={{ marginTop: 20, paddingVertical: 12, alignItems: 'center' }} onPress={() => setShowCoverPicker(false)}>
                            <Text style={{ fontSize: 15, fontWeight: '600', color: '#9CA3AF' }}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Mimic Picker Modal */}
            <Modal visible={showMimicPicker} transparent animationType="fade" onRequestClose={() => setShowMimicPicker(false)}>
                <View style={modStyles.modalContainer}>
                    <View style={modStyles.sheet}>
                        <Text style={[modStyles.titleRow, { textAlign: 'center', marginBottom: 12 }]}>Which bed template should they mimic?</Text>
                        <ScrollView style={{maxHeight: 340}} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 4 }}>
                            {[...mimicCandidates].sort((a, b) => a.bedNum - b.bedNum).map(({ bedNum, label }) => (
                                <TouchableOpacity
                                    key={bedNum}
                                    style={{ width: '48%', minHeight: 80, paddingVertical: 12, paddingHorizontal: 10, backgroundColor: '#F4F5F0', borderRadius: 8, borderWidth: 1, borderColor: '#D7D6CB', alignItems: 'center', justifyContent: 'space-between' }}
                                    onPress={() => executeMimic(bedNum)}
                                >
                                    <Text numberOfLines={2} ellipsizeMode="tail" style={{ fontSize: 15, fontWeight: '800', color: '#1B3B1A', textAlign: 'center', flexShrink: 1 }}>{label}</Text>
                                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#6B7280', marginTop: 6 }}>from Bed {bedNum}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <TouchableOpacity style={{ marginTop: 20, paddingVertical: 12, alignItems: 'center' }} onPress={() => setShowMimicPicker(false)}>
                            <Text style={{ fontSize: 15, fontWeight: '600', color: '#9CA3AF' }}>Cancel</Text>
                        </TouchableOpacity>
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
    deleteBlockBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: Spacing.xl, marginBottom: Spacing.md, minHeight: 44, paddingVertical: 13, backgroundColor: Colors.dangerBg, borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(158,31,31,0.3)' },
    deleteBlockBtnText: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.dangerText },


    header: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.sm,
        paddingTop: Spacing.md, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm + 2,
        backgroundColor: Colors.canvas,
    },
    headerTitleCol: { flex: 1, minWidth: 160 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    stepLabel: { ...TypeScale.eyebrow, color: Colors.textSecondary },
    heading: { ...TypeScale.pageTitleMobile, color: Colors.primaryGreen },
    editBtn: {
        minHeight: 40, justifyContent: 'center', alignItems: 'center',
        backgroundColor: Colors.surface, paddingVertical: 8, paddingHorizontal: 16,
        borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.borderDecorative,
    },
    editBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    editBtnText: { color: Colors.primaryGreen, fontFamily: FontFamily.sansSemiBold, fontSize: 13 },
    editBtnTextActive: { color: Colors.cream },

    summaryBar: { backgroundColor: Colors.inset, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm + 2, gap: 2, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative },
    summaryText: { fontFamily: FontFamily.sansSemiBold, fontSize: Typography.xs, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    familyBadge: { fontFamily: FontFamily.sansBold, fontSize: 9, color: Colors.accentText },
    familyLabel: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.accentText, letterSpacing: 0.2 },
    summarySubText: { fontFamily: FontFamily.sansRegular, fontSize: Typography.xs, color: Colors.textSecondary, marginTop: 1, fontVariant: ['tabular-nums'] },

    sideRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, gap: Spacing.sm },
    sideLabel: { fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.textSecondary, width: 28 },
    sidePicker: { flex: 1, flexDirection: 'row', gap: 6 },
    sideBtn: { flex: 1, paddingVertical: 8, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: Colors.borderDecorative, backgroundColor: Colors.surface, alignItems: 'center' },
    sideBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    sideBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: Typography.xs, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    sideBtnTextActive: { color: Colors.cream },

    coverageStackGroup: { gap: 2, marginBottom: 4 },
    stackDateLabel: { fontFamily: FontFamily.sansSemiBold, fontSize: 8, color: Colors.textSecondary, marginBottom: 1, fontVariant: ['tabular-nums'] },
    coverageBarRow: { height: 20, backgroundColor: Colors.inset, borderRadius: 4, overflow: 'hidden', width: '100%', marginBottom: 2 },
    coverageBarFill: { height: '100%', borderRadius: 4, minWidth: 40, paddingHorizontal: 5, justifyContent: 'center' },
    coverageBarText: { fontFamily: FontFamily.sansBold, fontSize: 9, lineHeight: 20 },
    shelterBadge: { fontSize: 9, marginTop: 2 },
    seasonStrip: { alignItems: 'flex-end', gap: 2 },
    seasonItem: { fontFamily: FontFamily.sansRegular, fontSize: 9, color: Colors.textSecondary },
    seasonLabel: { fontFamily: FontFamily.sansBold, color: Colors.primaryGreen },
    seasonRemaining: { borderRadius: 8, paddingHorizontal: 5, paddingVertical: 2 },
    seasonRemainingText: { fontFamily: FontFamily.sansBold, fontSize: 9, fontVariant: ['tabular-nums'] },
    bedLengthLabel: { fontFamily: FontFamily.sansMedium, fontSize: 10, color: Colors.textSecondary, marginBottom: 2, fontVariant: ['tabular-nums'] },
    bedRow: {
        backgroundColor: Colors.surface, borderRadius: Radius.md,
        borderWidth: 1, borderColor: Colors.borderDecorative,
        paddingHorizontal: Spacing.md, paddingVertical: 11, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
        ...Elevation.subtle,
    },
    bedRowSelected: {
        backgroundColor: Colors.selectedBg,
        borderWidth: 2,
        borderColor: Colors.selectedBorder,
    },
    bedNumBadge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
    bedNumText: { fontFamily: FontFamily.sansBold, fontSize: 13, fontVariant: ['tabular-nums'] },
    bedRowContent: { flex: 1, flexDirection: 'row', flexWrap: 'nowrap', gap: 6, alignItems: 'flex-start' },
    chipsWrap: { flexDirection: 'row', gap: 6 },

    // ─── Compact Timeline Chip Styles ────────────────────────────────────────
    cohortColumn: { flexDirection: 'column', gap: 4 },
    compactChip: {
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 3,
    },
    compactChipText: { fontFamily: FontFamily.sansSemiBold, fontSize: 10, letterSpacing: 0.1, fontVariant: ['tabular-nums'] },
    cropActionBtn: {
        borderWidth: 1.5,
        borderColor: Colors.primaryGreen,
        backgroundColor: Colors.canvas,
        borderRadius: 6,
        paddingHorizontal: 9,
        paddingVertical: 5,
        justifyContent: 'center',
        alignSelf: 'center',
        minWidth: 46,
        alignItems: 'center',
    },
    cropActionBtnText: { fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.primaryGreen },

    // ─── Legacy / other ───────────────────────────────────────────────────────
    bedDiagramRow: {
        flexDirection: 'column',
        justifyContent: 'center', alignItems: 'flex-start',
        paddingHorizontal: 8, paddingVertical: 4,
        overflow: 'hidden', borderRadius: 6,
    },
    bedDiagramRowName: { fontFamily: FontFamily.sansBold, fontSize: 10, lineHeight: 14 },
    successionChip: {
        paddingHorizontal: 8, paddingVertical: 4,
        borderRadius: Radius.full,
        borderWidth: 1,
    },
    successionChipText: { fontFamily: FontFamily.sansSemiBold, fontSize: 10, letterSpacing: 0.1 },
    bedChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
    miniChip: { backgroundColor: Colors.inset, borderRadius: Radius.full, paddingVertical: 2, paddingHorizontal: 7 },
    miniChipText: { fontFamily: FontFamily.sansSemiBold, fontSize: 9, color: Colors.primaryGreen },
    bedSubtext: { fontFamily: FontFamily.sansRegular, fontSize: 9, color: Colors.textSecondary },
    bedSuccessionLine: { fontFamily: FontFamily.sansBold, fontSize: 9, color: Colors.primaryGreen, lineHeight: 13 },
    bedEmpty: { fontFamily: FontFamily.sansRegular, fontSize: Typography.xs, color: Colors.textSecondary, fontStyle: 'italic' },
    chevron: { fontSize: 18, color: Colors.textSecondary, marginTop: 4 },

    noBedsText: { fontFamily: FontFamily.sansRegular, fontSize: Typography.sm, color: Colors.textSecondary, fontStyle: 'italic', textAlign: 'center', paddingVertical: 32 },
});



