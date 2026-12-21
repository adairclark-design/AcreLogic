import { ScrollView, useWindowDimensions } from 'react-native';
import { Inspector } from '../components/ui/Spatial';
import { e, Link } from '../components/ui/Entry';
import { m, Choice, Workspace } from '../components/ui/Market';
import GlobalNavBar from '../components/GlobalNavBar';
/**
 * FarmCanvasScreen.js
 * ════════════════════
 * Phase 2: Interactive Konva.js drag-and-drop farm layout canvas.
 *
 * Features:
 *   • Freely draggable block rectangles on a north-aligned canvas
 *   • Proportional sizing: block width ∝ bedCount, height ∝ bedLengthFt
 *   • Snap-to-grid on drag end (24ft grid cells → 1px = 1ft)
 *   • Compass rose (N/S/E/W) + cardinal grid lines
 *   • Family color-fills with crop density hatching
 *   • Bisecting road displayed as internal divider line
 *   • Pinch-to-zoom + scroll-wheel zoom + click-drag pan
 *   • Tap block → BlockDetailScreen
 *   • All positions auto-saved to persistence on drag end
 *
 * Web-only: Konva requires the DOM canvas API.
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { PlanColors as Colors, Typography, FontFamily, TypeScale, Spacing, Radius, Elevation } from '../theme';
import { BotanicalIcon, CropPhoto } from '../components/ui';
import { loadBlockBeds, loadBlocks, loadBlocksForPlan, saveBlock } from '../services/persistence';
import { totalPlantedSqFt } from '../services/farmUtils';
import HomeLogoButton from '../components/HomeLogoButton';

// ─── Constants ────────────────────────────────────────────────────────────────
const PX_PER_FT = 3;        // baseline: 3 canvas pixels per real foot
const SNAP_GRID = 24;       // snap to 24ft (72px) grid
const MIN_BLOCK_W = 80;     // minimum rendered pixel width
const MIN_BLOCK_H = 60;     // minimum rendered pixel height
const MAX_BLOCK_W = 320;    // maximum rendered pixel width (prevents giant blocks)
const GAP_PX = 24;          // guaranteed gap between blocks in auto-layout
const CANVAS_PAD = 60;      // padding around content

// Family → fill color map (light fills for canvas)
const FAMILY_FILLS = {
    'Brassica & Chicories': Colors.successBg,
    'Alliums': Colors.warningBg,
    'Nightshades': Colors.accentSoft,
    'Summer Cucurbits': Colors.infoBg,
    'Winter Cucurbits': Colors.infoBg,
    'Legumes': Colors.successBg,
    'Root Crops': Colors.accentSoft,
    'Greens & Herbs': Colors.successBg,
    'Cover Crop / Fallow': Colors.borderDecorative,
    'Mixed (no restriction)': Colors.successBg,
};
const FAMILY_STROKE = {
    'Brassica & Chicories': Colors.successText,
    'Alliums': Colors.warningText,
    'Nightshades': Colors.accentText,
    'Summer Cucurbits': Colors.infoText,
    'Winter Cucurbits': Colors.infoText,
    'Legumes': Colors.successText,
    'Root Crops': Colors.accentText,
    'Greens & Herbs': Colors.successText,
    'Cover Crop / Fallow': Colors.infoText,
    'Mixed (no restriction)': Colors.primaryGreen,
};

// ─── Block geometry helpers ────────────────────────────────────────────────────
// Raw proportional size at baseline PX_PER_FT (used only for ratio calculations)
function blockPixelSize(block, scale = 1) {
    const bedW = (block.bedWidthFt ?? 2.5) + (block.pathwayWidthFt ?? 4);
    const cols = Math.ceil((block.bedCount ?? 8) / 2); // beds across (2 rows deep E↔W)
    const w = Math.max(MIN_BLOCK_W, cols * bedW * PX_PER_FT * scale);
    const h = Math.max(MIN_BLOCK_H, (block.bedLengthFt ?? 100) * PX_PER_FT * scale);
    return { w, h };
}

// Compute a uniform scale factor so the WIDEST block never exceeds MAX_BLOCK_W.
// All blocks share the same scale, preserving proportionality.
function dynamicScale(blocks) {
    if (!blocks || blocks.length === 0) return 1;
    let maxW = 0;
    blocks.forEach(b => {
        const bedW = (b.bedWidthFt ?? 2.5) + (b.pathwayWidthFt ?? 4);
        const cols = Math.ceil((b.bedCount ?? 8) / 2);
        const rawW = cols * bedW * PX_PER_FT;
        if (rawW > maxW) maxW = rawW;
    });
    if (maxW <= 0) return 1;
    return Math.min(1, MAX_BLOCK_W / maxW); // never scale UP, only DOWN
}

// Proper row-flow auto-layout: guaranteed no overlaps.
// Places blocks left-to-right, wrapping when row would exceed canvasW.
function buildAutoLayout(blocks, canvasW, scale) {
    const positions = {};
    const usableW = Math.max(canvasW - CANVAS_PAD * 2, 300);
    let rowX = CANVAS_PAD, rowY = CANVAS_PAD, rowH = 0;
    blocks.forEach(block => {
        const { w, h } = blockPixelSize(block, scale);
        // Wrap to next row if this block would overflow
        if (rowX + w > CANVAS_PAD + usableW && rowX > CANVAS_PAD) {
            rowX = CANVAS_PAD;
            rowY += rowH + GAP_PX;
            rowH = 0;
        }
        positions[block.id] = { x: rowX, y: rowY };
        rowX += w + GAP_PX;
        rowH = Math.max(rowH, h);
    });
    return positions;
}

function snap(val, grid = SNAP_GRID * PX_PER_FT) {
    return Math.round(val / grid) * grid;
}

// ─── Web-only Konva canvas ─────────────────────────────────────────────────────
function KonvaCanvas({ blocks, onBlockMove, onBlockClick, canvasW, canvasH }) {
    const stageRef = useRef(null);
    const konvaRef = useRef(null); // holds { Stage, Layer, Rect, Text, Line, Group }

    // Dynamically import Konva (web only)
    useEffect(() => {
        if (Platform.OS !== 'web') return;
        import('konva').then(Konva => {
            import('konva/lib/shapes/Rect').catch(() => { });
            konvaRef.current = Konva.default ?? Konva;
            initCanvas();
        });
    }, []);

    useEffect(() => {
        if (stageRef.current) renderBlocks();
    }, [blocks, canvasW, canvasH]);

    const initCanvas = () => {
        if (!stageRef.current) return;
        const stageContainer = stageRef.current;
    };

    function renderBlocks() {
        if (!stageRef.current || !konvaRef.current) return;
        // Use the imperative Konva APIs to draw blocks
        // (we're not using react-konva JSX here to avoid SSR issues)
    }

    return <div id="konva-container" ref={stageRef} style={{ width: '100%', height: '100%' }} />;
}

// ─── Pure HTML5 Canvas implementation (more reliable in Expo Web) ──────────────
function FarmCanvas({ selected, controls, blocks, onBlockMove, onBlockClick, width, height }) {
    const canvasRef = useRef(null);
    const blocksRef = useRef(blocks);
    const onBlockMoveRef = useRef(onBlockMove);
    const onBlockClickRef = useRef(onBlockClick);
    blocksRef.current = blocks;
    onBlockMoveRef.current = onBlockMove;
    onBlockClickRef.current = onBlockClick;

    const dpr = Platform.OS === 'web' && typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;

    const stateRef = useRef({
        positions: {},      // blockId → { x, y }
        scale: 1,           // uniform scale factor (set from dynamicScale)
        dragging: null,     // { blockId, startX, startY, origX, origY }
        pan: { x: 0, y: 0 },
        zoom: 1,
        panning: false,
        panStart: null,
        pinch: null,        // { startDist, startZoom, startMid, startPan }
    });
    const [, forceRender] = useState(0);

    // ── Auto-layout: runs every time blocks change ────────────────────────────
    // Strategy:
    //   • Compute a new scale from current blocks (auto-fits largest block)
    //   • Blocks with a saved canvasPos restore to their last dragged position
    //   • Blocks without canvasPos get row-flow auto-placed
    //   • All coordinate state lives in stateRef so every event handler is consistent
    useEffect(() => {
        const st = stateRef.current;
        const scale = dynamicScale(blocks);
        st.scale = scale;   // kept in stateRef — read by hitTest, redraw, etc.

        // Split blocks: those with a saved position vs those needing auto-placement
        const positioned = {};
        const needsPlace = [];
        blocks.forEach(block => {
            if (block.canvasPos) {
                positioned[block.id] = block.canvasPos; // restore last dragged pos
            } else if (st.positions[block.id]) {
                positioned[block.id] = st.positions[block.id]; // keep in-session pos
            } else {
                needsPlace.push(block);
            }
        });

        // Find bottom of already-positioned blocks to place new ones below
        const existingMaxY = Object.values(positioned).reduce(
            (max, p) => Math.max(max, p.y), CANVAS_PAD
        );
        const yOffset = Object.keys(positioned).length > 0 ? existingMaxY + GAP_PX * 4 : 0;

        const autoPositions = buildAutoLayout(needsPlace, width, scale);

        // Merge: restore saved, keep in-session, auto-place new
        st.positions = { ...positioned };
        Object.entries(autoPositions).forEach(([id, pos]) => {
            st.positions[id] = { x: pos.x, y: pos.y + yOffset };
        });

        redraw();
    }, [blocks]);

    // ── Draw everything ───────────────────────────────────────────────────────
    const redraw = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const st = stateRef.current;
        const { zoom, pan } = st;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        // Background
        ctx.fillStyle = Colors.inset;
        ctx.fillRect(0, 0, width, height);

        ctx.save();
        ctx.translate(pan.x, pan.y);
        ctx.scale(zoom, zoom);

        // Grid dots
        ctx.fillStyle = Colors.grid;
        const gridSpacing = SNAP_GRID * PX_PER_FT;
        const startX = Math.floor(-pan.x / zoom / gridSpacing) * gridSpacing - gridSpacing;
        const startY = Math.floor(-pan.y / zoom / gridSpacing) * gridSpacing - gridSpacing;
        const endX = startX + (width / zoom) + gridSpacing * 2;
        const endY = startY + (height / zoom) + gridSpacing * 2;
        for (let x = startX; x < endX; x += gridSpacing) {
            for (let y = startY; y < endY; y += gridSpacing) {
                ctx.beginPath();
                ctx.arc(x, y, 1.5, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Draw each block
        blocks.forEach(block => {
            const pos = st.positions[block.id] ?? { x: 100, y: 100 };
            const { w, h } = blockPixelSize(block, st.scale);  // use stateRef scale
            const fill = FAMILY_FILLS[block.familyAssignment] ?? Colors.successBg;
            const stroke = FAMILY_STROKE[block.familyAssignment] ?? Colors.primaryGreen;
            const isDragging = st.dragging?.blockId === block.id;

            // Shadow
            if (isDragging) {
                ctx.shadowColor = Colors.shadow;
                ctx.shadowBlur = 16;
                ctx.shadowOffsetY = 6;
            }

            // Body
            ctx.fillStyle = fill;
            ctx.strokeStyle = stroke;
            if (block.id === selected) ctx.strokeStyle = Colors.focus;
            ctx.lineWidth = (block.id === selected ? 2 : isDragging ? 3 : 1) / zoom;
            roundRect(ctx, pos.x, pos.y, w, h, 8);
            ctx.fill();
            ctx.stroke();

            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;

            // Bed row lines (hatching)
            ctx.strokeStyle = Colors.grid;
            ctx.lineWidth = 1;
            const bedH = (block.bedWidthFt ?? 2.5) * PX_PER_FT;
            const pathH = (block.pathwayWidthFt ?? 4) * PX_PER_FT;
            const unitH = bedH + pathH;
            let ry = pos.y + unitH;
            while (ry < pos.y + h) {
                ctx.beginPath();
                ctx.moveTo(pos.x + 4, ry);
                ctx.lineTo(pos.x + w - 4, ry);
                ctx.stroke();
                ry += unitH;
            }

            // Bisecting road line
            if (block.bisectingRoad?.enabled) {
                ctx.strokeStyle = Colors.borderDecorative;
                ctx.lineWidth = (block.bisectingRoad.widthFt ?? 14) * PX_PER_FT * 0.5;
                if (block.bisectingRoad.orientation === 'NS') {
                    ctx.beginPath();
                    ctx.moveTo(pos.x + w / 2, pos.y);
                    ctx.lineTo(pos.x + w / 2, pos.y + h);
                    ctx.stroke();
                } else {
                    ctx.beginPath();
                    ctx.moveTo(pos.x, pos.y + h / 2);
                    ctx.lineTo(pos.x + w, pos.y + h / 2);
                    ctx.stroke();
                }
            }

            // Solid label plate keeps the bed pattern out of the text.
            ctx.fillStyle = Colors.surface;
            ctx.fillRect(pos.x + 3, pos.y + 4, w - 6, 34);
            ctx.fillStyle = Colors.textPrimary;
            ctx.font = `bold ${Math.max(11, Math.min(15, w / 8))}px -apple-system, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(block.name, pos.x + w / 2, pos.y + 8, w - 12);

            // Bed count + length
            ctx.font = `${Math.max(9, Math.min(12, w / 10))}px -apple-system, system-ui, sans-serif`;
            ctx.fillStyle = Colors.textSecondary;
            ctx.fillText(`${block.bedCount} beds × ${block.bedLengthFt}ft`, pos.x + w / 2, pos.y + 24);

            // Sq ft
            const sqFt = totalPlantedSqFt(block);
            ctx.font = `9px -apple-system, system-ui, sans-serif`;
            ctx.fillStyle = Colors.textPrimary;
            ctx.fillText(`${sqFt.toLocaleString()} sq ft`, pos.x + w / 2, pos.y + h - 14);

            // Drag hint
            if (isDragging) {
                ctx.font = 'bold 9px sans-serif';
                ctx.fillStyle = stroke;
                ctx.fillText('◉ dragging', pos.x + w / 2, pos.y + 38);
            }
        });

        // Compass rose (fixed, top-right)
        ctx.restore();
        drawCompass(ctx, width - 34, 30, 20);
    }, [blocks, width, height, dpr, selected]);

    useEffect(() => {
        controls.current = (id, dx, dy) => {
            const st = stateRef.current;
            const previous = st.positions[id];
            if (!previous) return;
            const unit = SNAP_GRID * PX_PER_FT;
            const pos = { x:snap(previous.x + dx * unit), y:snap(previous.y + dy * unit) };
            st.positions[id] = pos;
            onBlockMoveRef.current(id,pos);
            redraw();
        };
        return () => { controls.current = null; };
    }, [controls, redraw]);

    useEffect(() => { redraw(); }, [blocks, redraw]);

    // ── Compass ───────────────────────────────────────────────────────────────
    function drawCompass(ctx, cx, cy, r) {
        ctx.save();
        ctx.fillStyle = Colors.surface;
        ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = Colors.grid; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.stroke();

        const dirs = [
            { l: 'N', a: -Math.PI / 2, c: Colors.dangerText },
            { l: 'S', a: Math.PI / 2, c: Colors.primaryGreen },
            { l: 'E', a: 0, c: Colors.primaryGreen },
            { l: 'W', a: Math.PI, c: Colors.primaryGreen },
        ];
        dirs.forEach(({ l, a, c }) => {
            const tx = cx + Math.cos(a) * (r - 4);
            const ty = cy + Math.sin(a) * (r - 4);
            ctx.fillStyle = c;
            ctx.font = `bold ${l === 'N' ? 13 : 11}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(l, tx, ty);
        });
        ctx.restore();
    }

    // ── RoundRect helper ──────────────────────────────────────────────────────
    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    // ── Hit test ──────────────────────────────────────────────────────────────
    const hitTest = useCallback((canvasX, canvasY) => {
        const st = stateRef.current;
        const list = blocksRef.current;
        const wx = (canvasX - st.pan.x) / st.zoom;
        const wy = (canvasY - st.pan.y) / st.zoom;
        // Iterate in reverse so top-most block wins
        for (let i = list.length - 1; i >= 0; i--) {
            const block = list[i];
            const pos = st.positions[block.id];
            if (!pos) continue;
            const { w, h } = blockPixelSize(block, st.scale); // same scale as render
            if (wx >= pos.x && wx <= pos.x + w && wy >= pos.y && wy <= pos.y + h) {
                return block;
            }
        }
        return null;
    }, []);

    // ── Pointer helpers ───────────────────────────────────────────────────────
    const getClientXY = (src) => {
        const rect = canvasRef.current.getBoundingClientRect();
        return { x: src.clientX - rect.left, y: src.clientY - rect.top };
    };

    const getTouchMetrics = (t0, t1) => {
        const p0 = getClientXY(t0);
        const p1 = getClientXY(t1);
        return {
            dist: Math.hypot(p1.x - p0.x, p1.y - p0.y),
            mid: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 },
        };
    };

    const startSinglePointer = useCallback((x, y) => {
        const st = stateRef.current;
        const block = hitTest(x, y);
        if (block) {
            const pos = st.positions[block.id] ?? { x: 0, y: 0 };
            st.dragging = { blockId: block.id, startX: x, startY: y, origX: pos.x, origY: pos.y, moved: false };
        } else {
            st.panning = true;
            st.panStart = { x: x - st.pan.x, y: y - st.pan.y };
        }
    }, [hitTest]);

    const moveSinglePointer = useCallback((x, y) => {
        const st = stateRef.current;
        if (st.dragging) {
            const dx = (x - st.dragging.startX) / st.zoom;
            const dy = (y - st.dragging.startY) / st.zoom;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) st.dragging.moved = true;
            st.positions[st.dragging.blockId] = {
                x: st.dragging.origX + dx,
                y: st.dragging.origY + dy,
            };
            redraw();
        } else if (st.panning && st.panStart) {
            st.pan = { x: x - st.panStart.x, y: y - st.panStart.y };
            redraw();
        }
    }, [redraw]);

    const endSinglePointer = useCallback(() => {
        const st = stateRef.current;
        if (st.dragging) {
            const { blockId, moved } = st.dragging;
            if (!moved) {
                const block = blocksRef.current.find(b => b.id === blockId);
                if (block) onBlockClickRef.current(block);
            } else {
                const pos = st.positions[blockId];
                const snapped = { x: snap(pos.x), y: snap(pos.y) };
                st.positions[blockId] = snapped;
                onBlockMoveRef.current(blockId, snapped);
                redraw();
            }
            st.dragging = null;
        }
        st.panning = false;
        st.panStart = null;
    }, [redraw]);

    const onMouseDown = (e) => {
        const { x, y } = getClientXY(e);
        startSinglePointer(x, y);
        e.preventDefault();
    };

    const onMouseMove = (e) => {
        const { x, y } = getClientXY(e);
        moveSinglePointer(x, y);
        e.preventDefault();
    };

    const onMouseUp = () => {
        endSinglePointer();
    };

    // Attach native non-passive touch & wheel listeners (avoids passive listener console errors)
    useEffect(() => {
        if (Platform.OS !== 'web') return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const handleTouchStart = (e) => {
            const st = stateRef.current;
            if (e.touches.length === 2) {
                e.preventDefault();
                st.dragging = null;
                st.panning = false;
                st.panStart = null;
                const { dist, mid } = getTouchMetrics(e.touches[0], e.touches[1]);
                st.pinch = {
                    startDist: dist,
                    startZoom: st.zoom,
                    startMid: mid,
                    startPan: { ...st.pan },
                };
            } else if (e.touches.length === 1) {
                e.preventDefault();
                st.pinch = null;
                const { x, y } = getClientXY(e.touches[0]);
                startSinglePointer(x, y);
            }
        };

        const handleTouchMove = (e) => {
            const st = stateRef.current;
            if (e.touches.length === 2 && st.pinch && st.pinch.startDist > 0) {
                e.preventDefault();
                const { dist, mid } = getTouchMetrics(e.touches[0], e.touches[1]);
                const newZoom = Math.min(3, Math.max(0.3, st.pinch.startZoom * (dist / st.pinch.startDist)));
                const wx = (st.pinch.startMid.x - st.pinch.startPan.x) / st.pinch.startZoom;
                const wy = (st.pinch.startMid.y - st.pinch.startPan.y) / st.pinch.startZoom;
                st.zoom = newZoom;
                st.pan.x = mid.x - wx * newZoom;
                st.pan.y = mid.y - wy * newZoom;
                redraw();
            } else if (e.touches.length === 1) {
                e.preventDefault();
                const { x, y } = getClientXY(e.touches[0]);
                moveSinglePointer(x, y);
            }
        };

        const handleTouchEnd = (e) => {
            const st = stateRef.current;
            if (e.touches.length === 1 && st.pinch) {
                // Transitioned from 2-finger pinch down to 1 finger: continue panning smoothly
                st.pinch = null;
                const { x, y } = getClientXY(e.touches[0]);
                st.panning = true;
                st.panStart = { x: x - st.pan.x, y: y - st.pan.y };
                return;
            }
            if (e.touches.length < 2) {
                st.pinch = null;
            }
            if (e.touches.length === 0) {
                endSinglePointer();
            }
        };

        const handleWheel = (e) => {
            e.preventDefault();
            const st = stateRef.current;
            const { x, y } = getClientXY(e);
            const factor = e.deltaY > 0 ? 0.9 : 1.1;
            const newZoom = Math.min(3, Math.max(0.3, st.zoom * factor));
            st.pan.x = x - (x - st.pan.x) * (newZoom / st.zoom);
            st.pan.y = y - (y - st.pan.y) * (newZoom / st.zoom);
            st.zoom = newZoom;
            redraw();
        };

        canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
        canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
        canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
        canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });
        canvas.addEventListener('wheel', handleWheel, { passive: false });

        return () => {
            canvas.removeEventListener('touchstart', handleTouchStart);
            canvas.removeEventListener('touchmove', handleTouchMove);
            canvas.removeEventListener('touchend', handleTouchEnd);
            canvas.removeEventListener('touchcancel', handleTouchEnd);
            canvas.removeEventListener('wheel', handleWheel);
        };
    }, [startSinglePointer, moveSinglePointer, endSinglePointer, redraw]);

    // Zoom reset
    const resetView = () => {
        stateRef.current.pan = { x: 0, y: 0 };
        stateRef.current.zoom = 1;
        redraw();
    };

    if (Platform.OS !== 'web') {
        return (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                <Text style={{ color: Colors.textSecondary, fontStyle: 'italic', textAlign: 'center', padding: 32 }}>
                    The visual canvas is available in the web app.{'\n'}Use the list view on mobile.
                </Text>
            </View>
        );
    }

    return (
        <View style={{ flex: 1 }}>
            <canvas
                ref={canvasRef}
                width={Math.max(1, Math.round(width * dpr))}
                height={Math.max(1, Math.round(height * dpr))}
                style={{ display: 'block', width: `${width}px`, height: `${height}px`, cursor: 'grab', touchAction: 'none' }}
                onMouseDown={onMouseDown}
                onMouseMove={onMouseMove}
                onMouseUp={onMouseUp}
                onMouseLeave={onMouseUp}
            />
            {/* Toolbar */}
            <View style={styles.toolbar}>
                <TouchableOpacity style={styles.toolBtn} onPress={resetView}>
                    <BotanicalIcon name="rotate-ccw" size={14} color={Colors.textInverse} />
                    <Text style={styles.toolBtnText}>Reset</Text>
                </TouchableOpacity>
                <Text style={styles.toolHint}>Drag to move · Pinch or scroll to zoom · Tap to select</Text>
            </View>
        </View>
    );
}

// ─── Screen wrapper ──────────────────────────────────────────────────────────
export default function FarmCanvasScreen({ navigation, route }) {
    const farmProfile = route?.params?.farmProfile ?? null;
    const [blocks, setBlocks] = useState([]);
    const [dimensions, setDimensions] = useState(null);

    const planId = route?.params?.planId;

    useFocusEffect(useCallback(() => {
        setBlocks(loadBlocksForPlan(planId));
    }, [planId]));

    const handleMoveSave = useCallback((blockId, pos) => {
        // Save canvas position as gridPosition approximation
        const col = Math.round(pos.x / (SNAP_GRID * PX_PER_FT * 3));
        const row = Math.round(pos.y / (SNAP_GRID * PX_PER_FT * 3));
        const block = loadBlocksForPlan(planId).find(b => b.id === blockId);
        if (block) {
            saveBlock({ ...block, canvasPos: pos, gridPosition: { col: Math.min(2, Math.max(0, col)), row: Math.min(2, Math.max(0, row)), label: '' } });
        }
    }, [planId]);

    const handleBlockClick = useCallback((block) => {
        navigation.navigate('BlockDetail', { block, blockId: block.id, farmProfile, planId });
    }, [navigation, farmProfile, planId]);

    const onLayout = (e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
            setDimensions({ w: width, h: height });
        }
    };

    const [selected, setSelected] = useState(null);
    const [open, show] = useState(false);
    const wide = useWindowDimensions().width >= 960;
    const controls = useRef(null);
    const active = blocks.find(b => b.id === selected);
    const activeCrops = active ? [...new Set(Object.values(loadBlockBeds(active.id))
        .flatMap(bed => bed.successions.map(item => item.crop_id)).filter(Boolean))] : [];
    const inspect = <View style={e.stack}>
        <Text style={e.label}>Blocks · {blocks.length}</Text>
        <View style={m.wrap}>{blocks.map(b =>
            <Choice key={b.id} selected={selected === b.id} label={b.name} onPress={() => setSelected(b.id)} />
        )}</View>
        {active && <>
            <Text style={e.title}>{active.name}</Text>
            <Text style={e.body}>{active.bedCount} beds · {totalPlantedSqFt(active).toLocaleString()} ft²</Text>
            {!!activeCrops.length && <View style={m.wrap}>
                {activeCrops.map(id => <CropPhoto key={id} cropId={id} />)}
            </View>}
            <Text style={e.label}>Move on {SNAP_GRID} ft grid</Text>
            <View style={m.wrap}>{[['Left',-1,0],['Right',1,0],['Up',0,-1],['Down',0,1]].map(([dir,x,y]) =>
                <Link key={dir} icon={'arrow-'+dir.toLowerCase()} label={dir} onPress={() => controls.current?.(selected,x,y)} />
            )}</View>
            <Link icon="arrow-right" label="Open block" onPress={() => {show(false);handleBlockClick(active);}} />
        </>}
        <Text style={e.caption}>Drag a block to move it. Drag the grid to pan, or pinch to zoom.</Text>
    </View>;
    return <View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="FarmDesigner" />
        <Workspace bottomNav={false} maxWidth={1800}>
            <View style={m.toolbar}>
                <Text style={[e.title,e.flex]}>Farm canvas</Text>
                {!wide && <Link label="Blocks" onPress={() => show(true)} />}
                <Link label="Add" icon="plus" onPress={() => navigation.navigate('BlockSetupWizard',{farmProfile,planId})} />
            </View>
            <View style={[e.flex,e.columns]}>
                <View style={[e.flex,styles.frame]} onLayout={onLayout}>
                    {!blocks.length ? <Text style={m.note}>Add a block to start arranging your farm.</Text> :
                        dimensions && <FarmCanvas blocks={blocks} selected={selected} controls={controls}
                            onBlockMove={handleMoveSave} onBlockClick={b => {setSelected(b.id);if (!wide) show(true);}}
                            width={dimensions.w} height={dimensions.h} />}
                </View>
                {wide && <ScrollView style={styles.inspector}>{inspect}</ScrollView>}
            </View>
            {!wide && open && <Inspector title="Arrange blocks" close={() => show(false)}>{inspect}</Inspector>}
        </Workspace>
    </View>;
}

const styles = StyleSheet.create({
    inspector: { width:300, flexGrow:0, backgroundColor:Colors.surface, padding:16, borderRadius:12 },
    frame: { borderRadius:12, overflow:'hidden', backgroundColor:Colors.inset },
    container: { flex: 1, backgroundColor: Colors.canvas },

    header: {
        flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
        paddingTop: Platform.OS === 'web' ? Spacing.md : 56, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md,
        backgroundColor: Colors.primaryGreen,
    },
    backBtn: { padding: 4 },
    backArrow: { fontSize: 28, color: Colors.textInverse, lineHeight: 30 },
    stepLabel: { ...TypeScale.eyebrow, color: Colors.hudFocus },
    heading: { fontFamily: FontFamily.display, fontSize: 22, color: Colors.textInverse },
    addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.hudRaised, paddingVertical: 7, paddingHorizontal: 14, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.hudBorder },
    addBtnText: { color: Colors.textInverse, fontFamily: FontFamily.sansSemiBold, fontSize: Typography.xs },

    legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.lg, paddingVertical: 8, backgroundColor: Colors.inset, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative },
    legendText: { fontFamily: FontFamily.sansSemiBold, fontSize: Typography.xs, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    legendHint: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, fontStyle: 'italic' },

    toolbar: { position: 'absolute', bottom: 16, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
    toolBtn: { minHeight:44, justifyContent:"center", flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm, paddingVertical: 8, paddingHorizontal: 14, ...Elevation.subtle },
    toolBtnText: { color: Colors.textInverse, fontFamily: FontFamily.sansSemiBold, fontSize: Typography.xs },
    toolHint: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, fontStyle: 'italic', flex: 1 },

    emptyView: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
    emptyIconWrap: { width: 64, height: 64, borderRadius: Radius.full, backgroundColor: Colors.selectedBg, alignItems: 'center', justifyContent: 'center' },
    emptyTitle: { ...TypeScale.pageTitleMobile, color: Colors.primaryGreen },
    emptySubtitle: { ...TypeScale.body, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
    emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, backgroundColor: Colors.primaryGreen, paddingVertical: 14, paddingHorizontal: 28, borderRadius: Radius.md, ...Elevation.subtle },
    emptyBtnText: { color: Colors.textInverse, fontFamily: FontFamily.sansSemiBold, fontSize: Typography.sm },
});
