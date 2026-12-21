import { Brand, e, Link } from '../components/ui/Entry';
import { Choice, m } from '../components/ui/Market';
/**
 * VisualBedLayoutScreen.js
 * ════════════════════════
 * Interactive top-down canvas where you drag, rotate, and assign crops to
 * individual garden beds.
 *
 * Features:
 *   • Add beds (4×8 default, customisable) via toolbar
 *   • Drag beds freely on canvas; snap to 12" grid on release
 *   • Tap/click a bed to select it → rotate (90°), delete, or assign a crop
 *   • Crop picker slides up showing photorealistic images from CROP_IMAGES
 *   • Crop image + name rendered inside each bed rect
 *   • North compass rose + ruler grid dots
 *   • Scroll-wheel zoom + click-drag pan
 *   • Full undo stack (10 steps, Cmd+Z / button)
 *   • Layout saved to localStorage on every change
 *   • Can be launched from BedWorkspaceScreen or GardenSpacePlanner Step 2
 *
 * Web-only canvas: on native, we show an upgrade message.
 */
import React, {
    useEffect, useRef, useState, useCallback, useMemo,
} from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, Platform, Modal, Alert,
    ScrollView, Image as RNImage, TextInput, useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { PlanColors as Colors, Typography, FontFamily, TypeScale, Spacing, Radius, Elevation } from '../theme';
import { BotanicalIcon } from '../components/ui';
import { saveBedLayout, loadBedLayout } from '../services/persistence';
import { getBadCompanionWarning } from '../services/companionService';
import CompanionAlertBanner from '../components/CompanionAlertBanner';
import HomeLogoButton from '../components/HomeLogoButton';
import CROP_IMAGES from '../data/cropImages';
import CROPS_DATA from '../data/crops.json';

const ALL_CROPS = (CROPS_DATA.crops ?? []).filter(c => c.category !== 'Cover Crop');

// ─── Constants ────────────────────────────────────────────────────────────────
const PX_PER_FT = 8;          // 8 canvas pixels per foot
const MIN_ZOOM  = 0.6;
const MAX_ZOOM  = 4.0;
const UNDO_LIMIT = 50;

// Snap grid presets (feet). User scrolls through these in the sidebar.
const SNAP_PRESETS = [
    { label: '0 ft',  ft: 0   },
    { label: '10 ft', ft: 10 },
    { label: '5 ft',  ft: 5  },
    { label: '2 ft',  ft: 2  },
    { label: '1 ft',  ft: 1  },
    { label: '6 in',  ft: 0.5 },
];
const DEFAULT_SNAP_FT = 1;
const SNAP_PX = DEFAULT_SNAP_FT * PX_PER_FT; // 8 px — 1 foot in canvas pixels (used by grid and row-count calculations)

// Dynamic snap helper: rounds val to the nearest multiple of snapFt in canvas pixels.
// When snapFt = 0 ("Free" preset) the value is returned as-is — no grid alignment.
function snapTo(val, snapFt) {
    if (!snapFt) return val;  // 0 ft = free positioning
    const snapPx = snapFt * PX_PER_FT;
    return Math.round(val / snapPx) * snapPx;
}

const BED_DEFAULT_W_FT = 4;
const BED_DEFAULT_H_FT = 8;

const GROUND_COLOR   = Colors.inset;
const GRID_COLOR     = Colors.inset;
const PATH_COLOR     = Colors.warningText;   // access-path strip colour
const BOUNDARY_COLOR = Colors.primaryGreen;   // space boundary outline
const BED_FILL       = Colors.successBg;
const BED_STROKE     = Colors.primaryGreen;
const SELECT_STROKE  = Colors.accentText;
const TEXT_COLOR     = Colors.primaryGreen;

// Per-row crop strip colours (up to 8 rows; repeats)
const ROW_COLORS = [
    Colors.successText, // light green
    Colors.warningBg, // golden
    Colors.dangerBg, // coral
    Colors.infoBg, // sky blue
    Colors.infoBg, // lavender
    Colors.successText, // mint
    Colors.accentSoft, // peach
    Colors.infoBg, // pale blue
];

// Backwards-compat alias at 1-ft granularity (used in initial bed placement only)
function snap(val) { return snapTo(val, DEFAULT_SNAP_FT); }

// ─── Overlap resolver ─────────────────────────────────────────────────────────
// Nudges a moved bed away from all overlapping beds, respecting the minGapFt
// margin and clamping to the space boundary. Iterates until fully settled
// (no remaining overlaps) or until MAX_ITER to prevent infinite loops.
//
// KEY: All math is done in VISUAL coordinates (the actual on-screen extents)
// regardless of rotation. Stored (x,y) tracks the unrotated TL — so we
// convert in at the start and convert back out at the end.
function resolveOverlap(movedId, rawX, rawY, beds, spaceInfo, minGapFt = 1) {
    const movedBed = beds.find(b => b.id === movedId);
    if (!movedBed) return { x: rawX, y: rawY };
    const gapPx = minGapFt * PX_PER_FT;
    const { w: mw, h: mh } = bedPxVisual(movedBed);
    const { ox: mox, oy: moy } = visualOffset(movedBed);

    // Work in visual-TL coordinates
    let vl = rawX + mox;
    let vt = rawY + moy;

    // Clamp visual extents to space boundary
    if (spaceInfo) {
        vl = Math.max(0, Math.min(vl, spaceInfo.wPx - mw));
        vt = Math.max(0, Math.min(vt, spaceInfo.hPx - mh));
    }

    // Convergence loop: iterate until no overlap remains or safety cap hit
    const MAX_ITER = 20;
    for (let iter = 0; iter < MAX_ITER; iter++) {
        let anyOverlap = false;
        for (const other of beds) {
            if (other.id === movedId) continue;
            const ob = bedBoundsFromStored(other);
            const overlapX = vl < ob.right  + gapPx && vl + mw + gapPx > ob.left;
            const overlapY = vt < ob.bottom + gapPx && vt + mh + gapPx > ob.top;
            if (!overlapX || !overlapY) continue;
            anyOverlap = true;
            // Nudge in the axis requiring least movement
            const pushRight = ob.right  + gapPx - vl;
            const pushLeft  = vl + mw   + gapPx - ob.left;
            const pushDown  = ob.bottom + gapPx - vt;
            const pushUp    = vt + mh   + gapPx - ob.top;
            const minH = Math.min(pushRight, pushLeft);
            const minV = Math.min(pushDown,  pushUp);
            if (minH <= minV) {
                vl = pushRight <= pushLeft ? ob.right + gapPx : ob.left - mw - gapPx;
            } else {
                vt = pushDown <= pushUp ? ob.bottom + gapPx : ob.top - mh - gapPx;
            }
            // Re-clamp after each nudge
            if (spaceInfo) {
                vl = Math.max(0, Math.min(vl, spaceInfo.wPx - mw));
                vt = Math.max(0, Math.min(vt, spaceInfo.hPx - mh));
            }
        }
        if (!anyOverlap) break;
    }

    // Convert visual TL back to stored position
    return { x: vl - mox, y: vt - moy };
}

function bedPx(bed) {
    return {
        w: (bed.wFt ?? BED_DEFAULT_W_FT) * PX_PER_FT,
        h: (bed.hFt ?? BED_DEFAULT_H_FT) * PX_PER_FT,
    };
}

// Returns the VISUAL on-screen footprint of the bed, accounting for rotation.
// Use this for boundary clamping and overlap detection.
// The canvas draw code applies the rotation via ctx.rotate() and uses the
// unswapped bedPx() dimensions — so bedPx() itself must NOT swap.
function bedPxVisual(bed) {
    const { w, h } = bedPx(bed);
    // E/W beds are stored as rotation:90; at 90° or 270° the w/h axes are swapped
    const rot = Math.abs((bed.rotation ?? 0) % 180);
    return rot === 90 ? { w: h, h: w } : { w, h };
}
// Returns the delta from stored (bed.x, bed.y) to the visual top-left corner.
// For N/S beds the stored position IS the visual TL (no offset).
// For E/W (90°/270°) beds the rotation anchor shifts the visual origin:
//   offset_x = (wPx - hPx) / 2,  offset_y = (hPx - wPx) / 2
function visualOffset(bed) {
    const rot = Math.abs((bed.rotation ?? 0) % 180);
    if (rot !== 90) return { ox: 0, oy: 0 };
    const wPx = (bed.wFt ?? BED_DEFAULT_W_FT) * PX_PER_FT;
    const hPx = (bed.hFt ?? BED_DEFAULT_H_FT) * PX_PER_FT;
    return { ox: (wPx - hPx) / 2, oy: (hPx - wPx) / 2 };
}

// Visual axis-aligned bounding box of a bed in screen/canvas space.
function bedBoundsFromStored(bed) {
    const { w, h } = bedPxVisual(bed);
    const { ox, oy } = visualOffset(bed);
    const left = (bed.x ?? 0) + ox;
    const top  = (bed.y ?? 0) + oy;
    return { left, top, right: left + w, bottom: top + h };
}

function roundRect(ctx, x, y, w, h, r = 6) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
}

function makeId() {
    return `bed_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}
// Cell colour palette (shared by canvas draw + CellGridOverlay)
const CELL_COLORS = [
    Colors.successText,Colors.warningBg,Colors.dangerBg,Colors.infoBg,
    Colors.infoBg,Colors.successText,Colors.accentSoft,Colors.infoBg,
    Colors.warningText,Colors.infoBg,Colors.infoBg,Colors.accentSoft,
];
// Deterministic colour per cropId — same crop always gets same colour
function cropColor(cropId) {
    if (!cropId) return null;
    let h = 0;
    for (let i = 0; i < cropId.length; i++) h = (h * 31 + cropId.charCodeAt(i)) >>> 0;
    return CELL_COLORS[h % CELL_COLORS.length];
}

// ─── Build visual beds from BedWorkspace succession plan ──────────────────────
// Converts { bedNum: [{ crop_id, crop_name, ... }] } into canvas bed objects.
// Each bed is color-striped horizontally by succession — the first crop fills the
// top rows, second crop the next rows, etc. Positioned in a cols×rows grid.
function buildBedsFromSuccessions(bedSuccessions, layout) {
    const { cols = 4, rowsCount = 2, bedW = 4, bedH = 8, pathW = 2 } = layout;
    const bedWPx  = bedW  * PX_PER_FT;
    const bedHPx  = bedH  * PX_PER_FT;
    const pathWPx = pathW * PX_PER_FT;
    const numCols = Math.round(bedW);   // cells across bed (4 for 4ft wide)
    const numRows = Math.round(bedH);   // cells along bed  (8 for 8ft long)

    const beds = [];
    const bedNums = Object.keys(bedSuccessions)
        .map(Number)
        .filter(n => (bedSuccessions[n] ?? []).some(s => s.crop_id))
        .sort((a, b) => a - b);

    bedNums.forEach((bedNum, idx) => {
        const successions = (bedSuccessions[bedNum] ?? []).filter(s => s.crop_id);

        // Grid position: left-to-right, top-to-bottom
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = snap(col * (bedWPx + pathWPx) + pathWPx / 2);
        const y = snap(row * (bedHPx + pathWPx) + pathWPx / 2);

        // Paint cells: divide the bed rows evenly among successions
        const cells = {};
        if (successions.length > 0) {
            const rowsPerSucc = Math.ceil(numRows / successions.length);
            successions.forEach((s, sIdx) => {
                const startRow = sIdx * rowsPerSucc;
                const endRow   = Math.min(startRow + rowsPerSucc, numRows);
                for (let r = startRow; r < endRow; r++) {
                    for (let c = 0; c < numCols; c++) {
                        cells[`${c}_${r}`] = s.crop_id;
                    }
                }
            });
        }

        beds.push({
            id: makeId(),
            label: bedNum,
            x,
            y,
            rotation: 0,
            wFt: bedW,
            hFt: bedH,
            cropId: successions[0]?.crop_id ?? null,
            cells,
        });
    });

    return beds;
}

// ─── Cell-Grid Crop Overlay ───────────────────────────────────────────────────
// Modal that shows a 1ft×1ft grid over the selected bed for crop-cell painting.
function CellGridOverlay({ visible, bed, onAssignCell, onClose }) {
    const [pickingCell, setPickingCell] = useState(null);
    const [search, setSearch] = useState('');
    const filtered = useMemo(() => {
        const q = search.toLowerCase().trim();
        return q ? ALL_CROPS.filter(c => c.name.toLowerCase().includes(q)) : ALL_CROPS;
    }, [search]);

    if (!bed) return null;
    const cols  = Math.max(1, Math.round(bed.wFt ?? BED_DEFAULT_W_FT));
    const rows  = Math.max(1, Math.round(bed.hFt ?? BED_DEFAULT_H_FT));
    const cells = bed.cells ?? {};
    const CELL_PX = Math.max(36, Math.min(58, Math.floor(280 / Math.max(cols, rows))));

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={cgo.backdrop}>
                <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
                <View style={cgo.panel}>
                    <View style={cgo.panelHeader}>
                        <Text style={cgo.panelTitle}>Bed {bed.label} — {bed.wFt ?? 4}×{bed.hFt ?? 8} ft</Text>
                        <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
                            <BotanicalIcon name="x" size={20} color={Colors.textSecondary} />
                        </TouchableOpacity>
                    </View>
                    {pickingCell === null ? (
                        <>
                            <Text style={cgo.hint}>Tap any 1ft×1ft cell to assign a crop · N is top</Text>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                                <ScrollView showsVerticalScrollIndicator={false}>
                                    <View>
                                        <View style={{ flexDirection: 'row', marginLeft: 24, marginBottom: 2 }}>
                                            {Array.from({ length: cols }, (_, c) => (
                                                <Text key={c} style={[cgo.axisLabel, { width: CELL_PX }]}>{c + 1}′</Text>
                                            ))}
                                        </View>
                                        {Array.from({ length: rows }, (_, r) => (
                                            <View key={r} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                                                <Text style={cgo.axisLabel}>{r + 1}′</Text>
                                                {Array.from({ length: cols }, (_, c) => {
                                                    const key   = `${c}_${r}`;
                                                    const cropId = cells[key];
                                                    const crop  = ALL_CROPS.find(x => x.id === cropId);
                                                    const img   = crop ? CROP_IMAGES[crop.id] : null;
                                                    const bg    = cropColor(cropId) ?? Colors.warningBg;
                                                    return (
                                                        <TouchableOpacity
                                                            key={c}
                                                            style={[cgo.cell, { width: CELL_PX, height: CELL_PX, backgroundColor: bg }]}
                                                            onPress={() => { setSearch(''); setPickingCell({ col: c, row: r }); }}
                                                        >
                                                            {img
                                                                ? <RNImage source={img} style={{ width: CELL_PX - 10, height: CELL_PX - 10, borderRadius: 4 }} resizeMode="cover" />
                                                                : crop ? <Text style={{ fontSize: Math.max(12, CELL_PX / 4) }}>{(crop.name || 'Crop').slice(0, 1)}</Text>
                                                                : null
                                                            }
                                                        </TouchableOpacity>
                                                    );
                                                })}
                                            </View>
                                        ))}
                                    </View>
                                </ScrollView>
                            </ScrollView>
                            {Object.keys(cells).length > 0 && (
                                <View style={cgo.legend}>
                                    {[...new Set(Object.values(cells).filter(Boolean))].map(cId => {
                                        const crop = ALL_CROPS.find(x => x.id === cId);
                                        if (!crop) return null;
                                        return (
                                            <View key={cId} style={cgo.legendItem}>
                                                <View style={[cgo.legendSwatch, { backgroundColor: cropColor(cId) }]} />
                                                <Text style={cgo.legendLabel}>{(crop.name || 'Crop').slice(0, 1)} {crop.name}</Text>
                                            </View>
                                        );
                                    })}
                                </View>
                            )}
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                                <TouchableOpacity style={cgo.clearBtn} onPress={() => onAssignCell('__clear__', null)}>
                                    <Text style={cgo.clearBtnText}>Clear all</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={cgo.doneBtn} onPress={onClose}>
                                    <Text style={cgo.doneBtnText}>Done</Text>
                                </TouchableOpacity>
                            </View>
                        </>
                    ) : (
                        <>
                            <TouchableOpacity onPress={() => setPickingCell(null)} style={{ marginBottom: 8 }}>
                                <Text style={{ color: Colors.primaryGreen, fontWeight: '700', fontSize: 14 }}>‹ Back to grid</Text>
                            </TouchableOpacity>
                            <Text style={cgo.panelTitle}>
                                Cell ({pickingCell.col + 1}ft, {pickingCell.row + 1}ft) — pick a crop
                            </Text>
                            <TextInput
                                style={cgo.search} value={search} onChangeText={setSearch}
                                placeholder="Search crops…" placeholderTextColor={Colors.textSecondary}
                                clearButtonMode="while-editing"
                            />
                            <ScrollView style={{ flex: 1 }} contentContainerStyle={cgo.cropGrid}>
                                <TouchableOpacity style={cgo.cropCard} onPress={() => { onAssignCell(`${pickingCell.col}_${pickingCell.row}`, null); setPickingCell(null); }}>
                                    <View style={cgo.clearIcon}><Text style={{ fontSize: 26 }}></Text></View>
                                    <Text style={cgo.cropName}>Clear</Text>
                                </TouchableOpacity>
                                {filtered.map(crop => {
                                    const img    = CROP_IMAGES[crop.id];
                                    const curKey = `${pickingCell.col}_${pickingCell.row}`;
                                    const isSel  = cells[curKey] === crop.id;
                                    return (
                                        <TouchableOpacity
                                            key={crop.id}
                                            style={[cgo.cropCard, isSel && cgo.cropCardSel]}
                                            onPress={() => { onAssignCell(`${pickingCell.col}_${pickingCell.row}`, crop.id); setPickingCell(null); }}
                                        >
                                            {img ? <RNImage source={img} style={cgo.cropImg} resizeMode="cover" /> : <Text style={{ fontSize: 26 }}>{(crop.name || 'Crop').slice(0, 1)}</Text>}
                                            <Text style={cgo.cropName} numberOfLines={1}>{crop.name}</Text>
                                            {isSel && <View style={cgo.check}><Text style={{ color: Colors.surface, fontSize: 12, fontWeight: '800' }}><BotanicalIcon name="check" size={14} color={Colors.textInverse} /></Text></View>}
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </>
                    )}
                </View>
            </View>
        </Modal>
    );
}

const cgo = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: Colors.scrim, justifyContent: 'center', alignItems: 'center', padding: 12 },
    panel: { backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 18, width: '100%', maxWidth: 500, maxHeight: '92%', borderWidth: 1, borderColor: Colors.borderDecorative, ...Elevation.modal },
    panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    panelTitle: { fontFamily: FontFamily.display, fontSize: 18, color: Colors.primaryGreen, flex: 1, marginRight: 8 },
    closeBtn: { fontSize: 26, color: Colors.textSecondary, lineHeight: 28 },
    hint: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, marginBottom: 10, fontStyle: 'italic' },
    axisLabel: { width: 24, fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.textSecondary, textAlign: 'center', fontVariant: ['tabular-nums'] },
    cell: { minWidth: 36, minHeight: 36, borderWidth: 1, borderColor: Colors.borderDecorative, borderRadius: 4, margin: 1, alignItems: 'center', justifyContent: 'center' },
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    legendSwatch: { width: 10, height: 10, borderRadius: 3 },
    legendLabel: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen },
    clearBtn: { flex: 1, padding: 10, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: Colors.dangerText, backgroundColor: Colors.dangerBg, alignItems: 'center' },
    clearBtnText: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.dangerText },
    doneBtn: { flex: 2, padding: 10, borderRadius: Radius.sm, backgroundColor: Colors.primaryGreen, alignItems: 'center' },
    doneBtnText: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.textInverse },
    search: { borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm, padding: 10, fontFamily: FontFamily.sansRegular, fontSize: 16, color: Colors.textPrimary, marginBottom: 10, backgroundColor: Colors.canvas },
    cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 20 },
    cropCard: { width: 74, alignItems: 'center', padding: 6, borderRadius: Radius.sm, backgroundColor: Colors.inset, borderWidth: 1.5, borderColor: 'transparent' },
    cropCardSel: { borderColor: Colors.primaryGreen, backgroundColor: Colors.selectedBg },
    cropImg: { width: 50, height: 50, borderRadius: 6, marginBottom: 4 },
    clearIcon: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
    cropName: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen, textAlign: 'center' },
    check: { position: 'absolute', top: 4, right: 4, width: 16, height: 16, borderRadius: 8, backgroundColor: Colors.primaryGreen, alignItems: 'center', justifyContent: 'center' },
});

// ─── Add-Bed Sidebar ──────────────────────────────────────────────────────────
// Fixed left panel on web/tablet with Create Bed form + selected bed actions.
function AddBedSidebar({ orientation = 'NS', bedList, choose, nudge, onAdd, selectedBed, selectedCount = 1, onRotate, onDelete, onDeleteSelected, onAssignCrops, undoStack, onUndo, onClearAll, minGapFt, onMinGapChange, onReloadFromPlan, fullWidth = false }) {
    const [wFt, setWFt] = useState('4');
    const [hFt, setHFt] = useState('8');
    const [bedOri, setBedOri] = useState(orientation);
    const [open, setOpen] = useState(true);

    function handleCreate() {
        const w = parseFloat(wFt) || 4;
        const h = parseFloat(hFt) || 8;
        onAdd({ wFt: Math.max(1, w), hFt: Math.max(1, h), ori: bedOri });
    }

    return (
        <View style={[sb.sidebar, fullWidth && sb.sidebarFullWidth]}>
            <TouchableOpacity style={sb.sectionHeader} onPress={() => setOpen(o => !o)}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <BotanicalIcon name="plus" size={14} color={Colors.primaryGreen} />
                    <Text style={sb.sectionTitle}>Add Bed</Text>
                </View>
                <BotanicalIcon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={Colors.textSecondary} />
            </TouchableOpacity>
            {open && (
                <View style={sb.form}>
                    <Text style={sb.fieldLabel}>Length (ft)</Text>
                    <TextInput
                        style={sb.input}
                        value={hFt}
                        onChangeText={setHFt}
                        keyboardType={Platform.OS === 'web' ? 'default' : 'decimal-pad'}
                        inputMode="decimal"
                        selectTextOnFocus
                        placeholder="e.g. 8"
                        placeholderTextColor={Colors.textMuted}
                    />
                    <Text style={sb.fieldLabel}>Width (ft)</Text>
                    <TextInput
                        style={sb.input}
                        value={wFt}
                        onChangeText={setWFt}
                        keyboardType={Platform.OS === 'web' ? 'default' : 'decimal-pad'}
                        inputMode="decimal"
                        selectTextOnFocus
                        placeholder="e.g. 4"
                        placeholderTextColor={Colors.textMuted}
                    />
                    <Text style={sb.fieldLabel}>Orientation</Text>
                    <View style={sb.segRow}>
                        {['NS', 'EW'].map(opt => (
                            <TouchableOpacity
                                key={opt} style={[sb.segBtn, bedOri === opt && sb.segBtnActive]}
                                onPress={() => setBedOri(opt)}
                            >
                                <Text style={[sb.segBtnTxt, bedOri === opt && sb.segBtnTxtActive]}>
                                    {opt === 'NS' ? 'North–south' : 'East–west'}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                    <TouchableOpacity style={sb.createBtn} onPress={handleCreate}>
                        <Text style={sb.createBtnTxt}>Create</Text>
                    </TouchableOpacity>
                </View>
            )}
            <View style={sb.divider} />
            <Text style={e.label}>Move beds</Text>
            <View style={m.wrap}>
                {bedList.map(b => <Choice key={b.id} label={'Bed '+b.label} selected={selectedBed?.id === b.id} onPress={() => choose(b.id)} />)}
            </View>
            {!!selectedBed && <Text style={e.caption} accessibilityLiveRegion="polite">
                Position · {selectedBed.x / PX_PER_FT} ft across · {selectedBed.y / PX_PER_FT} ft down
            </Text>}
            {!!selectedBed && <View style={m.wrap}>
                {[['left',-1,0],['right',1,0],['up',0,-1],['down',0,1]].map(([dir,x,y]) =>
                    <Link key={dir} label={'Move '+dir} iconOnly icon={'arrow-'+dir} onPress={() => nudge(x,y)} />)}
            </View>}
            <Text style={sb.actionsLabel}>
                {selectedCount > 1
                    ? `${selectedCount} beds selected`
                    : selectedBed
                        ? `Bed ${selectedBed.label} — ${selectedBed.wFt ?? 4}×${selectedBed.hFt ?? 8}ft`
                        : 'Select a bed'}
            </Text>
            {selectedCount > 1 ? (
                <TouchableOpacity style={[sb.actionBtn, sb.delBtn]} onPress={onDeleteSelected}>
                    <BotanicalIcon name="trash-2" size={13} color={Colors.dangerText} />
                    <Text style={[sb.actionTxt, { color: Colors.dangerText }]}>Delete {selectedCount} Beds</Text>
                </TouchableOpacity>
            ) : (
                <>
                    <TouchableOpacity style={[sb.actionBtn, !selectedBed && sb.dim]} onPress={onAssignCrops} disabled={!selectedBed}>
                        <BotanicalIcon name="feather" size={13} color={Colors.primaryGreen} />
                        <Text style={sb.actionTxt}>Assign Crops</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[sb.actionBtn, !selectedBed && sb.dim]} onPress={onRotate} disabled={!selectedBed}>
                        <BotanicalIcon name="rotate-cw" size={13} color={Colors.primaryGreen} />
                        <Text style={sb.actionTxt}>Rotate</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[sb.actionBtn, sb.delBtn, !selectedBed && sb.dim]} onPress={onDelete} disabled={!selectedBed}>
                        <BotanicalIcon name="trash-2" size={13} color={Colors.dangerText} />
                        <Text style={[sb.actionTxt, { color: Colors.dangerText }]}>Delete</Text>
                    </TouchableOpacity>
                </>
            )}
            <View style={sb.divider} />
            <TouchableOpacity style={[sb.actionBtn, !undoStack.length && sb.dim]} onPress={onUndo} disabled={!undoStack.length}>
                <BotanicalIcon name="corner-up-left" size={13} color={Colors.primaryGreen} />
                <Text style={sb.actionTxt}>Undo</Text>
            </TouchableOpacity>
            {onClearAll && (
                <TouchableOpacity
                    style={[sb.actionBtn, sb.delBtn]}
                    onPress={() => {
                        if (Platform.OS === 'web') {
                            if (window.confirm?.('Clear all beds from the canvas?')) onClearAll();
                        } else {
                            Alert.alert('Clear Map?', 'Clear all beds from the canvas?', [
                                { text: 'Cancel', style: 'cancel' },
                                { text: 'Clear All', style: 'destructive', onPress: () => onClearAll() },
                            ]);
                        }
                    }}
                >
                    <BotanicalIcon name="trash-2" size={13} color={Colors.dangerText} />
                    <Text style={[sb.actionTxt, { color: Colors.dangerText }]}>Clear Map</Text>
                </TouchableOpacity>
            )}
            {/* Reload from Farm Block plan — only shown when navigated from BedWorkspace */}
            {onReloadFromPlan && (
                <>
                    <View style={sb.divider} />
                    <TouchableOpacity style={[sb.actionBtn, { backgroundColor: Colors.selectedBg }]} onPress={onReloadFromPlan}>
                        <BotanicalIcon name="refresh-cw" size={13} color={Colors.primaryGreen} />
                        <Text style={sb.actionTxt}>Reload Plan</Text>
                    </TouchableOpacity>
                </>
            )}
            {/* Min spacing picker */}
            <View style={sb.divider} />
            <Text style={sb.fieldLabel}>Min. Spacing</Text>
            <View style={sb.snapRow}>
                {[0, 0.5, 1, 2, 4].map(v => (
                    <TouchableOpacity
                        key={v}
                        style={[sb.snapBtn, minGapFt === v && sb.snapBtnActive]}
                        onPress={() => onMinGapChange(v)}
                    >
                        <Text style={[sb.snapBtnTxt, minGapFt === v && sb.snapBtnTxtActive]}>
                            {v === 0 ? 'None' : v < 1 ? '6in' : `${v}ft`}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>
            <Text style={[sb.fieldLabel, { fontSize: 12, marginTop: 2 }]}>
                Arrow keys move beds. Shift-click to select several.
            </Text>
        </View>
    );
}

const sb = StyleSheet.create({
    sidebar: { width: 280, backgroundColor: Colors.surface, borderRightWidth: 1, borderRightColor: Colors.borderDecorative, paddingVertical: 12, paddingHorizontal: 10, gap: 6 },
    sidebarFullWidth: { width: '100%', borderRightWidth: 0, paddingHorizontal: 16, paddingBottom: 20 },
    sectionHeader: { minHeight:44, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
    sectionTitle: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.primaryGreen },
    chevron: { fontSize: 12, color: Colors.textSecondary },
    form: { gap: 6 },
    fieldLabel: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6 },
    input: { minHeight:44, borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: 6, padding: 8, fontFamily: FontFamily.sansBold, fontSize: 16, color: Colors.primaryGreen, textAlign: 'center', backgroundColor: Colors.canvas, fontVariant: ['tabular-nums'] },
    segRow: { flexDirection: 'row', gap: 4 },
    segBtn: { minHeight:44, flex: 1, paddingVertical: 7, borderRadius: 6, borderWidth: 1.5, borderColor: Colors.borderDecorative, backgroundColor: Colors.canvas, alignItems: 'center' },
    segBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    segBtnTxt: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen },
    segBtnTxtActive: { color: Colors.textInverse },
    createBtn: { minHeight:44, backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm, paddingVertical: 10, alignItems: 'center', marginTop: 2 },
    createBtnTxt: { color: Colors.textInverse, fontFamily: FontFamily.sansBold, fontSize: 13 },
    divider: { height: 1, backgroundColor: Colors.borderDecorative, marginVertical: 4 },
    actionsLabel: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.textSecondary, lineHeight: 14, fontVariant: ['tabular-nums'] },
    actionBtn: { minHeight:44, flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 8, borderRadius: Radius.sm, backgroundColor: Colors.inset, alignItems: 'center' },
    delBtn: { backgroundColor: Colors.dangerBg },
    actionTxt: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen },
    dim: { opacity: 0.35 },
    // Snap grid picker
    snapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
    snapBtn: { paddingVertical: 4, paddingHorizontal: 6, borderRadius: 5, borderWidth: 1, borderColor: Colors.borderDecorative, backgroundColor: Colors.canvas },
    snapBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    snapBtnTxt: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    snapBtnTxtActive: { color: Colors.textInverse },
});

// ─── Crop picker ──────────────────────────────────────────────────────────────
// conflictCropIds: set of cropIds already planted in OTHER beds (for badge display)
function CropPickerModal({ visible, onSelect, onClose, currentCropId, conflictCropIds = new Set() }) {
    const [search, setSearch] = useState('');
    const filtered = useMemo(() => {
        const q = search.toLowerCase().trim();
        return q ? ALL_CROPS.filter(c => c.name.toLowerCase().includes(q)) : ALL_CROPS;
    }, [search]);

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={picker.overlay}>
                <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
                <View style={picker.sheet}>
                    <View style={picker.handle} />
                    <Text style={picker.title}>Assign Crop to Bed</Text>
                    <TextInput
                        style={picker.search}
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Search crops…"
                        placeholderTextColor={Colors.textSecondary}
                        clearButtonMode="while-editing"
                    />
                    <ScrollView style={picker.scroll} contentContainerStyle={picker.grid} showsVerticalScrollIndicator={false}>
                        {/* Clear option */}
                        <TouchableOpacity style={[picker.cropCard, !currentCropId && picker.cropCardSelected]} onPress={() => onSelect(null)}>
                            <View style={picker.clearIcon}><Text style={{ fontSize: 28 }}></Text></View>
                            <Text style={picker.cropName} numberOfLines={1}>None</Text>
                        </TouchableOpacity>
                        {filtered.map(crop => {
                            const img = CROP_IMAGES[crop.id];
                            const isSelected = crop.id === currentCropId;
                            const hasConflict = conflictCropIds.has(crop.id)
                                ? false // same crop, no cross-check needed
                                : Array.from(conflictCropIds).some(otherId => getBadCompanionWarning(crop.id, otherId));
                            return (
                                <TouchableOpacity
                                    key={crop.id}
                                    style={[
                                        picker.cropCard,
                                        isSelected && picker.cropCardSelected,
                                        hasConflict && picker.cropCardConflict,
                                    ]}
                                    onPress={() => onSelect(crop.id)}
                                >
                                    {img
                                        ? <RNImage source={img} style={picker.cropImg} resizeMode="cover" />
                                        : <Text style={{ fontSize: 28 }}>{(crop.name || 'Crop').slice(0, 1)}</Text>
                                    }
                                    <Text style={picker.cropName} numberOfLines={1}>{crop.name}</Text>
                                    {isSelected && <View style={picker.checkBadge}><Text style={picker.checkText}><BotanicalIcon name="check" size={14} color={Colors.textInverse} /></Text></View>}
                                    {hasConflict && !isSelected && (
                                        <View style={picker.conflictBadge}>
                                            <Text style={picker.conflictBadgeText}></Text>
                                        </View>
                                    )}
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}

// ─── Row Assignment Sheet ─────────────────────────────────────────────────────
// Shows all rows within a selected bed; lets user assign a different crop to each.
function BedRowSheet({ visible, bed, onAssignRow, onClose, allCropIds }) {
    const [pickingRow, setPickingRow] = useState(null); // index of row being assigned
    const [search, setSearch] = useState('');
    const rows = bed?.rows ?? [];
    const filtered = useMemo(() => {
        const q = search.toLowerCase().trim();
        return q ? ALL_CROPS.filter(c => c.name.toLowerCase().includes(q)) : ALL_CROPS;
    }, [search]);

    if (!bed) return null;

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={rowSheet.overlay}>
                <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
                <View style={rowSheet.sheet}>
                    <View style={rowSheet.handle} />
                    {pickingRow === null ? (
                        // ── Row list view ─────────────────────────────────────
                        <>
                            <Text style={rowSheet.title}>Bed {bed.label} — {bed.wFt ?? 4}×{bed.hFt ?? 8} ft</Text>
                            <Text style={rowSheet.sub}>Assign a crop to each planting row</Text>
                            <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
                                {rows.map((cropId, idx) => {
                                    const crop = ALL_CROPS.find(c => c.id === cropId);
                                    const img  = crop ? CROP_IMAGES[crop.id] : null;
                                    return (
                                        <TouchableOpacity
                                            key={idx}
                                            style={rowSheet.rowItem}
                                            onPress={() => { setSearch(''); setPickingRow(idx); }}
                                        >
                                            <View style={[rowSheet.rowSwatch, { backgroundColor: ROW_COLORS[idx % ROW_COLORS.length] }]} />
                                            <Text style={rowSheet.rowLabel}>Row {idx + 1}</Text>
                                            {crop ? (
                                                <>
                                                    {img
                                                        ? <RNImage source={img} style={rowSheet.rowImg} />
                                                        : <Text style={{ fontSize: 18 }}>{(crop.name || 'Crop').slice(0, 1)}</Text>
                                                    }
                                                    <Text style={rowSheet.rowCrop} numberOfLines={1}>{crop.name}</Text>
                                                </>
                                            ) : (
                                                <Text style={[rowSheet.rowCrop, { color: Colors.textSecondary }]}>— empty —</Text>
                                            )}
                                            <Text style={rowSheet.rowEdit}>›</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                            <TouchableOpacity style={rowSheet.doneBtn} onPress={onClose}>
                                <Text style={rowSheet.doneBtnText}>Done</Text>
                            </TouchableOpacity>
                        </>
                    ) : (
                        // ── Crop picker for a specific row ────────────────────
                        <>
                            <TouchableOpacity onPress={() => setPickingRow(null)} style={{ marginBottom: 8 }}>
                                <Text style={{ color: Colors.primaryGreen, fontWeight: '700', fontSize: 14 }}>‹ Back to rows</Text>
                            </TouchableOpacity>
                            <Text style={rowSheet.title}>Row {pickingRow + 1} — choose a crop</Text>
                            <TextInput
                                style={rowSheet.search}
                                value={search}
                                onChangeText={setSearch}
                                placeholder="Search crops…"
                                placeholderTextColor={Colors.textSecondary}
                                clearButtonMode="while-editing"
                            />
                            <ScrollView style={rowSheet.scroll} contentContainerStyle={rowSheet.grid} showsVerticalScrollIndicator={false}>
                                <TouchableOpacity style={rowSheet.cropCard} onPress={() => { onAssignRow(pickingRow, null); setPickingRow(null); }}>
                                    <View style={rowSheet.clearIcon}><Text style={{ fontSize: 28 }}></Text></View>
                                    <Text style={rowSheet.cropName}>None</Text>
                                </TouchableOpacity>
                                {filtered.map(crop => {
                                    const img = CROP_IMAGES[crop.id];
                                    const isSel = crop.id === rows[pickingRow];
                                    return (
                                        <TouchableOpacity
                                            key={crop.id}
                                            style={[rowSheet.cropCard, isSel && rowSheet.cropCardSelected]}
                                            onPress={() => { onAssignRow(pickingRow, crop.id); setPickingRow(null); }}
                                        >
                                            {img
                                                ? <RNImage source={img} style={rowSheet.cropImg} resizeMode="cover" />
                                                : <Text style={{ fontSize: 28 }}>{(crop.name || 'Crop').slice(0, 1)}</Text>
                                            }
                                            <Text style={rowSheet.cropName} numberOfLines={1}>{crop.name}</Text>
                                            {isSel && <View style={rowSheet.checkBadge}><Text style={rowSheet.checkText}><BotanicalIcon name="check" size={14} color={Colors.textInverse} /></Text></View>}
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </>
                    )}
                </View>
            </View>
        </Modal>
    );
}

// ─── Add-bed panel ────────────────────────────────────────────────────────────
function AddBedSheet({ visible, onAdd, onClose }) {
    const [wFt, setWFt] = useState('4');
    const [hFt, setHFt] = useState('8');
    const PRESETS = [{ w: 4, h: 8 }, { w: 4, h: 12 }, { w: 4, h: 16 }, { w: 3, h: 6 }, { w: 2, h: 8 }];
    const handleAdd = () => {
        const w = parseFloat(wFt) || 4;
        const h = parseFloat(hFt) || 8;
        onAdd({ wFt: Math.max(1, w), hFt: Math.max(1, h) });
        onClose();
    };
    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={addSheet.overlay}>
                <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
                <View style={addSheet.sheet}>
                    <View style={addSheet.handle} />
                    <Text style={addSheet.title}>Add Garden Bed</Text>
                    <Text style={addSheet.sub}>Choose a preset or set custom dimensions (feet)</Text>
                    <View style={addSheet.presets}>
                        {PRESETS.map(p => (
                            <TouchableOpacity
                                key={`${p.w}x${p.h}`}
                                style={addSheet.preset}
                                onPress={() => { setWFt(String(p.w)); setHFt(String(p.h)); }}
                            >
                                <Text style={addSheet.presetText}>{p.w}×{p.h} ft</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                    <View style={addSheet.dimRow}>
                        <View style={addSheet.dimField}>
                            <Text style={addSheet.dimLabel}>Width (ft)</Text>
                            <TextInput style={addSheet.dimInput} value={wFt} onChangeText={setWFt} keyboardType="decimal-pad" selectTextOnFocus />
                        </View>
                        <Text style={addSheet.dimX}>×</Text>
                        <View style={addSheet.dimField}>
                            <Text style={addSheet.dimLabel}>Length (ft)</Text>
                            <TextInput style={addSheet.dimInput} value={hFt} onChangeText={setHFt} keyboardType="decimal-pad" selectTextOnFocus />
                        </View>
                    </View>
                    <TouchableOpacity style={addSheet.addBtn} onPress={handleAdd}>
                        <Text style={addSheet.addBtnText}>+ Add Bed to Canvas</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

// ─── Main Canvas Component ────────────────────────────────────────────────────
function BedLayoutCanvas({ beds, selectedIds, onBedDrop, onBedClick, width, height, spaceInfo, snapFt, minGapFt = 1 }) {
    const canvasRef = useRef(null);
    const stateRef  = useRef({
        beds,
        selectedIds: selectedIds ?? [],
        zoom: 1,
        pan: { x: 20, y: 20 },
        drag: null,
        panning: false,
        panStart: null,
        marquee: null,          // { x1,y1,x2,y2 } in screen coords while dragging
        cropImages: {},
        spaceInfo: spaceInfo ?? null,
        snapFt: (snapFt !== undefined && snapFt !== null) ? snapFt : DEFAULT_SNAP_FT,
        minGapFt: minGapFt ?? 1,
        minZoom: MIN_ZOOM,
    });

    // ── Effect 1: sync non-spatial props + redraw (NO zoom/pan reset) ──────────
    // Fires when beds, selection, or snap settings change.
    // Must NOT reset zoom/pan — that would undo the user's current view.
    useEffect(() => {
        stateRef.current.beds = beds;
        stateRef.current.selectedIds = selectedIds ?? [];
        stateRef.current.snapFt = (snapFt !== undefined && snapFt !== null) ? snapFt : DEFAULT_SNAP_FT;
        stateRef.current.minGapFt = minGapFt ?? 1;
        redraw();
    }, [beds, selectedIds, snapFt, minGapFt]);

    // ── Effect 2: auto-fit zoom+pan only when space boundary or canvas size changes
    // Fires when spaceInfo (garden dimensions) or the canvas pixel size changes.
    // These are the only legitimate reasons to reset the viewport.
    useEffect(() => {
        stateRef.current.spaceInfo = spaceInfo ?? null;
        const si = stateRef.current.spaceInfo;
        if (si && si.wPx > 0 && si.hPx > 0 && width > 0 && height > 0) {
            const PAD = 28;
            const scaleX = (width  - PAD * 2) / si.wPx;
            const scaleY = (height - PAD * 2) / si.hPx;
            const z = Math.min(scaleX, scaleY);
            stateRef.current.zoom    = z;
            stateRef.current.minZoom = z;
            stateRef.current.pan     = {
                x: (width  - si.wPx * z) / 2,
                y: (height - si.hPx * z) / 2,
            };
        }
        redraw();
    }, [spaceInfo, width, height]);

    // ── Draw ──────────────────────────────────────────────────────────────────
    const redraw = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
        const targetW = Math.max(1, Math.round(width * dpr));
        const targetH = Math.max(1, Math.round(height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const { zoom, pan, beds: bs, selectedIds: selIdsArr, spaceInfo: si, cropImages: ciMap } = stateRef.current;
        const selIdSet = new Set(selIdsArr);

        ctx.clearRect(0, 0, width, height);

        // Ground
        ctx.fillStyle = GROUND_COLOR;
        ctx.fillRect(0, 0, width, height);

        ctx.save();
        ctx.translate(pan.x, pan.y);
        ctx.scale(zoom, zoom);

        // ── Space boundary + access path strips ───────────────────────────────
        if (si) {
            const { wPx, hPx, pathStrips } = si;

            // Outer space (slightly lighter ground)
            ctx.fillStyle = Colors.surface;
            ctx.fillRect(0, 0, wPx, hPx);

            // Access path strips (rendered as darker soil)
            ctx.fillStyle = PATH_COLOR;
            for (const s of (pathStrips ?? [])) {
                ctx.fillRect(s.x, s.y, s.w, s.h);
            }

            // Dashed boundary outline
            ctx.strokeStyle = BOUNDARY_COLOR;
            ctx.lineWidth = 2 / zoom;
            ctx.setLineDash([8 / zoom, 4 / zoom]);
            ctx.strokeRect(0, 0, wPx, hPx);
            ctx.setLineDash([]);

            // Boundary label
            ctx.fillStyle = Colors.textSecondary;
            ctx.font = `bold ${Math.max(8, 11 / zoom)}px sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText(si.label ?? '', 4 / zoom, hPx - 4 / zoom);
        }

        // ── Smart graph-paper grid — 3 zoom levels ──────────────────────────
        // Each tier fades in as zoom increases so the grid feels alive and
        // accurate without ever becoming cluttered.
        {
            const GRID_LEVELS = [
                { ft: 10,   colorBase: Colors.gridInk, minAlpha: 0.10, maxAlpha: 0.22, minZoom: 0   },
                { ft: 1,    colorBase: Colors.gridInk, minAlpha: 0.00, maxAlpha: 0.14, minZoom: 0.4 },
                { ft: 0.25, colorBase: Colors.gridInk, minAlpha: 0.00, maxAlpha: 0.10, minZoom: 1.8 },
            ];

            // Visible world-space extents
            const wxMin = -pan.x / zoom;
            const wyMin = -pan.y / zoom;
            const wxMax = wxMin + width  / zoom;
            const wyMax = wyMin + height / zoom;

            for (const lvl of GRID_LEVELS) {
                const stepPx = lvl.ft * PX_PER_FT;  // world pixels per grid cell

                // Compute alpha: fade from 0→maxAlpha over one decade of zoom
                const fadeRange = lvl.ft === 10 ? 0.1 : lvl.ft;  // zoom range over which it fades
                const alpha = lvl.ft === 10
                    ? lvl.maxAlpha  // 10ft always at fixed opacity
                    : Math.min(lvl.maxAlpha, Math.max(0,
                        (zoom - lvl.minZoom) / (lvl.minZoom * 1.5 || 1) * lvl.maxAlpha
                      ));
                if (alpha <= 0.005) continue;

                ctx.strokeStyle = lvl.colorBase.replace('{a}', alpha.toFixed(3));
                ctx.lineWidth   = lvl.ft === 10 ? 1.2 / zoom : 0.8 / zoom;

                // Round start to step boundary
                const xStart = Math.floor(wxMin / stepPx) * stepPx;
                const yStart = Math.floor(wyMin / stepPx) * stepPx;

                ctx.beginPath();
                // Vertical lines
                for (let gx = xStart; gx <= wxMax + stepPx; gx += stepPx) {
                    ctx.moveTo(gx, wyMin - stepPx);
                    ctx.lineTo(gx, wyMax + stepPx);
                }
                // Horizontal lines
                for (let gy = yStart; gy <= wyMax + stepPx; gy += stepPx) {
                    ctx.moveTo(wxMin - stepPx, gy);
                    ctx.lineTo(wxMax + stepPx, gy);
                }
                ctx.stroke();
            }
        }

        // Draw each bed
        for (const bed of bs) {
            const { w, h } = bedPx(bed);
            const isSelected = selIdSet.has(bed.id);
            const cx = bed.x ?? 60;
            const cy = bed.y ?? 60;

            ctx.save();
            ctx.translate(cx + w / 2, cy + h / 2);
            ctx.rotate(((bed.rotation ?? 0) * Math.PI) / 180);
            ctx.translate(-w / 2, -h / 2);

            // Shadow
            ctx.shadowColor = isSelected ? Colors.shadow : Colors.shadow;
            ctx.shadowBlur = isSelected ? 14 : 8;
            ctx.shadowOffsetY = 3;

            // Body
            ctx.fillStyle = BED_FILL;
            roundRect(ctx, 0, 0, w, h, 0);
            ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;

            // ── Cell-grid crop draw (bed.cells{} model) ───────────────────────
            const cells  = bed.cells ?? {};
            const cellKeys = Object.keys(cells).filter(k => cells[k]);
            const cols   = Math.max(1, Math.round(bed.wFt ?? BED_DEFAULT_W_FT));
            const rowsFt = Math.max(1, Math.round(bed.hFt ?? BED_DEFAULT_H_FT));
            const cellW  = w / cols;
            const cellH  = h / rowsFt;

            if (cellKeys.length > 0) {
                // Draw every painted cell
                for (const key of cellKeys) {
                    const [c, r] = key.split('_').map(Number);
                    const cropId = cells[key];
                    const color  = cropColor(cropId);
                    if (!color) continue;
                    const cx = c * cellW + 1;
                    const cy = r * cellH + 1;
                    const cw = cellW - 2;
                    const ch = cellH - 2;
                    // Draw color background
                    ctx.fillStyle = color;
                    ctx.fillRect(cx, cy, cw, ch);
                    // Draw photorealistic image if preloaded, else emoji fallback
                    const imgEl = ciMap?.[cropId];
                    if (imgEl) {
                        ctx.drawImage(imgEl, cx, cy, cw, ch);
                    } else {
                        const crop = ALL_CROPS.find(x => x.id === cropId);
                        if (crop) {
                            ctx.fillStyle = TEXT_COLOR;
                            ctx.font = `${Math.max(6, Math.min(9, ch / 2.5))}px sans-serif`;
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(`${(crop.name || 'Crop').slice(0, 1)}`, cx + cw / 2, cy + ch / 2);
                        }
                    }
                }
            } else {
                // Fallback: show dimension label for empty beds
                ctx.fillStyle = Colors.textSecondary;
                ctx.font = `${Math.max(9, Math.min(12, w / 5))}px sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${bed.wFt ?? 4}×${bed.hFt ?? 8}ft`, w / 2, h / 2);
            }

            // Planting row divider lines
            ctx.strokeStyle = Colors.grid;
            ctx.lineWidth = 1;
            const lineRows = Math.floor(h / SNAP_PX);
            for (let r = 1; r < lineRows; r++) {
                const ry = r * SNAP_PX;
                ctx.beginPath();
                ctx.moveTo(4, ry);
                ctx.lineTo(w - 4, ry);
                ctx.stroke();
            }


            // Border
            ctx.strokeStyle = isSelected ? SELECT_STROKE : BED_STROKE;
            ctx.lineWidth = isSelected ? 1.5 : 1;
            roundRect(ctx, 0, 0, w, h, 0);
            ctx.stroke();

            ctx.restore(); // ← end of bed-local (rotated) transform

            // ── Bed number badge — drawn in world+pan space so screen size is fixed ──
            // badgeR in world units = desired screen px / zoom → always 12px on screen.
            {
                const { ox: _vox, oy: _voy } = visualOffset(bed);
                const _vtlX = (bed.x ?? 0) + _vox;   // visual top-left in world coords
                const _vtlY = (bed.y ?? 0) + _voy;
                const _bR   = 12 / zoom;              // 12px screen radius
                const _bX   = _vtlX + _bR + 4 / zoom;
                const _bY   = _vtlY + _bR + 4 / zoom;
                const _bFs  = Math.round(_bR * 0.9);
                ctx.save();
                ctx.fillStyle = isSelected ? SELECT_STROKE : BED_STROKE;
                ctx.beginPath();
                ctx.arc(_bX, _bY, _bR, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = Colors.surface;
                ctx.font = `bold ${_bFs}px sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(String(bed.label ?? '?'), _bX, _bY);
                ctx.restore();
            }
        }


        // ── Empty-state hint — drawn at the centre of the zone ──────────────────
        // Drawing in world+zoom space so text stays pinned to zone centre
        // regardless of zone size or zoom level.
        if (bs.length === 0 && si) {
            const cx = si.wPx / 2;
            const cy = si.hPx / 2;
            const s  = 1 / zoom;          // 1 screen-pixel in world units

            ctx.save();
            ctx.textAlign    = 'center';
            ctx.textBaseline = 'middle';

            // Icon
            ctx.font      = `${48 * s}px sans-serif`;
            ctx.fillStyle = Colors.primaryGreen;
            ctx.fillText('', cx, cy - 52 * s);

            // Title
            ctx.font      = `bold ${22 * s}px sans-serif`;
            ctx.fillStyle = Colors.primaryGreen;
            ctx.fillText('Start Designing', cx, cy + 4 * s);

            // Body (two short lines so it fits any zone width)
            ctx.font      = `${13 * s}px sans-serif`;
            ctx.fillStyle = Colors.textSecondary;
            ctx.fillText('Drag a bed to reposition it.', cx, cy + 36 * s);
            ctx.fillText('Tap to select, then use the sidebar to rotate or delete.', cx, cy + 54 * s);

            ctx.restore();
        }

        // North compass rose (top-right, screen-space)
        drawCompass(ctx, width - 50, 50, zoom);
        // Scale ruler (bottom-left, screen-space)
        drawRuler(ctx, width, height, zoom);

        ctx.restore();

        // ── Marquee selection rect (screen-space, drawn AFTER ctx.restore) ─────────
        const mq = stateRef.current.marquee;
        if (mq) {
            const mx = Math.min(mq.x1, mq.x2);
            const my = Math.min(mq.y1, mq.y2);
            const mw = Math.abs(mq.x2 - mq.x1);
            const mh = Math.abs(mq.y2 - mq.y1);
            ctx.save();
            ctx.fillStyle   = Colors.selectionWash;
            ctx.fillRect(mx, my, mw, mh);
            ctx.strokeStyle = Colors.focus;
            ctx.lineWidth   = 1.5;
            ctx.setLineDash([5, 3]);
            ctx.strokeRect(mx, my, mw, mh);
            ctx.setLineDash([]);
            ctx.restore();
        }
    }, [width, height]);

    function drawCompass(ctx, x, y, zoom) {
        // Draw in screen space (fixed position)
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
        const r = 20;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // reset to CSS screen coords with DPR scaling
        ctx.fillStyle = Colors.surface;
        ctx.strokeStyle = BED_STROKE;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, r + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Arrow up = North
        ctx.fillStyle = BED_STROKE;
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x - 5, y + 2);
        ctx.lineTo(x, y - 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = Colors.textSecondary;
        ctx.beginPath();
        ctx.moveTo(x, y + r);
        ctx.lineTo(x + 5, y - 2);
        ctx.lineTo(x, y + 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = BED_STROKE;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('N', x, y - r - 14);
        ctx.restore();
    }

    function drawRuler(ctx, canvasW, canvasH, zoom) {
        // Pick a round ruler length that represents a sensible real-world distance
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
        const targetPx = 80; // target pixel width of the bar
        const ftOptions = [1, 2, 5, 10, 20, 25, 50];
        let rulerFt = ftOptions[0];
        for (const f of ftOptions) {
            if (f * PX_PER_FT * zoom <= targetPx) rulerFt = f;
        }
        const barPx = rulerFt * PX_PER_FT * zoom;
        const bx = 16, by = canvasH - 30;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // Background pill (fallback helper for older iOS Safari without ctx.roundRect)
        ctx.fillStyle = Colors.surface;
        if (typeof ctx.roundRect === 'function') {
            ctx.beginPath();
            ctx.roundRect(bx - 6, by - 8, barPx + 36, 24, 6);
        } else {
            roundRect(ctx, bx - 6, by - 8, barPx + 36, 24, 6);
        }
        ctx.fill();
        // Ruler bar
        ctx.strokeStyle = BED_STROKE;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, by + 4); ctx.lineTo(bx, by);
        ctx.lineTo(bx + barPx, by);
        ctx.lineTo(bx + barPx, by + 4);
        ctx.stroke();
        // Label
        ctx.fillStyle = BED_STROKE;
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`${rulerFt} ft`, bx + barPx + 5, by - 3);
        ctx.restore();
    }

    // ── Hit test: returns bed at canvas coords (before zoom/pan) ──────────────
    function hitTest(cx, cy) {
        const { beds: bs, zoom, pan } = stateRef.current;
        const wx = (cx - pan.x) / zoom;
        const wy = (cy - pan.y) / zoom;
        // Iterate in reverse so top-rendered bed gets priority
        for (let i = bs.length - 1; i >= 0; i--) {
            const bed = bs[i];
            const { w, h } = bedPx(bed);
            const bx = bed.x ?? 60;
            const by = bed.y ?? 60;
            // Rotate point into bed-local space
            const angle = -((bed.rotation ?? 0) * Math.PI) / 180;
            const cx2 = bx + w / 2;
            const cy2 = by + h / 2;
            const dx = wx - cx2;
            const dy = wy - cy2;
            const rx = dx * Math.cos(angle) - dy * Math.sin(angle) + w / 2;
            const ry = dx * Math.sin(angle) + dy * Math.cos(angle) + h / 2;
            if (rx >= 0 && rx <= w && ry >= 0 && ry <= h) return bed;
        }
        return null;
    }

    // ── Preload crop images directly via browser Image API ──────────────────
    // Using new window.Image() instead of RN's <Image> component avoids the
    // "Failed to construct 'Image'" error caused by a name collision between
    // React Native's Image and the browser's native Image constructor in
    // minified Expo web builds.
    const uniqueCropIds = useMemo(() => {
        const ids = new Set();
        for (const bed of beds) {
            if (bed.cropId) ids.add(bed.cropId);
            for (const cropId of Object.values(bed.cells ?? {})) {
                if (cropId) ids.add(cropId);
            }
        }
        return [...ids];
    }, [beds]);

    useEffect(() => {
        if (Platform.OS !== 'web') return;
        for (const cropId of uniqueCropIds) {
            // Skip if already loaded
            if (stateRef.current.cropImages[cropId]) continue;
            const src = CROP_IMAGES[cropId];
            // Expo asset objects have a `uri` property; plain strings are used directly
            const uri = src?.uri ?? (typeof src === 'string' ? src : null);
            if (!uri) continue;
            const img = new window.Image();
            img.onload = () => {
                stateRef.current.cropImages[cropId] = img;
                redraw();
            };
            img.src = uri;
        }
    }, [uniqueCropIds]);

    // ── Mouse / touch events ──────────────────────────────────────────────────
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || Platform.OS !== 'web') return;

        let clickStart = { x: 0, y: 0, t: 0 };

        function toCanvas(e) {
            const rect = canvas.getBoundingClientRect();
            const src = e.changedTouches?.[0] ?? e.touches?.[0] ?? e;
            return { x: src.clientX - rect.left, y: src.clientY - rect.top };
        }

        function onDown(e) {
            const pos = toCanvas(e);
            clickStart = { x: pos.x, y: pos.y, t: Date.now() };
            canvasRef.current?.focus();
            const st = stateRef.current;
            const hit = hitTest(pos.x, pos.y);
            if (hit) {
                st.drag = {
                    bedId: hit.id,
                    startX: pos.x,
                    startY: pos.y,
                    origX: hit.x ?? 60,
                    origY: hit.y ?? 60,
                };
            } else if (!e.shiftKey) {
                // No bed hit and no shift — start marquee selection rect
                st.marquee = { x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y };
            } else {
                // Shift+drag on empty canvas — still pan
                st.panning = true;
                st.panStart = { x: pos.x, y: pos.y, ox: st.pan.x, oy: st.pan.y };
            }
        }

        function onMove(e) {
            const pos = toCanvas(e);
            const st = stateRef.current;
            if (st.drag) {
                const dx = pos.x - st.drag.startX;
                const dy = pos.y - st.drag.startY;
                const newX = st.drag.origX + dx / st.zoom;
                const newY = st.drag.origY + dy / st.zoom;
                // Optimistic local update for smooth drag
                const bed = st.beds.find(b => b.id === st.drag.bedId);
                if (bed) { bed.x = newX; bed.y = newY; }
                redraw();
            } else if (st.marquee) {
                // Update marquee rect
                st.marquee.x2 = pos.x;
                st.marquee.y2 = pos.y;
                redraw();
            } else if (st.panning && st.panStart) {
                // Canvas pan
                st.pan = {
                    x: st.panStart.ox + (pos.x - st.panStart.x),
                    y: st.panStart.oy + (pos.y - st.panStart.y),
                };
                redraw();
            }
        }

        function onUp(e) {
            const pos = toCanvas(e);
            const st = stateRef.current;
            if (st.drag) {
                const dx = pos.x - st.drag.startX;
                const dy = pos.y - st.drag.startY;
                const moved = Math.sqrt(dx * dx + dy * dy) > 4;
                if (moved) {
                    let rawX = st.drag.origX + dx / st.zoom;
                    let rawY = st.drag.origY + dy / st.zoom;
                    // ── Clamp to space boundary using VISUAL extents ─────────────────────
                    if (st.spaceInfo) {
                        const bed = st.beds.find(b => b.id === st.drag.bedId);
                        if (bed) {
                            const { w, h } = bedPxVisual(bed);
                            const { ox: vox, oy: voy } = visualOffset(bed);
                            // Clamp visual TL, then convert back to stored position
                            const clVL = Math.max(0, Math.min(rawX + vox, st.spaceInfo.wPx - w));
                            const clVT = Math.max(0, Math.min(rawY + voy, st.spaceInfo.hPx - h));
                            rawX = clVL - vox;
                            rawY = clVT - voy;
                        }
                    }
                    const snappedX = snapTo(rawX, st.snapFt);
                    const snappedY = snapTo(rawY, st.snapFt);
                    // ── Resolve overlaps with other beds ─────────────────────
                    const resolved = resolveOverlap(st.drag.bedId, snappedX, snappedY, st.beds, st.spaceInfo, st.minGapFt);
                    // ── Final hard boundary clamp (resolveOverlap nudges can exit the zone) ──
                    let finalX = resolved.x, finalY = resolved.y;
                    if (st.spaceInfo) {
                        const bed2 = st.beds.find(b => b.id === st.drag.bedId);
                        if (bed2) {
                            const { w: fw, h: fh } = bedPxVisual(bed2);
                            const { ox: fvox, oy: fvoy } = visualOffset(bed2);
                            const fcVL = Math.max(0, Math.min(finalX + fvox, st.spaceInfo.wPx - fw));
                            const fcVT = Math.max(0, Math.min(finalY + fvoy, st.spaceInfo.hPx - fh));
                            finalX = fcVL - fvox;
                            finalY = fcVT - fvoy;
                        }
                    }
                    onBedDrop(st.drag.bedId, finalX, finalY);
                } else {
                    onBedClick(st.drag.bedId, e.shiftKey || false);
                }
                st.drag = null;
            } else if (st.marquee) {
                // ── Marquee selection: find all beds whose visual AABB overlaps the rect ──
                const m = st.marquee;
                const moved = Math.abs(m.x2 - m.x1) > 6 || Math.abs(m.y2 - m.y1) > 6;
                if (moved) {
                    // Convert marquee screen coords to world coords
                    const wx1 = (Math.min(m.x1, m.x2) - st.pan.x) / st.zoom;
                    const wy1 = (Math.min(m.y1, m.y2) - st.pan.y) / st.zoom;
                    const wx2 = (Math.max(m.x1, m.x2) - st.pan.x) / st.zoom;
                    const wy2 = (Math.max(m.y1, m.y2) - st.pan.y) / st.zoom;
                    const hitBeds = st.beds.filter(bed => {
                        const { w, h } = bedPxVisual(bed);
                        const { ox, oy } = visualOffset(bed);
                        const bx1 = (bed.x ?? 0) + ox;
                        const by1 = (bed.y ?? 0) + oy;
                        const bx2 = bx1 + w;
                        const by2 = by1 + h;
                        return bx2 > wx1 && bx1 < wx2 && by2 > wy1 && by1 < wy2;
                    });
                    if (hitBeds.length > 0) {
                        hitBeds.forEach((bed, i) => onBedClick(bed.id, i > 0)); // first clears, rest shift-adds
                    } else {
                        onBedClick(null, false); // nothing hit — deselect
                    }
                } else {
                    onBedClick(null, false); // tiny scrub = deselect all
                }
                st.marquee = null;
                redraw();
            } else {
                // Panning ended (or tap on empty canvas)
                const dt  = Date.now() - clickStart.t;
                const ddx = pos.x - clickStart.x;
                const ddy = pos.y - clickStart.y;
                if (dt < 250 && Math.sqrt(ddx * ddx + ddy * ddy) < 5) {
                    onBedClick(null, false);   // short tap → deselect
                }
                // Always clean up panning state
                st.panning  = false;
                st.panStart = null;
            }
        }

        // ── Mouse wheel zoom (toward cursor position) ────────────────────────
        function onWheel(e) {
            e.preventDefault();
            const st = stateRef.current;
            const factor   = e.deltaY < 0 ? 1.12 : 1 / 1.12;   // ~12% per tick
            const newZoom  = Math.min(MAX_ZOOM, Math.max(st.minZoom, st.zoom * factor));
            if (Math.abs(newZoom - st.zoom) < 0.001) return;
            // Zoom toward the mouse cursor so the point under the cursor stays fixed
            const rect = canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            st.pan  = {
                x: mx - (mx - st.pan.x) * (newZoom / st.zoom),
                y: my - (my - st.pan.y) * (newZoom / st.zoom),
            };
            st.zoom = newZoom;
            redraw();
        }
        canvas.addEventListener('wheel', onWheel, { passive: false });

        // ── Touch handlers: 1-finger drag/pan + 2-finger pinch-zoom ───────────
        let lastPinchDist = null;
        let lastPinchMid = null;
        let touchGestureActive = false;

        function getTouchDist(e) {
            if (e.touches.length < 2) return null;
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            return Math.sqrt(dx * dx + dy * dy);
        }
        function getTouchMid(e) {
            if (e.touches.length < 2) return null;
            const rect = canvas.getBoundingClientRect();
            return {
                x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left,
                y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top,
            };
        }
        function onTouchStart(e) {
            e.preventDefault();
            touchGestureActive = true;
            const st = stateRef.current;
            if (e.touches.length === 2) {
                // Switch cleanly to 2-finger pinch-zoom/pan
                st.drag = null;
                st.marquee = null;
                st.panning = false;
                st.panStart = null;
                lastPinchDist = getTouchDist(e);
                lastPinchMid = getTouchMid(e);
                return;
            }
            if (e.touches.length === 1) {
                lastPinchDist = null;
                lastPinchMid = null;
                const pos = toCanvas(e);
                clickStart = { x: pos.x, y: pos.y, t: Date.now() };
                const hit = hitTest(pos.x, pos.y);
                if (hit) {
                    st.drag = {
                        bedId: hit.id,
                        startX: pos.x,
                        startY: pos.y,
                        origX: hit.x ?? 60,
                        origY: hit.y ?? 60,
                    };
                    st.panning = false;
                    st.panStart = null;
                } else {
                    // On touch, 1-finger drag on empty canvas pans the map smoothly
                    st.drag = null;
                    st.marquee = null;
                    st.panning = true;
                    st.panStart = { x: pos.x, y: pos.y, ox: st.pan.x, oy: st.pan.y };
                }
            }
        }
        function onTouchMove(e) {
            e.preventDefault();
            const st = stateRef.current;
            if (e.touches.length === 2) {
                const dist = getTouchDist(e);
                const mid = getTouchMid(e);
                if (dist !== null && lastPinchDist !== null && lastPinchDist > 0 && mid) {
                    const factor = dist / lastPinchDist;
                    const newZoom = Math.min(MAX_ZOOM, Math.max(st.minZoom, st.zoom * factor));
                    const prevMid = lastPinchMid ?? mid;
                    const panDx = mid.x - prevMid.x;
                    const panDy = mid.y - prevMid.y;
                    st.pan = {
                        x: mid.x - (prevMid.x - st.pan.x) * (newZoom / st.zoom) + panDx,
                        y: mid.y - (prevMid.y - st.pan.y) * (newZoom / st.zoom) + panDy,
                    };
                    st.zoom = newZoom;
                    redraw();
                }
                lastPinchDist = dist;
                lastPinchMid = mid;
                return;
            }
            if (e.touches.length === 1 && (st.drag || st.panning)) {
                onMove(e);
            }
        }
        function onTouchEnd(e) {
            e.preventDefault();
            const st = stateRef.current;
            if (e.touches.length >= 2) return;
            if (lastPinchDist !== null) {
                // Ending a pinch — reset and wait for next fresh touch
                lastPinchDist = null;
                lastPinchMid = null;
                if (e.touches.length === 0) {
                    st.panning = false;
                    st.panStart = null;
                    touchGestureActive = false;
                }
                return;
            }
            if (e.touches.length === 0) {
                onUp(e);
                touchGestureActive = false;
            }
        }

        function onMouseDown(e) { if (!touchGestureActive) onDown(e); }
        function onMouseMove(e) { if (!touchGestureActive) onMove(e); }
        function onMouseUp(e)   { if (!touchGestureActive) onUp(e); }

        canvas.addEventListener('mousedown',   onMouseDown);
        canvas.addEventListener('mousemove',   onMouseMove);
        canvas.addEventListener('mouseup',     onMouseUp);
        canvas.addEventListener('touchstart',  onTouchStart, { passive: false });
        canvas.addEventListener('touchmove',   onTouchMove,  { passive: false });
        canvas.addEventListener('touchend',    onTouchEnd,   { passive: false });
        canvas.addEventListener('touchcancel', onTouchEnd,   { passive: false });

        return () => {
            canvas.removeEventListener('mousedown',   onMouseDown);
            canvas.removeEventListener('mousemove',   onMouseMove);
            canvas.removeEventListener('mouseup',     onMouseUp);
            canvas.removeEventListener('touchstart',  onTouchStart);
            canvas.removeEventListener('touchmove',   onTouchMove);
            canvas.removeEventListener('touchend',    onTouchEnd);
            canvas.removeEventListener('touchcancel', onTouchEnd);
            canvas.removeEventListener('wheel',       onWheel);
        };
    }, [onBedDrop, onBedClick, redraw]);

    // Redraw handled by main sync useEffect (which now includes width/height deps)

    // ── Zoom click helpers (called by the overlay buttons) ───────────────────
    function doZoom(factor) {
        const st  = stateRef.current;
        const newZ = Math.min(MAX_ZOOM, Math.max(st.minZoom, st.zoom * factor));
        if (Math.abs(newZ - st.zoom) < 0.001) return;
        const cx = width / 2, cy = height / 2;  // zoom toward canvas center
        st.pan  = { x: cx - (cx - st.pan.x) * (newZ / st.zoom), y: cy - (cy - st.pan.y) * (newZ / st.zoom) };
        st.zoom = newZ;
        redraw();
    }
    function doZoomReset() {
        // Snap back to the auto-fit view
        const st = stateRef.current;
        const si = st.spaceInfo;
        if (!si || !si.wPx || !si.hPx) return;
        const PAD = 28;
        const z = Math.min((width - PAD * 2) / si.wPx, (height - PAD * 2) / si.hPx);
        st.zoom = z;
        st.pan  = { x: (width - si.wPx * z) / 2, y: (height - si.hPx * z) / 2 };
        redraw();
    }

    if (Platform.OS !== 'web') {
        return (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
                <Text style={{ fontSize: 40, marginBottom: 16 }}></Text>
                <Text style={{ fontSize: 18, fontWeight: '700', color: Colors.primaryGreen, textAlign: 'center' }}>
                    Available on Web
                </Text>
                <Text style={{ color: Colors.textSecondary, textAlign: 'center', marginTop: 8 }}>
                    Open AcreLogic in your browser to use the visual bed layout designer.
                </Text>
            </View>
        );
    }

    return (
        <View style={{ flex: 1, position: 'relative' }}>
            <canvas
                ref={canvasRef}
                width={width}
                height={height}
                tabIndex={0}
                style={{ display: 'block', width, height, cursor: 'default', outline: 'none', touchAction: 'none' }}
            />
            {/* Crop images are now preloaded imperatively via new window.Image()
                in a useEffect above — no hidden RN <Image> components needed. */}
            {/* Zoom overlay — bottom-right corner of the canvas */}
            <View style={zoomOverlay.wrap}>
                <TouchableOpacity style={zoomOverlay.btn} onPress={() => doZoom(1.3)} activeOpacity={0.75}>
                    <Text style={zoomOverlay.txt}>+</Text>
                </TouchableOpacity>
                <TouchableOpacity style={zoomOverlay.btn} onPress={doZoomReset} activeOpacity={0.75}>
                    <Text style={[zoomOverlay.txt, { fontSize: 13 }]}><BotanicalIcon name="maximize" size={16} color={Colors.primaryGreen} /></Text>
                </TouchableOpacity>
                <TouchableOpacity style={zoomOverlay.btn} onPress={() => doZoom(1 / 1.3)} activeOpacity={0.75}>
                    <Text style={zoomOverlay.txt}>−</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

// ─── Zoom overlay button styles ───────────────────────────────────────────────
const zoomOverlay = StyleSheet.create({
    wrap: {
        position: 'absolute',
        bottom: 50,
        right: 16,
        gap: 6,
    },
    btn: {
        width: 44, height: 44,
        borderRadius: 8,
        backgroundColor: Colors.surface,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: Colors.hudCasing,
        shadowOpacity: 0.12,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
    },
    txt: {
        fontSize: 18, lineHeight: 22, fontWeight: '700',
        color: Colors.primaryGreen,
    },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function VisualBedLayoutScreen({ navigation, route }) {
    const { width, height } = useWindowDimensions();
    const isNarrow = width < 768;
    const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
    const HEADER_H = 56;
    const TOOLBAR_H = 62;
    const canvasH = (Platform.OS === 'web' && !isNarrow) ? height - HEADER_H : height - HEADER_H - TOOLBAR_H;
    const canvasW = (Platform.OS === 'web' && !isNarrow) ? width - 280 : width;

    // State
    const [beds, setBeds] = useState([]);
    // Multi-select: array of selected bed IDs. Primary = [0]. Extra = rest.
    const [selectedIds, setSelectedIds]         = useState([]);
    const [extraSelectedIds, setExtraSelectedIds] = useState(new Set());
    const [undoStack, setUndoStack] = useState([]);
    const [showCropPicker, setShowCropPicker] = useState(false);
    const [showAddBed, setShowAddBed] = useState(false);
    const [showCellGrid, setShowCellGrid] = useState(false);
    const [companionAlert, setCompanionAlert] = useState(null);
    const [spaceInfo, setSpaceInfo] = useState(null);  // canvas boundary + path strips
    const [minGapFt, setMinGapFt] = useState(1);       // minimum bed-to-bed spacing (ft)
    const bedCounter = useRef(1);
    // Guards against useFocusEffect re-clearing beds when browser focus cycles
    const sandboxInitialized = useRef(false);
    // Configurable snap grid (feet). Shown as pill buttons in the sidebar.


    // Derived: primary selected ID + bed object (for single-bed sidebar ops)
    const selectedId  = selectedIds[0] ?? null;
    const selectedBed = beds.find(b => b.id === selectedId);
    // Full selection set for canvas highlighting and multi-delete
    const allSelectedIds = selectedId
        ? [selectedId, ...Array.from(extraSelectedIds).filter(id => id !== selectedId)]
        : [];
    const selectedCount = allSelectedIds.length;

    // ── Load from persistence ────────────────────────────────────────────────
    // Plan previews are rebuilt from successions. Only a standalone garden
    // owns the saved layout, and the initial empty render must never replace it.
    const initialBedsRef = useRef(beds);
    useFocusEffect(useCallback(() => {
        const saved = loadBedLayout();

        // ── Parse space context from route (new format) ────────────────────
        let sp = null;
        try {
            sp = route?.params?.spaceJson ? JSON.parse(route.params.spaceJson) : null;
        } catch {}

        const orientation = route?.params?.orientation ?? 'NS';
        const isEW = orientation === 'EW';

        if (sp) {
            // Build spaceInfo for the canvas boundary + path strips
            const {
                spaceLengthFt, spaceWidthFt,
                bedLengthFt, bedWidthFt, pathwayWidthFt,
                nsPathwayCount = 0, ewPathwayCount = 0,
                mainPathWidthFt = 0, equidistant = false,
                colGroups, rowGroups,
            } = sp;

            // In EW orientation the length/width axes are swapped for the canvas
            const canvasW = spaceWidthFt  * PX_PER_FT;
            const canvasH = spaceLengthFt * PX_PER_FT;

            // Build access-path strip rects in canvas space
            const pathStrips = [];
            const pathPx = mainPathWidthFt * PX_PER_FT;
            const bedWPx  = bedWidthFt  * PX_PER_FT;
            const bedHPx  = bedLengthFt * PX_PER_FT;
            const pathWPx = pathwayWidthFt * PX_PER_FT;
            const cGroups = colGroups?.length ? colGroups : [sp.bedsAcrossWidth];
            const rGroups = rowGroups?.length ? rowGroups : [sp.bedsAlongLength];

            if (nsPathwayCount > 0 && pathPx > 0) {
                if (!equidistant) {
                    pathStrips.push({ x: canvasW - pathPx, y: 0, w: pathPx, h: canvasH });
                } else {
                    let curX = 0;
                    for (let cg = 0; cg < cGroups.length; cg++) {
                        curX += cGroups[cg] * (bedWPx + pathWPx);
                        if (cg < cGroups.length - 1) {
                            pathStrips.push({ x: curX, y: 0, w: pathPx, h: canvasH });
                            curX += pathPx;
                        }
                    }
                }
            }
            if (ewPathwayCount > 0 && pathPx > 0) {
                if (!equidistant) {
                    pathStrips.push({ x: 0, y: canvasH - pathPx, w: canvasW, h: pathPx });
                } else {
                    let curY = 0;
                    for (let rg = 0; rg < rGroups.length; rg++) {
                        curY += rGroups[rg] * (bedHPx + pathWPx);
                        if (rg < rGroups.length - 1) {
                            pathStrips.push({ x: 0, y: curY, w: canvasW, h: pathPx });
                            curY += pathPx;
                        }
                    }
                }
            }

            setSpaceInfo({
                wPx: canvasW, hPx: canvasH,
                pathStrips,
                label: `${spaceWidthFt}\u2032 \u00d7 ${spaceLengthFt}\u2032`,
            });

            // ── Sandbox mode: may be launched from BedWorkspace with a prebuilt plan ──
            if (sp.isSandbox) {
                // Always re-populate from bedPlanJson when navigated from Farm Block.
                // This ensures Layout always reflects the current plan on each visit.
                const bedPlanJsonStr = route?.params?.bedPlanJson;
                if (bedPlanJsonStr) {
                    try {
                        const bedSuccessions = JSON.parse(bedPlanJsonStr);
                        const populatedBeds = buildBedsFromSuccessions(bedSuccessions, {
                            cols:      sp.bedsAcrossWidth  ?? 4,
                            rowsCount: sp.bedsAlongLength  ?? 2,
                            bedW:      sp.bedWidthFt        ?? 4,
                            bedH:      sp.bedLengthFt       ?? 8,
                            pathW:     sp.pathwayWidthFt    ?? 2,
                        });
                        if (populatedBeds.length > 0) {
                            pushUndo(beds);  // allow undo back to previous canvas state
                            setBeds(populatedBeds);
                            bedCounter.current = populatedBeds.length + 1;
                            sandboxInitialized.current = true;
                            return;
                        }
                    } catch (e) {
                        console.warn('[VisualBedLayout] bedPlanJson parse error:', e);
                    }
                }

                // No bedPlanJson (pure sandbox mode — Design My Garden flow)
                if (!sandboxInitialized.current) {
                    sandboxInitialized.current = true;
                    if (!route?.params?.clearOnLoad && saved?.beds?.length) {
                        setBeds(saved.beds);
                        const maxLabel = saved.beds.reduce((m, b) => Math.max(m, b.label ?? 0), 0);
                        bedCounter.current = maxLabel + 1;
                    }
                    // else: stay empty — sidebar "Add Bed" is the entry point
                }
                return;
            }

            // Pre-populate beds only if no saved layout, but skip if clearOnLoad requested
            const clearOnLoad = !!(route?.params?.clearOnLoad);
            if (!clearOnLoad && saved?.beds?.length) {
                setBeds(saved.beds);
                const maxLabel = saved.beds.reduce((m, b) => Math.max(m, b.label ?? 0), 0);
                bedCounter.current = maxLabel + 1;
            } else if (!saved?.beds?.length) {
                const rotation = isEW ? 90 : 0;
                const rowCount = Math.max(1, Math.floor(bedWPx / SNAP_PX));

                const initBeds = [];
                let label = 1;
                let curY = pathWPx / 2;

                for (let rg = 0; rg < rGroups.length; rg++) {
                    if (rg > 0) curY += equidistant ? pathPx : 0;
                    for (let r = 0; r < rGroups[rg]; r++) {
                        let curX = pathWPx / 2;
                        for (let cg = 0; cg < cGroups.length; cg++) {
                            if (cg > 0) curX += equidistant ? pathPx : 0;
                            for (let c = 0; c < cGroups[cg]; c++) {
                                initBeds.push({
                                    id: makeId(),
                                    label: label++,
                                    x: snap(curX),
                                    y: snap(curY),
                                    rotation,
                                    wFt: bedWidthFt,
                                    hFt: bedLengthFt,
                                    rows: Array(rowCount).fill(null),
                                });
                                curX += bedWPx + pathWPx;
                            }
                        }
                        curY += bedHPx + pathWPx;
                    }
                }
                bedCounter.current = label;
                setBeds(initBeds);
            }

            return;
        }

        // ── Legacy: old route format (initialBedCount) ─────────────────────
        const clearOnLoad = !!(route?.params?.clearOnLoad);
        if (!clearOnLoad && saved?.beds?.length) {
            setBeds(saved.beds);
            const maxLabel = saved.beds.reduce((m, b) => Math.max(m, b.label ?? 0), 0);
            bedCounter.current = maxLabel + 1;
        } else if (route?.params?.initialBedCount) {
            const { initialBedCount, wFt = 4, hFt = 8 } = route.params;
            const cols = Math.min(4, initialBedCount);
            const rowCount = Math.max(1, Math.floor((wFt * PX_PER_FT) / SNAP_PX));
            const initBeds = Array.from({ length: initialBedCount }, (_, i) => ({
                id: makeId(),
                label: i + 1,
                x: (i % cols) * (wFt * PX_PER_FT + 24) + 40,
                y: Math.floor(i / cols) * (hFt * PX_PER_FT + 24) + 40,
                rotation: 0,
                wFt,
                hFt,
                rows: Array(rowCount).fill(null),
            }));
            bedCounter.current = initialBedCount + 1;
            setBeds(initBeds);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route?.params?.spaceJson, route?.params?.initialBedCount, route?.params?.clearOnLoad, route?.params?.bedPlanJson]));

    // ── Persist on every change (only after initial hydration so empty mount never wipes) ──
    useEffect(() => {
        if (route?.params?.bedPlanJson || beds === initialBedsRef.current) return;
        saveBedLayout({ beds, spaceJson: route?.params?.spaceJson, orientation: route?.params?.orientation });
    }, [beds, route?.params?.bedPlanJson, route?.params?.spaceJson, route?.params?.orientation]);

    // ── Undo helpers ──────────────────────────────────────────────────────────
    function pushUndo(prev) {
        setUndoStack(s => [...s.slice(-UNDO_LIMIT + 1), prev]);
    }

    function undo() {
        setUndoStack(s => {
            if (!s.length) return s;
            const prev = s[s.length - 1];
            setBeds(prev);
            return s.slice(0, -1);
        });
    }

    const nudge = (dx, dy) => {
        if (!allSelectedIds.length) return;
        const step = DEFAULT_SNAP_FT * PX_PER_FT;
        pushUndo(beds);
        setBeds(beds.map(b => {
            if (!allSelectedIds.includes(b.id)) return b;
            const x = b.x + dx * step, y = b.y + dy * step;
            if (allSelectedIds.length === 1) {
                const pos = resolveOverlap(b.id,x,y,beds,spaceInfo,minGapFt);
                return { ...b, x:pos.x, y:pos.y };
            }
            if (!spaceInfo) return { ...b,x,y };
            const { w,h } = bedPxVisual(b);
            const { ox,oy } = visualOffset(b);
            return { ...b, x:Math.max(0,Math.min(x+ox,spaceInfo.wPx-w))-ox,
                y:Math.max(0,Math.min(y+oy,spaceInfo.hPx-h))-oy };
        }));
    };
    const nudgeRef = useRef(nudge);
    nudgeRef.current = nudge;

    // Keyboard shortcuts (web only)
    // • Cmd/Ctrl+Z  → undo
    // • Delete / Backspace → delete selected bed (when no text input is focused)
    // • Arrow keys → nudge selected bed one snap unit in that direction
    const selectedIdRef = useRef(selectedId);
    const allSelectedIdsRef = useRef(allSelectedIds);
    useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);
    useEffect(() => { allSelectedIdsRef.current = allSelectedIds; }, [allSelectedIds]);

    useEffect(() => {
        if (Platform.OS !== 'web') return;
        const handler = (e) => {
            const el = document.activeElement;
            // If canvas has focus, always allow shortcuts.
            // Only block if a text input/textarea is genuinely being edited.
            const canvasHasFocus = el && el.tagName === 'CANVAS';
            const isTyping = !canvasHasFocus && el && (
                (el.tagName === 'INPUT' && el.type !== 'range') ||
                el.tagName === 'TEXTAREA' ||
                el.isContentEditable
            );
            if (isTyping) return;

            if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
                undo();
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'a') {
                // Select all beds
                e.preventDefault();
                setBeds(prev => {
                    if (prev.length === 0) return prev;
                    setSelectedIds([prev[0].id]);
                    setExtraSelectedIds(new Set(prev.slice(1).map(b => b.id)));
                    return prev;
                });
            } else if ((e.key === 'Delete' || e.key === 'Backspace') && allSelectedIdsRef.current.length > 0) {
                e.preventDefault();
                // Inline deletion using refs — avoids stale closure over allSelectedIds
                const toDelete = new Set(allSelectedIdsRef.current);
                setBeds(prev => {
                    pushUndo(prev);
                    return prev.filter(b => !toDelete.has(b.id));
                });
                setSelectedIds([]);
                setExtraSelectedIds(new Set());
            } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key) && selectedIdRef.current) {
                e.preventDefault();
                nudgeRef.current(e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0,
                    e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, []);

    // ── Bed actions ───────────────────────────────────────────────────────────
    const handleBedDrop = useCallback((bedId, x, y) => {
        setBeds(prev => {
            pushUndo(prev);
            return prev.map(b => b.id === bedId ? { ...b, x, y } : b);
        });
    }, []);

    const handleBedClick = useCallback((bedId, shiftKey = false) => {
        if (shiftKey && bedId) {
            // Shift+click: toggle bed in/out of extra selection
            setExtraSelectedIds(prev => {
                const next = new Set(prev);
                if (next.has(bedId)) {
                    next.delete(bedId);
                } else {
                    next.add(bedId);
                }
                return next;
            });
        } else {
            // Normal click: single selection
            setSelectedIds(bedId ? [bedId] : []);
            setExtraSelectedIds(new Set());
        }
    }, []);

    function addBed({ wFt, hFt, ori = 'NS' }) {
        // Always assign the lowest label number not currently in use,
        // so deleted beds' numbers are immediately reused (gap-filling).
        const _usedLabels = new Set(beds.map(b => b.label));
        let label = 1;
        while (_usedLabels.has(label)) label++;

        const rotation = ori === 'EW' ? 90 : 0;
        // Effective footprint on the canvas (accounting for 90° rotation)
        const footW = ori === 'EW' ? hFt * PX_PER_FT : wFt * PX_PER_FT;
        const footH = ori === 'EW' ? wFt * PX_PER_FT : hFt * PX_PER_FT;
        const gapPx = minGapFt * PX_PER_FT;
        // ── Find the first genuinely-empty slot via grid scan ─────────────────
        // Scans column-major (left→right, top→bottom) at stride intervals
        // and returns the first position with no overlap. This is O(slots × beds)
        // but guaranteed to find an empty spot if one exists.
        let baseX = snap(PX_PER_FT);
        let baseY = snap(PX_PER_FT);
        if (spaceInfo) {
            const stepX = footW + gapPx;
            const stepY = footH + gapPx;
            // ── Find the first genuinely-empty slot via grid scan (VISUAL space) ──
        // cx, cy are candidates for the visual TL of the new bed.
        // Other beds' positions are also converted to visual bounds via bedBoundsFromStored.
        const { ox: vox, oy: voy } = visualOffset({ rotation, wFt, hFt });
        let found = false;
        outer: for (let cv = 0; cv + footH <= spaceInfo.hPx; cv += stepY) {
            for (let cu = 0; cu + footW <= spaceInfo.wPx; cu += stepX) {
                let overlaps = false;
                for (const other of beds) {
                    const ob = bedBoundsFromStored(other);
                    if (cu < ob.right + gapPx && cu + footW + gapPx > ob.left &&
                        cv < ob.bottom + gapPx && cv + footH + gapPx > ob.top) {
                        overlaps = true; break;
                    }
                }
                if (!overlaps) {
                    // cu, cv are visual TL → convert to stored position
                    baseX = snap(cu - vox);
                    baseY = snap(cv - voy);
                    found = true; break outer;
                }
            }
        }
        if (!found) {
            // Space full — place near origin and resolveOverlap will handle it
            const clVL = Math.max(0, Math.min(PX_PER_FT, spaceInfo.wPx - footW));
            const clVT = Math.max(0, Math.min(PX_PER_FT, spaceInfo.hPx - footH));
            baseX = snap(clVL - vox);
            baseY = snap(clVT - voy);
        }

        }

        const rowCount = Math.max(1, Math.floor((wFt * PX_PER_FT) / (DEFAULT_SNAP_FT * PX_PER_FT)));
        const newBed = {
            id: makeId(),
            label,
            x: baseX,
            y: baseY,
            rotation,
            wFt,
            hFt,
            rows: Array(rowCount).fill(null),
        };

        // ── Run 3-pass collision resolution so the new bed never overlaps ─────
        // existing beds regardless of their size or mixed-size scenarios.
        let tempBeds = [...beds, newBed];
        let resolved = { x: baseX, y: baseY };
        for (let pass = 0; pass < 3; pass++) {
            resolved = resolveOverlap(newBed.id, resolved.x, resolved.y, tempBeds, spaceInfo, minGapFt);
            // Update the temp bed position for the next pass
            tempBeds = tempBeds.map(b => b.id === newBed.id ? { ...b, x: resolved.x, y: resolved.y } : b);
        }
        const finalBed = { ...newBed, x: snap(resolved.x), y: snap(resolved.y) };

        setBeds(prev => { pushUndo(prev); return [...prev, finalBed]; });
        setSelectedIds([finalBed.id]);
        setExtraSelectedIds(new Set());
    }

    function rotateBed() {
        if (!selectedId) return;
        setBeds(prev => {
            pushUndo(prev);
            return prev.map(b =>
                b.id === selectedId
                    ? { ...b, rotation: ((b.rotation ?? 0) + 90) % 360 }
                    : b
            );
        });
    }

    function deleteBed() {
        if (!selectedId) return;
        setBeds(prev => { pushUndo(prev); return prev.filter(b => b.id !== selectedId); });
        setSelectedIds([]);
        setExtraSelectedIds(new Set());
    }

    function deleteSelected() {
        const toDelete = new Set(allSelectedIds);
        if (toDelete.size === 0) return;
        setBeds(prev => { pushUndo(prev); return prev.filter(b => !toDelete.has(b.id)); });
        setSelectedIds([]);
        setExtraSelectedIds(new Set());
    }

    function assignCrop(cropId) {
        if (!selectedId) return;
        setBeds(prev => {
            pushUndo(prev);
            return prev.map(b => b.id === selectedId ? { ...b, cropId } : b);
        });
        setShowCropPicker(false); // eslint-disable-line

        // companion check vs all other beds (first non-null row)
        if (cropId) {
            const otherCropIds = beds
                .filter(b => b.id !== selectedId)
                .flatMap(b => (b.rows ?? []).filter(Boolean));
            const warnings = [...new Set(otherCropIds)]
                .map(otherId => getBadCompanionWarning(cropId, otherId))
                .filter(Boolean)
                .filter((w, i, arr) => arr.indexOf(w) === i);
            if (warnings.length > 0) setCompanionAlert({ warnings });
        }
    }

    function assignRowCrop(rowIdx, cropId) {
        if (!selectedId) return;
        setBeds(prev => {
            pushUndo(prev);
            return prev.map(b => {
                if (b.id !== selectedId) return b;
                const newRows = [...(b.rows ?? [])];
                newRows[rowIdx] = cropId;
                return { ...b, rows: newRows };
            });
        });
        if (cropId) {
            const otherCropIds = beds
                .filter(b => b.id !== selectedId)
                .flatMap(b => (b.rows ?? []).filter(Boolean));
            const warnings = [...new Set(otherCropIds)]
                .map(otherId => getBadCompanionWarning(cropId, otherId))
                .filter(Boolean)
                .filter((w, i, arr) => arr.indexOf(w) === i);
            if (warnings.length > 0) setCompanionAlert({ warnings });
        }
    }

    // Assign a crop to a specific 1ft cell in the selected bed.
    // key = "col_row" string, or '__clear__' to wipe all cells.
    function assignCell(key, cropId) {
        if (!selectedId) return;
        setBeds(prev => {
            pushUndo(prev);
            return prev.map(b => {
                if (b.id !== selectedId) return b;
                if (key === '__clear__') return { ...b, cells: {} };
                const newCells = { ...(b.cells ?? {}) };
                if (cropId) newCells[key] = cropId;
                else delete newCells[key];
                return { ...b, cells: newCells };
            });
        });
        if (cropId && cropId !== '__clear__') {
            const otherCropIds = beds
                .filter(b => b.id !== selectedId)
                .flatMap(b => Object.values(b.cells ?? {}).filter(Boolean));
            const warnings = [...new Set(otherCropIds)]
                .map(otherId => getBadCompanionWarning(cropId, otherId))
                .filter(Boolean)
                .filter((w, i, arr) => arr.indexOf(w) === i);
            if (warnings.length > 0) setCompanionAlert({ warnings });
        }
    }

    function clearAll() {
        pushUndo(beds);
        setBeds([]);
        setSelectedIds([]);
        setExtraSelectedIds(new Set());
        bedCounter.current = 1;
    }

    // Conflict crop IDs across all OTHER beds (for picker badges)
    const conflictCropIds = useMemo(() => {
        return new Set(
            beds
                .filter(b => b.id !== selectedId && b.cropId)
                .map(b => b.cropId)
        );
    }, [beds, selectedId]);

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <View style={[styles.container, Platform.OS === 'web' && { overflow: 'hidden', maxHeight: '100dvh' }]}>
            {/* Companion conflict flash banner */}
            {companionAlert && (
                <CompanionAlertBanner
                    warnings={companionAlert.warnings}
                    onDismiss={() => setCompanionAlert(null)}
                />
            )}
            <View style={styles.topbar}>
                <Link label="Back" iconOnly icon="arrow-left" onPress={() => navigation.goBack()} />
                <Brand navigation={navigation} small={isNarrow} />
                <View style={e.flex}>
                    <Text style={e.label}>{showCellGrid ? 'Assign crops' : 'Arrange beds'}</Text>
                    <Text style={e.caption}>{beds.length} {beds.length === 1 ? 'bed' : 'beds'} · {selectedCount ? selectedCount+' selected' : 'Select a bed to move it'}</Text>
                </View>
            </View>

            {/* Canvas row: sidebar (web desktop/tablet) + canvas */}
            <View style={{ flex: 1, flexDirection: 'row' }}>
                {/* Left sidebar — web wide viewports only */}
                {Platform.OS === 'web' && !isNarrow && (
                    <ScrollView style={styles.leftRail} keyboardShouldPersistTaps="handled">
                    <AddBedSidebar orientation={route?.params?.orientation} bedList={beds} choose={handleBedClick} nudge={nudge}
                        onAdd={addBed}
                        selectedBed={selectedBed}
                        selectedCount={selectedCount}
                        onRotate={rotateBed}
                        onDelete={deleteBed}
                        onDeleteSelected={deleteSelected}
                        onAssignCrops={() => setShowCellGrid(true)}
                        onClearAll={clearAll}
                        undoStack={undoStack}
                        onUndo={undo}
                        snapFt={DEFAULT_SNAP_FT}
                        minGapFt={minGapFt}
                        onMinGapChange={setMinGapFt}
                        onReloadFromPlan={route?.params?.bedPlanJson ? (() => {
                            try {
                                const sp = route?.params?.spaceJson ? JSON.parse(route.params.spaceJson) : null;
                                const bedSuccessions = JSON.parse(route.params.bedPlanJson);
                                const reloadedBeds = buildBedsFromSuccessions(bedSuccessions, {
                                    cols:      sp?.bedsAcrossWidth  ?? 4,
                                    rowsCount: sp?.bedsAlongLength  ?? 2,
                                    bedW:      sp?.bedWidthFt        ?? 4,
                                    bedH:      sp?.bedLengthFt       ?? 8,
                                    pathW:     sp?.pathwayWidthFt    ?? 2,
                                });
                                if (reloadedBeds.length > 0) {
                                    pushUndo(beds);
                                    setBeds(reloadedBeds);
                                    bedCounter.current = reloadedBeds.length + 1;
                                }
                            } catch (e) { console.warn('[VisualBedLayout] reload error:', e); }
                        }) : null}
                    />
                    </ScrollView>
                )}
                <View style={{ flex: 1, height: canvasH }}>
                    <BedLayoutCanvas
                        beds={beds}
                        selectedIds={allSelectedIds}
                        onBedDrop={handleBedDrop}
                        onBedClick={handleBedClick}
                        width={canvasW}
                        height={canvasH}
                        spaceInfo={spaceInfo}
                        snapFt={DEFAULT_SNAP_FT}
                        minGapFt={minGapFt}
                    />
                </View>
            </View>

            {/* Compact bottom action bar — native OR narrow web (< 768px) */}
            {(Platform.OS !== 'web' || isNarrow) && (
                <View style={[styles.toolbar, Platform.OS === 'web' && { paddingBottom: 'max(4px, env(safe-area-inset-bottom, 0px))', height: 'auto', minHeight: 60 }]}>
                    <TouchableOpacity style={styles.toolBtn} onPress={() => Platform.OS === 'web' ? setMobileSheetOpen(true) : setShowAddBed(true)}>
                        <BotanicalIcon name="plus" size={18} color={Colors.primaryGreen} />
                        <Text style={styles.toolBtnLabel}>Add Bed</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.toolBtn, !selectedId && styles.toolBtnDisabled]}
                        onPress={() => setShowCellGrid(true)} disabled={!selectedId}
                    >
                        <BotanicalIcon name="feather" size={18} color={Colors.primaryGreen} />
                        <Text style={styles.toolBtnLabel}>Crops</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.toolBtn, !selectedId && styles.toolBtnDisabled]}
                        onPress={rotateBed} disabled={!selectedId}
                    >
                        <BotanicalIcon name="rotate-cw" size={18} color={Colors.primaryGreen} />
                        <Text style={styles.toolBtnLabel}>Rotate</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.toolBtn, !selectedId && styles.toolBtnDisabled]}
                        onPress={selectedCount > 1 ? deleteSelected : deleteBed} disabled={!selectedId}
                    >
                        <BotanicalIcon name="trash-2" size={18} color={Colors.dangerText} />
                        <Text style={[styles.toolBtnLabel, { color: Colors.dangerText }]}>Delete</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.toolBtn, !undoStack.length && styles.toolBtnDisabled]}
                        onPress={undo} disabled={!undoStack.length}
                    >
                        <BotanicalIcon name="corner-up-left" size={18} color={Colors.primaryGreen} />
                        <Text style={styles.toolBtnLabel}>Undo</Text>
                    </TouchableOpacity>
                    {Platform.OS === 'web' && isNarrow && (
                        <TouchableOpacity style={styles.toolBtn} onPress={() => setMobileSheetOpen(true)}>
                            <BotanicalIcon name="sliders" size={18} color={Colors.primaryGreen} />
                            <Text style={styles.toolBtnLabel}>Tools</Text>
                        </TouchableOpacity>
                    )}
                </View>
            )}

            {/* Expandable bottom sheet for AddBedSidebar tools on narrow web (< 768px) */}
            {Platform.OS === 'web' && isNarrow && (
                <Modal
                    visible={mobileSheetOpen}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setMobileSheetOpen(false)}
                >
                    <View style={styles.mobileSheetOverlay}>
                        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setMobileSheetOpen(false)} />
                        <View style={styles.mobileSheetContainer}>
                            <View style={styles.mobileSheetHandle} />
                            <View style={styles.mobileSheetHeader}>
                                <Text style={styles.mobileSheetTitle}>Bed Tools</Text>
                                <TouchableOpacity
                                    onPress={() => setMobileSheetOpen(false)}
                                    style={styles.mobileSheetCloseBtn}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                >
                                    <BotanicalIcon name="x" size={18} color={Colors.textSecondary} />
                                </TouchableOpacity>
                            </View>
                            <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                                <AddBedSidebar orientation={route?.params?.orientation} bedList={beds} choose={handleBedClick} nudge={nudge}
                                    fullWidth
                                    onAdd={(cfg) => { addBed(cfg); setMobileSheetOpen(false); }}
                                    selectedBed={selectedBed}
                                    selectedCount={selectedCount}
                                    onRotate={rotateBed}
                                    onDelete={() => { deleteBed(); setMobileSheetOpen(false); }}
                                    onDeleteSelected={() => { deleteSelected(); setMobileSheetOpen(false); }}
                                    onAssignCrops={() => { setMobileSheetOpen(false); setShowCellGrid(true); }}
                                    onClearAll={() => { clearAll(); setMobileSheetOpen(false); }}
                                    undoStack={undoStack}
                                    onUndo={undo}
                                    snapFt={DEFAULT_SNAP_FT}
                                    minGapFt={minGapFt}
                                    onMinGapChange={setMinGapFt}
                                    onReloadFromPlan={route?.params?.bedPlanJson ? (() => {
                                        try {
                                            const sp = route?.params?.spaceJson ? JSON.parse(route.params.spaceJson) : null;
                                            const bedSuccessions = JSON.parse(route.params.bedPlanJson);
                                            const reloadedBeds = buildBedsFromSuccessions(bedSuccessions, {
                                                cols:      sp?.bedsAcrossWidth  ?? 4,
                                                rowsCount: sp?.bedsAlongLength  ?? 2,
                                                bedW:      sp?.bedWidthFt        ?? 4,
                                                bedH:      sp?.bedLengthFt       ?? 8,
                                                pathW:     sp?.pathwayWidthFt    ?? 2,
                                            });
                                            if (reloadedBeds.length > 0) {
                                                pushUndo(beds);
                                                setBeds(reloadedBeds);
                                                bedCounter.current = reloadedBeds.length + 1;
                                            }
                                            setMobileSheetOpen(false);
                                        } catch (e) { console.warn('[VisualBedLayout] reload error:', e); }
                                    }) : null}
                                />
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            )}



            {/* Modals */}
            <CellGridOverlay
                visible={showCellGrid}
                bed={selectedBed}
                onAssignCell={assignCell}
                onClose={() => setShowCellGrid(false)}
            />
            <AddBedSheet
                visible={showAddBed}
                onAdd={addBed}
                onClose={() => setShowAddBed(false)}
            />
        </View>
    );
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    leftRail: { width:280, flexGrow:0, backgroundColor:Colors.surface },
    topbar: { flexDirection:'row', alignItems:'center', gap:12, height:56, paddingHorizontal:12, backgroundColor:Colors.surface, borderBottomWidth:1,borderColor:Colors.borderDecorative },
    container: { flex: 1, backgroundColor: Colors.canvas },

    header: {
        minHeight: 58, flexDirection: 'row', alignItems: 'center',
        backgroundColor: Colors.deepForest,
        paddingHorizontal: Spacing.md, gap: Spacing.sm,
        paddingTop: Platform.OS === 'web' ? 'max(6px, env(safe-area-inset-top, 0px))' : 0,
        paddingBottom: 6,
    },
    backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    backArrow: { fontSize: 28, color: Colors.textInverse, lineHeight: 32 },
    headerLabel: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.hudFocus, letterSpacing: 1.4, textTransform: 'uppercase' },
    headerTitle: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.textInverse },
    bedCount: { fontFamily: FontFamily.sansSemiBold, fontSize: 13, color: Colors.hudMuted, fontVariant: ['tabular-nums'] },

    toolbar: {
        height: 62, flexDirection: 'row', alignItems: 'center',
        backgroundColor: Colors.surface, borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative, paddingHorizontal: 8, gap: 4,
    },
    toolBtn: {
        flex: 1, alignItems: 'center', justifyContent: 'center',
        paddingVertical: 8, minHeight: 44, borderRadius: Radius.sm, gap: 2,
    },
    toolBtnDisabled: { opacity: 0.3 },
    toolBtnIcon: { fontSize: 20, color: Colors.primaryGreen },
    toolBtnLabel: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen, textAlign: 'center' },

    mobileSheetOverlay: {
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: Colors.scrim,
    },
    mobileSheetContainer: {
        backgroundColor: Colors.surface,
        borderTopLeftRadius: Radius.lg,
        borderTopRightRadius: Radius.lg,
        maxHeight: '80%',
        borderTopWidth: 1,
        borderColor: Colors.borderDecorative,
        paddingBottom: 24,
        ...Elevation.modal,
    },
    mobileSheetHandle: {
        width: 36, height: 4, borderRadius: 2,
        backgroundColor: Colors.borderDecorative,
        alignSelf: 'center', marginTop: 8, marginBottom: 4,
    },
    mobileSheetHeader: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 16, paddingBottom: 6,
        borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
    },
    mobileSheetTitle: {
        fontFamily: FontFamily.display, fontSize: 18, color: Colors.primaryGreen,
    },
    mobileSheetCloseBtn: {
        width: 44, height: 44, borderRadius: 18,
        backgroundColor: Colors.inset, alignItems: 'center', justifyContent: 'center',
    },

    emptyOverlay: {
        position: 'absolute', top: 58, left: 0, right: 0,
        bottom: 62, alignItems: 'center', justifyContent: 'center',
        padding: 40, pointerEvents: 'none',
    },
    emptyIcon: { fontSize: 56, marginBottom: 16 },
    emptyTitle: { ...TypeScale.pageTitleMobile, color: Colors.primaryGreen, marginBottom: 10 },
    emptyBody: { ...TypeScale.body, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
});

const picker = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: Colors.scrim },
    sheet: {
        backgroundColor: Colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
        paddingHorizontal: Spacing.lg, paddingBottom: 36, maxHeight: '80%', ...Elevation.modal,
    },
    handle: { width: 36, height: 4, backgroundColor: Colors.borderDecorative, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: 10 },
    title: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.primaryGreen, marginBottom: Spacing.sm },
    search: {
        borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm,
        padding: 10, fontFamily: FontFamily.sansRegular, fontSize: 16, color: Colors.textPrimary, marginBottom: Spacing.sm,
        backgroundColor: Colors.canvas,
    },
    scroll: { flex: 1 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 24 },
    cropCard: {
        width: 80, alignItems: 'center', padding: 8, borderRadius: Radius.sm,
        backgroundColor: Colors.inset, borderWidth: 1.5, borderColor: 'transparent',
    },
    cropCardSelected: { borderColor: Colors.primaryGreen, backgroundColor: Colors.selectedBg },
    cropCardConflict: { borderColor: Colors.dangerText, backgroundColor: Colors.dangerBg },
    cropImg: { width: 56, height: 56, borderRadius: 8, marginBottom: 4 },
    clearIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
    cropName: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen, textAlign: 'center' },
    checkBadge: {
        position: 'absolute', top: 4, right: 4, width: 18, height: 18,
        borderRadius: 9, backgroundColor: Colors.primaryGreen, alignItems: 'center', justifyContent: 'center',
    },
    checkText: { color: Colors.textInverse, fontSize: 12, fontFamily: FontFamily.sansBold },
    conflictBadge: {
        position: 'absolute', top: 4, right: 4, width: 20, height: 20,
        borderRadius: 10, backgroundColor: Colors.dangerText, alignItems: 'center', justifyContent: 'center',
    },
    conflictBadgeText: { fontSize: 12, lineHeight: 14 },
});

const addSheet = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: Colors.scrim },
    sheet: {
        backgroundColor: Colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
        paddingHorizontal: Spacing.lg, paddingBottom: 40, ...Elevation.modal,
    },
    handle: { width: 36, height: 4, backgroundColor: Colors.borderDecorative, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: 10 },
    title: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.primaryGreen, marginBottom: 4 },
    sub: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, marginBottom: Spacing.md },
    presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: Spacing.lg },
    preset: {
        paddingVertical: 8, paddingHorizontal: 14, borderRadius: Radius.sm,
        backgroundColor: Colors.inset, borderWidth: 1.5, borderColor: Colors.borderDecorative,
    },
    presetText: { fontFamily: FontFamily.sansSemiBold, fontSize: 13, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    dimRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: Spacing.lg },
    dimField: { flex: 1, gap: 4 },
    dimLabel: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.textSecondary },
    dimInput: {
        borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm,
        padding: 10, fontFamily: FontFamily.sansBold, fontSize: 18, color: Colors.primaryGreen,
        textAlign: 'center', backgroundColor: Colors.canvas, fontVariant: ['tabular-nums'],
    },
    dimX: { fontSize: 22, color: Colors.textSecondary, fontWeight: '300', marginTop: 18 },
    addBtn: { backgroundColor: Colors.primaryGreen, borderRadius: Radius.md, paddingVertical: 15, alignItems: 'center' },
    addBtnText: { color: Colors.textInverse, fontFamily: FontFamily.sansBold, fontSize: 16, letterSpacing: 0.3 },
});

// ─── BedRowSheet Styles ────────────────────────────────────────────────────────
const rowSheet = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: Colors.scrim },
    sheet: {
        backgroundColor: Colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
        paddingHorizontal: Spacing.lg, paddingBottom: 36, maxHeight: '80%', ...Elevation.modal,
    },
    handle: { width: 36, height: 4, backgroundColor: Colors.borderDecorative, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: 10 },
    title: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.primaryGreen, marginBottom: 4 },
    sub: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, marginBottom: Spacing.md },
    // Row list item
    rowItem: {
        flexDirection: 'row', alignItems: 'center', gap: 10,
        paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
    },
    rowSwatch: { width: 12, height: 36, borderRadius: 4 },
    rowLabel: { width: 48, fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.textSecondary },
    rowImg: { width: 32, height: 32, borderRadius: 6 },
    rowCrop: { flex: 1, fontFamily: FontFamily.sansSemiBold, fontSize: 13, color: Colors.primaryGreen },
    rowEdit: { fontSize: 20, color: Colors.textSecondary },
    // Done button
    doneBtn: { backgroundColor: Colors.primaryGreen, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.md },
    doneBtnText: { color: Colors.textInverse, fontFamily: FontFamily.sansBold, fontSize: 16 },
    // Crop picker (inline in row picker sub-view)
    search: {
        borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm,
        padding: 10, fontFamily: FontFamily.sansRegular, fontSize: 16, color: Colors.textPrimary, marginBottom: Spacing.sm,
        backgroundColor: Colors.canvas,
    },
    scroll: { flex: 1 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 24 },
    cropCard: {
        width: 80, alignItems: 'center', padding: 8, borderRadius: Radius.sm,
        backgroundColor: Colors.inset, borderWidth: 1.5, borderColor: 'transparent',
    },
    cropCardSelected: { borderColor: Colors.primaryGreen, backgroundColor: Colors.selectedBg },
    cropImg: { width: 56, height: 56, borderRadius: 8, marginBottom: 4 },
    clearIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
    cropName: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen, textAlign: 'center' },
    checkBadge: { position: 'absolute', top: 4, right: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: Colors.primaryGreen, alignItems: 'center', justifyContent: 'center' },
    checkText: { color: Colors.textInverse, fontSize: 12, fontFamily: FontFamily.sansBold },
});
