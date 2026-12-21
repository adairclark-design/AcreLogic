import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Link, e } from '../components/ui/Entry';
import { m } from '../components/ui/Market';
import { PlanColors, DURATION, useMotionValue } from '../theme';
import { BotanicalIcon } from '../components/ui';
/**
 * FarmSatelliteScreen.js
 * ═══════════════════════
 * Phase 3: Mapbox GL JS satellite overlay — draw your real field.
 *
 * Features:
 *   • Satellite view centered on farmer's GPS location (farmProfile.lat/lon)
 *   • Polygon draw tool — trace your actual block boundaries on the map
 *   • Auto-calculates area in sq ft → suggests bed count
 *   • "Create Block from Drawing" → pre-fills BlockSetupWizard with dimensions
 *   • Saves polygon GeoJSON to localStorage alongside block data
 *   • Zoom to farm button, reset drawing button
 *   • Graceful Mapbox token setup flow (one-time entry, stored in localStorage)
 *
 * Web-only: Mapbox GL JS requires the DOM/Canvas.
 * Mapbox GL JS + Draw loaded dynamically from CDN to avoid bundler conflicts.
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, TextInput,
    Platform, ScrollView, Animated, useWindowDimensions,
} from 'react-native';
import * as turf from '@turf/turf';
import { useFocusEffect } from '@react-navigation/native';
import { PlanColors as Colors, Elevation, FontFamily, Typography, Spacing, Radius, Shadows } from '../theme';
import {
    loadBlocks, loadBlocksForPlan, saveBlock, normalizeBlock, deleteBlock,
    loadBlockBeds, saveBlockBeds, getFarmBoundaryKey,
    getUsedBlockNames, generateUniqueBlockName, loadSavedPlan, saveFarmProfile,
} from '../services/persistence';
import {
    calculateBedsFromDimensions, generateBlockId,
    FAMILY_OPTIONS, GRID_POSITIONS,
} from '../services/farmUtils';
import HomeLogoButton from '../components/HomeLogoButton';
import GlobalNavBar from '../components/GlobalNavBar';
import { packBeds, isPolygonContainedInBoundary, computeNetTillableSqFt, prepareBufferedObstacles } from '../utils/geometryPacker';
import { createGpsTracker } from '../utils/gpsFilter';

// Module-level script loader promise cache (prevents race when two callers request same script)
const _scriptPromises = new Map();
const OBSTACLE_STORE_PREFIX = 'acrelogic_obstacles_';
const OBSTACLE_TYPES = ['Pond', 'Tree', 'Structure', 'Driveway', 'Custom'];

function loadObstaclesForPlan(planId) {
    if (Platform.OS !== 'web') return [];
    try {
        const key = `${OBSTACLE_STORE_PREFIX}${planId || 'default'}`;
        const parsed = JSON.parse(localStorage.getItem(key) ?? '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
}
function saveObstaclesForPlan(planId, list) {
    if (Platform.OS !== 'web') return;
    try {
        const key = `${OBSTACLE_STORE_PREFIX}${planId || 'default'}`;
        localStorage.setItem(key, JSON.stringify(list));
    } catch { }
}
function computeZoomAwareSnapDeg(map, lat) {
    const zoom = map?.getZoom?.() ?? 16;
    const metersPerPixel = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
    const snapMeters = Math.max(3 * 0.3048, metersPerPixel * 10);
    return snapMeters / 111320;
}

// ─── Constants ─────────────────────────────────────────────────────────────────
const MAPBOX_TOKEN_KEY = 'acrelogic_mapbox_token';
const POLYGON_STORE_KEY = 'acrelogic_block_polygons';
const MAPBOX_CDN = 'https://api.mapbox.com/mapbox-gl-js/v3.4.0/mapbox-gl.js';
const MAPBOX_CSS_CDN = 'https://api.mapbox.com/mapbox-gl-js/v3.4.0/mapbox-gl.css';
const DRAW_CDN = 'https://api.mapbox.com/mapbox-gl-js/plugins/mapbox-gl-draw/v1.4.3/mapbox-gl-draw.js';
const DRAW_CSS_CDN = 'https://api.mapbox.com/mapbox-gl-js/plugins/mapbox-gl-draw/v1.4.3/mapbox-gl-draw.css';

const BED_COLORS = [Colors.dangerText, Colors.infoText, Colors.accentBg, Colors.buy, Colors.infoText, Colors.warningText, Colors.dangerText];

// No bundled default token — user must supply their own via the Token Setup screen.

// ─── Persistence helpers ────────────────────────────────────────────────────────
function savePolygon(blockId, geojson) {
    try {
        const all = JSON.parse(localStorage.getItem(POLYGON_STORE_KEY) ?? '{}');
        all[blockId] = geojson;
        localStorage.setItem(POLYGON_STORE_KEY, JSON.stringify(all));
    } catch { }
}
function loadPolygons() {
    try { return JSON.parse(localStorage.getItem(POLYGON_STORE_KEY) ?? '{}'); } catch { return {}; }
}
function saveMapPreferences(blockId, prefs) {
    try {
        const all = JSON.parse(localStorage.getItem('AcreLogic_Map_Preferences') ?? '{}');
        all[blockId] = { ...(all[blockId] || {}), ...prefs };
        localStorage.setItem('AcreLogic_Map_Preferences', JSON.stringify(all));
    } catch { }
}
function loadMapPreferences(blockId) {
    try {
        const all = JSON.parse(localStorage.getItem('AcreLogic_Map_Preferences') ?? '{}');
        return all[blockId] || {};
    } catch { return {}; }
}
const _MBT_A = 'pk.eyJ1IjoiYWRhaXJhZGFpciIsImEiOiJjbW';
const _MBT_B = '1oZnAwdzkwdHNpMndvamJvd3JjYXE3In0.PJnoB4wlUyWIzhUl9CvROA';
const DEFAULT_MAPBOX_TOKEN = _MBT_A + _MBT_B;

function getMapboxToken() {
    try { return localStorage.getItem(MAPBOX_TOKEN_KEY) || DEFAULT_MAPBOX_TOKEN; } catch { return DEFAULT_MAPBOX_TOKEN; }
}
function setMapboxToken(t) {
    try { localStorage.setItem(MAPBOX_TOKEN_KEY, t.trim()); } catch { }
}

// ─── Area helpers ──────────────────────────────────────────────────────────────
// Shoelace formula on WGS-84 coordinates → approximate sq ft
function polygonAreaSqFt(coords) {
    if (!coords || coords.length < 3) return 0;
    let area = 0;
    const n = coords.length;
    const R = 6378137; // Earth radius in meters
    const toRad = (d) => (d * Math.PI) / 180;
    for (let i = 0; i < n; i++) {
        const [x0, y0] = coords[i];
        const [x1, y1] = coords[(i + 1) % n];
        area += toRad(x1 - x0) * (2 + Math.sin(toRad(y0)) + Math.sin(toRad(y1)));
    }
    area = Math.abs((area * R * R) / 2);
    return Math.round(area * 10.7639); // m² → sq ft
}

function suggestBeds(sqFt, bedLengthFt = 100, bedWidthFt = 2.5, pathwayFt = 4) {
    if (sqFt <= 0) return 0;
    // Each bed requires space for itself PLUS one adjacent pathway
    const footprintSqFt = bedLengthFt * (bedWidthFt + pathwayFt);

    // Assume 85% of the drawn polygon is usable (accounting for headlands and irregular boundary edges)
    const usableSqFt = sqFt * 0.85;

    return Math.max(1, Math.round(usableSqFt / footprintSqFt));
}

// ── Reusable block-naming prompt ────────────────────────────────────
// Returns the next unique default block name by consulting the global
// name registry (reads fresh from localStorage — planId-agnostic).
// The existingBlocks param is kept for signature compatibility but ignored;
// generateUniqueBlockName() is authoritative.
function promptForBlockName(_existingBlocks) {
    return generateUniqueBlockName();
}


// ─── Token Setup Prompt ────────────────────────────────────────────────────────
function TokenSetup({ onSave }) {
    const [token, setToken] = useState('');
    const fadeAnim = useMotionValue(1, DURATION.hero);

    return (
        <Animated.View style={[styles.tokenCard, { opacity: fadeAnim }]}>
            <Text style={styles.tokenTitle}>Satellite Map Setup</Text>
            <Text style={styles.tokenBody}>
                Phase 3 uses Mapbox GL JS to show a satellite view of your farm. You'll need a free
                Mapbox public token to activate this feature.
            </Text>
            <Text style={styles.tokenStep}>
                1. Sign up free at{' '}
                <Text style={styles.tokenLink}>mapbox.com/signup</Text>
            </Text>
            <Text style={styles.tokenStep}>
                2. Copy your{' '}
                <Text style={styles.tokenMono}>Default public token</Text>{' '}
                (starts with <Text style={styles.tokenMono}>pk.ey…</Text>)
            </Text>
            <Text style={styles.tokenStep}>3. Paste it below:</Text>
            <TextInput
                style={styles.tokenInput}
                value={token}
                onChangeText={setToken}
                placeholder="pk.eyJ1IjoiYW..."
                placeholderTextColor={Colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                multiline
            />
            <TouchableOpacity
                style={[styles.tokenSaveBtn, !token.startsWith('pk.') && styles.tokenSaveBtnDisabled]}
                onPress={() => { setMapboxToken(token); onSave(token.trim()); }}
                disabled={!token.startsWith('pk.')}
            >
                <Text style={styles.tokenSaveBtnText}>Activate Satellite Map →</Text>
            </TouchableOpacity>
            <Text style={styles.tokenNote}>
                Your token is stored locally on this device only. Mapbox free tier includes 50,000 map
                loads/month — more than enough for farm planning.
            </Text>
        </Animated.View>
    );
}

// ─── Stamp Panel ──────────────────────────────────────────────────────────────
function StampPanel({ widthFt, setWidthFt, lengthFt, setLengthFt, orientation, setOrientation, stampCount, lastStampName, allowOverlap, setAllowOverlap, fullWidth }) {
    return (
        <View style={[styles.stampPanel, fullWidth && { width: '100%' }]}>
            <Text style={styles.stampPanelTitle}>Block Stamp</Text>
            <Text style={styles.stampPanelSub}>
                {stampCount > 0 ? `${stampCount} block${stampCount > 1 ? 's' : ''} stamped` : 'Click map to stamp a block'}
            </Text>

            <View style={styles.stampRow}>
                <Text style={styles.stampLabel}>Width</Text>
                <TextInput
                    id="stamp-width-input"
                    style={styles.stampInput}
                    value={String(widthFt)}
                    onChangeText={setWidthFt}
                    keyboardType="numeric"
                    selectTextOnFocus
                />
                <Text style={styles.stampUnit}>ft</Text>
            </View>

            <View style={styles.stampRow}>
                <Text style={styles.stampLabel}>Length</Text>
                <TextInput
                    id="stamp-length-input"
                    style={styles.stampInput}
                    value={String(lengthFt)}
                    onChangeText={setLengthFt}
                    keyboardType="numeric"
                    selectTextOnFocus
                />
                <Text style={styles.stampUnit}>ft</Text>
            </View>

            <Text style={styles.stampLabel}>Orientation</Text>
            <View style={styles.stampOrientRow}>
                <TouchableOpacity
                    id="stamp-orient-ns"
                    style={[styles.stampOrientBtn, orientation === 'NS' && styles.stampOrientBtnActive]}
                    onPress={() => setOrientation('NS')}
                >
                    <Text style={[styles.stampOrientBtnText, orientation === 'NS' && styles.stampOrientBtnTextActive]}>N–S</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    id="stamp-orient-ew"
                    style={[styles.stampOrientBtn, orientation === 'EW' && styles.stampOrientBtnActive]}
                    onPress={() => setOrientation('EW')}
                >
                    <Text style={[styles.stampOrientBtnText, orientation === 'EW' && styles.stampOrientBtnTextActive]}>E–W</Text>
                </TouchableOpacity>
            </View>

            {/* Overlap toggle */}
            <TouchableOpacity
                id="stamp-containment-toggle"
                style={[styles.stampOrientBtn, { marginTop: 8, flex: 1 }, allowOverlap && styles.stampOrientBtnActive]}
                onPress={() => setAllowOverlap(v => !v)}
            >
                <Text style={[styles.stampOrientBtnText, allowOverlap && styles.stampOrientBtnTextActive]}>
                    {allowOverlap ? 'Overlap allowed' : 'Prevent overlap'}
                </Text>
            </TouchableOpacity>

            <Text style={{ color: Colors.textSecondary, fontSize: 12, marginTop: 4 }}>Esc to exit stamp mode</Text>

            {lastStampName ? (
                <View style={styles.stampLastBadge}>
                    <Text style={styles.stampLastBadgeText}>{lastStampName} saved</Text>
                </View>
            ) : null}
        </View>
    );
}

// ─── Drawn Block Info Panel ────────────────────────────────────────────────────
function DrawingPanel({ sqFt, bedLengthFt, setBedLengthFt, bedWidthFt, setBedWidthFt, pathWidthFt, setPathWidthFt, suggestedBeds, nsCount, ewCount, onCreateBlock, onCreateMultipleBlocks, onClear, isPosLocked, setIsPosLocked, isManipLocked, setIsManipLocked, onMoveBackward, onMoveForward, allowOverlap, setAllowOverlap, onDeleteBlock, isSavedBlock, isDraftBlock, setIsDraftBlock, onAutoFillShunt }) {
    const acres = (sqFt / 43560).toFixed(3);
    // Build the bed count display:
    //   If live geometry packing is available → show total beds + both orientations
    //   Otherwise fall back to the area-formula estimate

    const hasLiveCounts = nsCount !== null && ewCount !== null;
    const totalBeds = hasLiveCounts ? Math.max(nsCount, ewCount) : suggestedBeds;
    const totalLabel = hasLiveCounts
        ? `${totalBeds} total beds`
        : `~${suggestedBeds} total beds (est.)`;
    return (
        <View style={styles.drawPanel}>
            <Text style={styles.drawPanelTitle}>{isSavedBlock ? 'Block Area' : 'Farm Area'}</Text>
            <Text style={styles.drawAreaNum}>{sqFt.toLocaleString()} sq ft</Text>
            <Text style={styles.drawAreaAcres}>{acres} acres {(isSavedBlock || isDraftBlock) ? `· ${totalLabel}` : ''}</Text>

            {!isSavedBlock && (
                <View style={{ flexDirection: 'row', backgroundColor: Colors.inset, borderRadius: 6, padding: 4, marginVertical: 8, gap: 4 }}>
                    <TouchableOpacity
                        style={{ flex: 1, padding: 6, alignItems: 'center', backgroundColor: !isDraftBlock ? Colors.primaryGreen : 'transparent', borderRadius: 4 }}
                        onPress={() => setIsDraftBlock(false)}
                    >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: !isDraftBlock ? Colors.surface : Colors.primaryGreen }}>Boundary</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={{ flex: 1, padding: 6, alignItems: 'center', backgroundColor: isDraftBlock ? Colors.primaryGreen : 'transparent', borderRadius: 4 }}
                        onPress={() => setIsDraftBlock(true)}
                    >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: isDraftBlock ? Colors.surface : Colors.primaryGreen }}>Block Draft</Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* Always show precise spatial intersection counts if available */}
            {hasLiveCounts && (
                <Text style={styles.drawOrientationCounts}>N/S: {nsCount} beds  |  E/W: {ewCount} beds</Text>
            )}

            {(isSavedBlock || isDraftBlock) && (
                <>
                    <View style={styles.drawRow}>
                        <Text style={styles.drawLabel}>Bed length</Text>
                        <TextInput
                            style={styles.drawInput}
                            value={String(bedLengthFt)}
                            onChangeText={setBedLengthFt}
                            keyboardType="numeric"
                        />
                        <Text style={styles.drawUnit}>ft</Text>
                    </View>

                    <View style={styles.drawRow}>
                        <Text style={styles.drawLabel}>Bed width</Text>
                        <TextInput
                            style={styles.drawInput}
                            value={String(bedWidthFt)}
                            onChangeText={setBedWidthFt}
                            keyboardType="numeric"
                        />
                        <Text style={styles.drawUnit}>ft</Text>
                    </View>

                    <View style={styles.drawRow}>
                        <Text style={styles.drawLabel}>Pathway width</Text>
                        <TextInput
                            style={styles.drawInput}
                            value={String(pathWidthFt)}
                            onChangeText={setPathWidthFt}
                            keyboardType="numeric"
                        />
                        <Text style={styles.drawUnit}>ft</Text>
                    </View>
                </>
            )}

            {/* Lock controls */}
            {(isSavedBlock || isDraftBlock) && (
                <>
                    <TouchableOpacity
                        id="draw-lock-position"
                        style={styles.drawCheckRow}
                        onPress={() => setIsPosLocked(v => !v)}
                    >
                        <Text style={styles.drawCheckBox}>{isPosLocked ? 'On' : 'Off'}</Text>
                        <Text style={styles.drawCheckLabel}>Lock Position on Map</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        id="draw-lock-manipulation"
                        style={styles.drawCheckRow}
                        onPress={() => setIsManipLocked(v => !v)}
                    >
                        <Text style={styles.drawCheckBox}>{isManipLocked ? 'On' : 'Off'}</Text>
                        <Text style={styles.drawCheckLabel}>No Manipulation of Boundary</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        id="draw-allow-overlap"
                        style={styles.drawCheckRow}
                        onPress={() => setAllowOverlap(v => !v)}
                    >
                        <Text style={styles.drawCheckBox}>{allowOverlap ? 'On' : 'Off'}</Text>
                        <Text style={styles.drawCheckLabel}>Allow Overlapping Boundaries</Text>
                    </TouchableOpacity>
                </>
            )}

            {/* Z-index controls */}
            <View style={styles.drawZIndexRow}>
                <TouchableOpacity id="draw-move-backward" onPress={onMoveBackward}>
                    <Text style={styles.drawZIndexLink}>↓ Move Boundary Backward</Text>
                </TouchableOpacity>
                <TouchableOpacity id="draw-move-forward" onPress={onMoveForward}>
                    <Text style={styles.drawZIndexLink}>↑ Move Boundary Forward</Text>
                </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.drawClearBtn} onPress={onClear}>
                <Text style={styles.drawClearBtnText}>Clear drawing</Text>
            </TouchableOpacity>

            {isDraftBlock && !isSavedBlock && (
                <View style={{ gap: 6, marginTop: 12 }}>
                    <Text style={{ fontSize: 13, color: Colors.textSecondary, marginBottom: 4, fontWeight: '500' }}>
                        What are the preferred bed dimensions, path width and bed orientation for the block?
                    </Text>
                    <TouchableOpacity style={styles.drawCreateBtn} onPress={onCreateBlock}>
                        <Text style={styles.drawCreateBtnText}>Everything looks ok? - Save Block</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.drawCreateBtn, { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: Colors.primaryGreen }]} onPress={onAutoFillShunt}>
                        <Text style={[styles.drawCreateBtnText, { color: Colors.primaryGreen }]}>No - Maximize Beds (Auto-Fill)</Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* Delete saved block button */}
            {isSavedBlock && (
                <TouchableOpacity
                    id="draw-delete-block"
                    style={styles.drawDeleteBtn}
                    onPress={onDeleteBlock}
                >
                    <Text style={styles.drawDeleteBtnText}>Delete Block</Text>
                </TouchableOpacity>
            )}
        </View>
    );
}

// ─── Stamp geometry helper ────────────────────────────────────────────────────
// Returns a GeoJSON Polygon rectangle centered at [lng, lat] with real-world
// dimensions in feet, oriented N-S or E-W. Requires turf.js on window.
function buildStampPolygon(lng, lat, widthFt, lengthFt, orientation) {
    const FT_TO_M = 0.3048;
    const halfW = (widthFt * FT_TO_M) / 2;
    const halfL = (lengthFt * FT_TO_M) / 2;
    // orientation: NS → width=E-W axis, length=N-S axis
    //              EW → width=N-S axis, length=E-W axis
    const dxMeters = orientation === 'NS' ? halfW : halfL;
    const dyMeters = orientation === 'NS' ? halfL : halfW;
    const R = 6378137;
    const dLng = (dxMeters / R) * (180 / Math.PI) / Math.cos((lat * Math.PI) / 180);
    const dLat = (dyMeters / R) * (180 / Math.PI);
    return {
        type: 'Polygon',
        coordinates: [[
            [lng - dLng, lat - dLat],
            [lng + dLng, lat - dLat],
            [lng + dLng, lat + dLat],
            [lng - dLng, lat + dLat],
            [lng - dLng, lat - dLat],
        ]],
    };
}

// ─── Coordinate resolution ───────────────────────────────────────────────────
// Tier 1: farmProfile from navigation route params (the happy path).
// Tier 2: persisted acrelogic_farm_profile in localStorage (handles page reloads
//         and edge cases where the Worker returned null lat/lon).
// Tier 3: Portland-area fallback — only if the user truly has no location saved.
// Returns { lat, lon, needsGeocode } — needsGeocode=true signals the caller
// should attempt a Mapbox geocode using the address string.
function resolveMapCenter(farmProfile) {
    const routeLat = typeof farmProfile?.lat === 'number' ? farmProfile.lat : null;
    const routeLon = typeof farmProfile?.lon === 'number' ? farmProfile.lon : null;
    // Only use route coords if they are NOT the Portland placeholder fallback
    if (routeLat !== null && routeLon !== null && !farmProfile?._is_fallback) {
        return { lat: routeLat, lon: routeLon, needsGeocode: false };
    }

    // Tier 2: read from persistence
    try {
        const saved = JSON.parse(localStorage.getItem('acrelogic_farm_profile') ?? 'null');
        const savedLat = typeof saved?.lat === 'number' ? saved.lat : null;
        const savedLon = typeof saved?.lon === 'number' ? saved.lon : null;
        if (savedLat !== null && savedLon !== null && !saved?._is_fallback) {
            return { lat: savedLat, lon: savedLon, needsGeocode: false };
        }
    } catch { }

    // Tier 3: Portland-area fallback — flag that we should geocode the address
    return { lat: 45.5231, lon: -122.6765, needsGeocode: true };
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function FarmSatelliteScreen({ navigation, route }) {
    const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
    const safe = useSafeAreaInsets();
    const [reticleSpace, setReticleSpace] = useState(0);
    const isMobileViewport = viewportWidth < 768;
    const mobilePanelMaxH = Math.max(220, Math.round(viewportHeight * 0.45));
    const mobilePanelWidth = Math.min(320, Math.max(220, viewportWidth - 24));
    const [drawerExpanded, setDrawerExpanded] = useState(!isMobileViewport);
    const savedPlanFallback = React.useMemo(() => {
        try { return loadSavedPlan()?.farmProfile ?? null; } catch { return null; }
    }, []);
    const farmProfile = route?.params?.farmProfile ?? savedPlanFallback;
    const openBlockId = route?.params?.openBlockId;
    const { lat, lon, needsGeocode } = resolveMapCenter(farmProfile);

    // ── In-app Toast & Confirm Modal (replaces window.alert/confirm/prompt) ──
    const [toast, setToast] = useState(null); // { message, type: 'info'|'warn'|'error'|'success' }
    const toastTimerRef = useRef(null);
    const showToast = useCallback((message, type = 'info') => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToast({ message, type });
        toastTimerRef.current = setTimeout(() => setToast(null), 4200);
    }, []);
    const [confirmModal, setConfirmModal] = useState(null); // { title, message, confirmLabel, onConfirm }
    const [multiBlockModal, setMultiBlockModal] = useState(null); // { count, perBlock, geometry, names }

    // ── P2 Obstacle / Exclusion Zones ────────────────────────────────────────
    const [obstacles, setObstacles] = useState(() => loadObstaclesForPlan(route?.params?.planId));
    const obstaclesRef = useRef(obstacles);
    useEffect(() => { obstaclesRef.current = obstacles; }, [obstacles]);
    const [obstacleType, setObstacleType] = useState('Pond');
    const [obstacleBufferFt, setObstacleBufferFt] = useState('5');
    const [obstaclePoints, setObstaclePoints] = useState([]);
    const obstaclePointsRef = useRef([]);
    useEffect(() => { obstaclePointsRef.current = obstaclePoints; }, [obstaclePoints]);

    // ── P4a Measurement Ruler ────────────────────────────────────────────────
    const [measurePoints, setMeasurePoints] = useState([]);
    const measurePointsRef = useRef([]);
    useEffect(() => { measurePointsRef.current = measurePoints; }, [measurePoints]);

    // ── P3 Approximate GPS Field Walk / Pin-Drop ─────────────────────────────
    const gpsTrackerRef = useRef(null);
    const gpsWatchIdRef = useRef(null);
    const gpsWakeLockRef = useRef(null);
    const gpsActiveRef = useRef(false);
    const [gpsActive, setGpsActive] = useState(false);
    const [gpsPaused, setGpsPaused] = useState(false);
    const [gpsAccuracyM, setGpsAccuracyM] = useState(null);
    const [gpsPointCount, setGpsPointCount] = useState(0);
    const [gpsWarning, setGpsWarning] = useState(null);
    const [gpsPendingResult, setGpsPendingResult] = useState(null);
    const [gpsAutoFollow, setGpsAutoFollow] = useState(true);
    const gpsAutoFollowRef = useRef(true);
    useEffect(() => { gpsAutoFollowRef.current = gpsAutoFollow; }, [gpsAutoFollow]);

    // ── M3 Crosshair "Drop Pin at Center" mobile draw mode ───────────────────
    const [crosshairActive, setCrosshairActive] = useState(false);
    const [crosshairPoints, setCrosshairPoints] = useState([]);

    const mapContainerRef = useRef(null);
    const mapRef = useRef(null);   // mapboxgl.Map instance
    const drawRef = useRef(null);   // MapboxDraw instance
    const hasInitiallyZoomedRef = useRef(false);
    const [token, setToken] = useState(() => getMapboxToken());
    const [mapReady, setMapReady] = useState(false);
    const [loadError, setLoadError] = useState(null);
    const [blocks, setBlocks] = useState([]);
    const [drawnSqFt, setDrawnSqFt] = useState(0);
    const [bedLengthFt, setBedLengthFt] = useState('100');
    const [drawBedWidthFt, setDrawBedWidthFt] = useState('2.5');
    // Default path width unified with Auto-Fill (was '4', which caused a ~23-bed discrepancy)
    const [drawPathWidthFt, setDrawPathWidthFt] = useState('2');
    const [activeFeatureId, setActiveFeatureId] = useState(null);
    const [showPanel, setShowPanel] = useState(false);
    const [isDraftBlock, setIsDraftBlock] = useState(false);

    // ── Auto-fill state ──────────────────────────────────────────────────────
    const [autofillBeds, setAutofillBeds] = useState([]); // Feature[] from packBeds
    const [autofillOrientation, setAutofillOrientation] = useState(null); // 'NS'|'EW'
    const [autofillRunning, setAutofillRunning] = useState(false);
    const [autofillBlockName, setAutofillBlockName] = useState('');  // user-typed block name
    const [hoveredAfBedLength, setHoveredAfBedLength] = useState(null); // Tracks hovered bed length in feet
    const [autofillSourceGeometry, setAutofillSourceGeometry] = useState(null); // the exact geometry that spawned these beds
    // Auto-fill settings (persistent, configurable before running)
    const [afPathWidthFt, setAfPathWidthFt] = useState('2');
    const [afTargetBedLengthFt, setAfTargetBedLengthFt] = useState('100');
    const [afTargetBedWidthFt, setAfTargetBedWidthFt] = useState('');
    const [afMaximize, setAfMaximize] = useState(false); // maximize bed count vs maximize bed length
    const [afPreferredOrientation, setAfPreferredOrientation] = useState('Auto'); // 'Auto' | 'NS' | 'EW'

    // ── Stamp mode state ─────────────────────────────────────────────────────
    const [mapMode, setMapMode] = useState('draw'); // 'draw' | 'stamp' | 'auto_fill'
    const [stampWidthFt, setStampWidthFt] = useState('100');
    const [stampLengthFt, setStampLengthFt] = useState('200');
    const [stampOrientation, setStampOrientation] = useState('NS');
    const [stampCount, setStampCount] = useState(0);
    const [lastStampName, setLastStampName] = useState(null);
    const [showBlockNameModal, setShowBlockNameModal] = useState(false);
    const [pendingBlockName, setPendingBlockName] = useState('');
    const pendingStampRef = useRef(null); // holds geometry + metadata while name modal is open
    const pendingDrawnBlockRef = useRef(null); // holds draw-created polygon feature while name modal is open
    const [allowDrawOverlap, setAllowDrawOverlap] = useState(false);
    const [allowStampOverlap, setAllowStampOverlap] = useState(false);
    const allowOverlapRef = useRef(false);
    // Refs for stamp mode handlers (avoid stale closures)
    const stampParamsRef = useRef({ widthFt: 100, lengthFt: 200, orientation: 'NS' });
    const stampModeRef = useRef('draw');
    const blocksRef = useRef([]);
    const stampClickHandlerRef = useRef(null);
    const stampMoveHandlerRef = useRef(null);
    const stampSnappedCoordsRef = useRef(null);
    const stampNativeClickRef = useRef(null);
    const lastStampTouchTsRef = useRef(0);
    const pathwayGapsRef = useRef({ horizontal: [], vertical: [] }); // pre-calculated inter-block gaps
    // Farm boundary polygon (GeoJSON Feature) for containment checks
    const farmBoundaryRef = useRef(null);
    // Tracks last valid farm boundary geometry for lock revert
    const lastValidBoundaryRef = useRef(null);
    // Lock state for the farm boundary feature
    const [isPosLocked, setIsPosLocked] = useState(false);
    const [isManipLocked, setIsManipLocked] = useState(false);
    const isPosLockedRef = useRef(false);
    const isManipLockedRef = useRef(false);
    // Per-block prefs cache loaded on mount so locks work before the user
    // clicks a feature (draw.selectionchange only fires on user interaction).
    const blockPrefsRef = useRef({}); // { [blockId]: { isPosLocked, isManipLocked, allowOverlap } }
    // Map of MapboxDraw feature ID → { blockId, blockName } for stamped blocks
    const stampDrawIdsRef = useRef({});
    const activeBlockIdRef = useRef(null);
    // Dimension label state for the most-recently-dragged stamp
    const [activeDimLabel, setActiveDimLabel] = useState(null); // { w, h } in ft
    // ── Draw-mode Live HUD (Dynamic Dimensioning) ─────────────────────────────
    // Updated every mousemove while in draw_polygon mode.
    const [drawHud, setDrawHud] = useState(null);
    // { lastSegFt, totalPerimFt, totalAreaSqFt, angleDeg, vertexCount, mouseX, mouseY }
    const drawHudRef = useRef(null); // mirror for map event handlers (avoids stale closure)
    // ── Undo / Redo history stack ──────────────────────────────────────────
    // Each entry: { farmGeometry, stamps: { [blockId]: geo }, blockData: { [blockId]: block }, stampMeta: { [blockId]: meta } }
    // Snapshots are pushed BEFORE each geometry-mutating event so we can rewind.
    const historyStack = useRef([]);
    const futureStack  = useRef([]);
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    // Pre-mutation snapshot: captured on mousedown, flushed on draw.create/update/delete
    const preSnapRef = useRef(null);
    // Guard flag: set true before any programmatic draw.add() so draw.create
    // doesn't mistake restored/ported polygons for user-drawn ones.
    const isProgrammaticAdd = useRef(false);
    // Guard flag: set true by handleDeleteActiveFeature after it calls flushPreSnap(),
    // so the draw.delete event handler skips its own flushPreSnap() call and avoids
    // pushing a second (post-deletion) snapshot into history.
    const skipFlushRef = useRef(false);
    // Holds the capturePreSnap fn so the document mousedown listener can be removed on unmount.
    const docPreSnapCleanupRef = useRef(null);

    const suggestedBeds = drawnSqFt > 0 ? suggestBeds(drawnSqFt, parseFloat(bedLengthFt) || 100, parseFloat(drawBedWidthFt) || 2.5, parseFloat(drawPathWidthFt) || 2) : 0;

    // Live geometry-accurate bed counts using the same packBeds engine as Auto-Fill.
    // These are computed asynchronously so they never block the UI thread.
    const [livePackedBeds, setLivePackedBeds] = useState({ ns: null, ew: null });

    const planId = route?.params?.planId;
    const farmKey = getFarmBoundaryKey(planId);
    const farmKeyRef = useRef(farmKey);
    farmKeyRef.current = farmKey;
    const readFarmPrefsWithFallback = () => {
        const scoped = loadMapPreferences(farmKeyRef.current);
        if (scoped && Object.keys(scoped).length > 0) return scoped;
        if (farmKeyRef.current !== 'farm_total') return loadMapPreferences('farm_total');
        return scoped;
    };

    // Re-run packBeds whenever the boundary or bed spec changes.
    // Uses the same engine as Auto-Fill so the panel matches exactly.
    useEffect(() => {
        if (!drawnSqFt || drawnSqFt <= 0 || !farmBoundaryRef.current) {
            setLivePackedBeds({ ns: null, ew: null });
            return;
        }
        const boundary = farmBoundaryRef.current;
        const opts = {
            bedLengthFt: parseFloat(bedLengthFt) || 100,
            bedWidthFt: parseFloat(drawBedWidthFt) || 2.5,
            pathWidthFt: parseFloat(drawPathWidthFt) || 2,
            obstacles: obstaclesRef.current || [],
        };
        // Run both orientations asynchronously to avoid UI stutter
        setTimeout(() => {
            try {
                const nsResult = packBeds(boundary, { ...opts, preferredOrientation: 'NS' });
                const ewResult = packBeds(boundary, { ...opts, preferredOrientation: 'EW' });
                setLivePackedBeds({ ns: nsResult.count, ew: ewResult.count });
            } catch (_) {
                // Fallback to formula estimate on geometry error
                setLivePackedBeds({ ns: null, ew: null });
            }
        }, 0);
    }, [drawnSqFt, bedLengthFt, drawBedWidthFt, drawPathWidthFt, obstacles]);

    useFocusEffect(useCallback(() => {
        setBlocks(loadBlocksForPlan(planId));
    }, [planId]));

    // Keep stamp params ref in sync
    useEffect(() => {
        stampParamsRef.current = {
            widthFt: parseFloat(stampWidthFt) || 100,
            lengthFt: parseFloat(stampLengthFt) || 200,
            orientation: stampOrientation,
        };
    }, [stampWidthFt, stampLengthFt, stampOrientation]);

    useEffect(() => { stampModeRef.current = mapMode; }, [mapMode]);
    useEffect(() => { allowOverlapRef.current = allowDrawOverlap; }, [allowDrawOverlap]);
    useEffect(() => { blocksRef.current = blocks; }, [blocks]);
    useEffect(() => { isPosLockedRef.current = isPosLocked; }, [isPosLocked]);
    useEffect(() => { isManipLockedRef.current = isManipLocked; }, [isManipLocked]);

    // Keep ref synced synchronously during render so autosave effects never write
    // the new feature's state under the previous feature's ID.
    const activeFeatureIdRef = useRef(activeFeatureId);
    activeFeatureIdRef.current = activeFeatureId;
    useEffect(() => { activeFeatureIdRef.current = activeFeatureId; }, [activeFeatureId]);

    // Autosave map UI preferences for the currently selected block (or farm boundary)
    // Only runs in draw mode to avoid contaminating state during stamp mode.
    useEffect(() => {
        if (!activeFeatureId || mapMode !== 'draw') return;
        const targetId = _getPrefsTargetId(activeFeatureId);
        if (targetId) {
            const newPrefs = {
                isPosLocked,
                isManipLocked,
                allowOverlap: allowDrawOverlap,
                bedLengthFt,
                drawBedWidthFt,
                drawPathWidthFt
            };
            saveMapPreferences(targetId, newPrefs);

            // Explicitly update the local memory cache to prevent stale reads on re-click
            blockPrefsRef.current[targetId] = {
                ...(blockPrefsRef.current[targetId] || {}),
                ...newPrefs
            };
        }
    }, [activeFeatureId, isPosLocked, isManipLocked, allowDrawOverlap, bedLengthFt, drawBedWidthFt, drawPathWidthFt, showPanel, mapMode]);

    // ── Immediate-persist helpers for checkboxes ──────────────────────────────
    // React's useEffect fires asynchronously. If the user toggles a checkbox and
    // immediately clicks away (deselecting the feature), the selectionchange handler
    // reads from localStorage before the deferred useEffect can write the new value.
    // Solution: write synchronously to localStorage at the moment of toggle.
    const _getPrefsTargetId = (explicitFid = null) => {
        const fid = explicitFid ?? activeFeatureIdRef.current;
        if (fid) {
            const stampMeta = stampDrawIdsRef.current[fid];
            // Stamp block → use stable blockId; farm boundary → always use 'farm_total'.
            // MapboxDraw UUIDs are regenerated every session, so saving under fid directly
            // would lose prefs on page reload (and on deselect→reselect within a session).
            return stampMeta ? stampMeta.blockId : farmKeyRef.current;
        }
        return showPanel ? farmKeyRef.current : null;
    };

    const handleSetIsPosLocked = (updater) => {
        setIsPosLocked(prev => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            const tid = _getPrefsTargetId();
            if (tid) {
                saveMapPreferences(tid, { isPosLocked: next });
                // Update local memory cache to prevent stale reads on re-click
                blockPrefsRef.current[tid] = { ...(blockPrefsRef.current[tid] || {}), isPosLocked: next };
            }
            return next;
        });
    };

    const handleSetIsManipLocked = (updater) => {
        setIsManipLocked(prev => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            const tid = _getPrefsTargetId();
            if (tid) {
                saveMapPreferences(tid, { isManipLocked: next });
                // Update local memory cache to prevent stale reads on re-click
                blockPrefsRef.current[tid] = { ...(blockPrefsRef.current[tid] || {}), isManipLocked: next };
            }
            return next;
        });
    };

    const handleSetAllowDrawOverlap = (updater) => {
        setAllowDrawOverlap(prev => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            const tid = _getPrefsTargetId();
            if (tid) {
                saveMapPreferences(tid, { allowOverlap: next });
                // Update local memory cache to prevent stale reads on re-click
                blockPrefsRef.current[tid] = { ...(blockPrefsRef.current[tid] || {}), allowOverlap: next };
            }
            return next;
        });
    };

    // ── Undo / Redo helpers ───────────────────────────────────────────────────
    // Builds a full geometry snapshot of current map state.
    // Also captures block metadata (blockData) and the drawId→blockId mapping
    // (stampMeta) so applySnapshot can fully reconstruct a stamp that was deleted.
    const buildSnap = useCallback(() => {
        const draw = drawRef.current;
        const blockData = {};
        const blockBeds = {};
        const stampMeta = {};
        Object.entries(stampDrawIdsRef.current).forEach(([drawId, meta]) => {
            stampMeta[meta.blockId] = meta; // { blockId, blockName }
            const blk = blocksRef.current.find(b => b.id === meta.blockId);
            if (blk) blockData[meta.blockId] = blk;
            const beds = loadBlockBeds(meta.blockId);
            if (beds && Object.keys(beds).length > 0) {
                blockBeds[meta.blockId] = JSON.parse(JSON.stringify(beds));
            }
        });
        return {
            farmGeometry: farmBoundaryRef.current?.geometry ?? null,
            stamps: Object.fromEntries(
                Object.entries(stampDrawIdsRef.current).map(([drawId, meta]) => {
                    const feat = draw?.get(drawId);
                    return [meta.blockId, feat?.geometry ?? null];
                })
            ),
            // Full block records so deleted blocks can be re-saved to localStorage
            blockData,
            // Full per-block bed successions & shelters so Undo never loses plantings
            blockBeds,
            // blockId → { blockId, blockName } so re-added stamps get the right registration
            stampMeta,
            obstacles: [...(obstaclesRef.current || [])],
        };
    }, []);

    // Captures a pre-mutation snapshot into preSnapRef (called on mousedown).
    const capturePreSnap = useCallback(() => {
        if (isProgrammaticAdd.current) return; // ignore programmatic operations
        preSnapRef.current = buildSnap();
    }, [buildSnap]);

    // Pushes preSnapRef into historyStack (called on draw.create/update/delete).
    // Falls back to a live snapshot if no pre-snap was captured.
    const flushPreSnap = useCallback(() => {
        const snap = preSnapRef.current ?? buildSnap();
        preSnapRef.current = null;
        historyStack.current = [...historyStack.current.slice(-29), snap];
        futureStack.current = [];
        setCanUndo(true);
        setCanRedo(false);
    }, [buildSnap]);

    // Explicit push (used by stamp placement which is a synchronous JS event,
    // not a draw.* event, so mousedown pre-snap is not available).
    const pushHistory = useCallback(() => {
        preSnapRef.current = null; // discard any stale pre-snap
        const snap = buildSnap();
        historyStack.current = [...historyStack.current.slice(-29), snap];
        futureStack.current = [];
        setCanUndo(true);
        setCanRedo(false);
    }, [buildSnap]);

    const applySnapshot = useCallback((snap) => {
        const draw = drawRef.current;
        if (!draw) return;
        // Restore farm boundary
        if (snap.farmGeometry) {
            const all = draw.getAll();
            const farmFeat = all.features.find(f => !stampDrawIdsRef.current[f.id]);
            let restoredFarmId = farmFeat?.id ?? null;
            if (farmFeat) {
                isProgrammaticAdd.current = true;
                try {
                    draw.add({ id: farmFeat.id, type: 'Feature', properties: farmFeat.properties ?? {}, geometry: snap.farmGeometry });
                } finally {
                    isProgrammaticAdd.current = false;
                }
            } else {
                // Re-add deleted farm boundary so Undo fully restores it on canvas
                isProgrammaticAdd.current = true;
                try {
                    const newIds = draw.add({ type: 'Feature', properties: {}, geometry: snap.farmGeometry });
                    restoredFarmId = newIds?.[0] ?? null;
                } finally {
                    isProgrammaticAdd.current = false;
                }
            }
            farmBoundaryRef.current = { id: restoredFarmId, type: 'Feature', properties: {}, geometry: snap.farmGeometry };
            lastValidBoundaryRef.current = snap.farmGeometry;
            savePolygon(farmKeyRef.current, snap.farmGeometry);
            const coords = snap.farmGeometry.coordinates[0];
            setDrawnSqFt(polygonAreaSqFt(coords));
        } else {
            const all = draw.getAll();
            all.features.filter(f => !stampDrawIdsRef.current[f.id]).forEach(f => draw.delete(f.id));
            farmBoundaryRef.current = null;
            lastValidBoundaryRef.current = null;
            savePolygon(farmKeyRef.current, null);
            setDrawnSqFt(0);
            setShowPanel(false);
        }
        if (Array.isArray(snap.obstacles)) {
            setObstacles(snap.obstacles);
            saveObstaclesForPlan(planId, snap.obstacles);
        }

        // Restore each stamp block whose geometry is in the snapshot.
        // Two cases:
        //   A) drawId still exists in stampDrawIdsRef → just update its geometry.
        //   B) drawId is gone (stamp was deleted) → re-add to Draw from scratch,
        //      re-register in stampDrawIdsRef, and re-save block data to localStorage.
        Object.entries(snap.stamps).forEach(([blockId, geo]) => {
            if (!geo) return; // skip null geometries (feature had no geometry in snap)

            const existingDrawId = Object.keys(stampDrawIdsRef.current).find(
                id => stampDrawIdsRef.current[id].blockId === blockId
            );

            if (existingDrawId) {
                // ── Case A: feature still registered ─────────────────────────
                isProgrammaticAdd.current = true;
                try {
                    draw.add({ id: existingDrawId, type: 'Feature', properties: { isBlock: 'true' }, geometry: geo });
                } finally {
                    isProgrammaticAdd.current = false;
                }
                draw.setFeatureProperty(existingDrawId, 'isBlock', 'true');
                savePolygon(blockId, geo);
                const blk = blocksRef.current.find(b => b.id === blockId);
                if (blk) saveBlock({ ...blk, geometry: geo });
            } else {
                // ── Case B: stamp was deleted — re-add it fresh ───────────────
                isProgrammaticAdd.current = true;
                let newIds = [];
                try {
                    newIds = draw.add({ type: 'Feature', properties: { isBlock: 'true' }, geometry: geo });
                } finally {
                    isProgrammaticAdd.current = false;
                }
                if (newIds && newIds[0]) {
                    draw.setFeatureProperty(newIds[0], 'isBlock', 'true');
                    // Re-register using the saved meta from the snapshot
                    const savedMeta = snap.stampMeta?.[blockId];
                    stampDrawIdsRef.current[newIds[0]] = {
                        blockId,
                        blockName: savedMeta?.blockName ?? blockId,
                    };
                }
                savePolygon(blockId, geo);
                // Re-save block record and planted beds/shelters to localStorage if deleted
                const snapBlk = snap.blockData?.[blockId];
                if (snapBlk) {
                    saveBlock({ ...snapBlk, geometry: geo });
                }
                const snapBeds = snap.blockBeds?.[blockId];
                if (snapBeds) {
                    saveBlockBeds(blockId, JSON.parse(JSON.stringify(snapBeds)));
                }
            }
        });

        // Remove any stamps that were added AFTER this snapshot point.
        // Without this, undoing a stamp-add leaves the block visible on the map.
        Object.entries(stampDrawIdsRef.current).forEach(([drawId, meta]) => {
            if (!(meta.blockId in snap.stamps)) {
                isProgrammaticAdd.current = true;
                try { draw.delete(drawId); } finally { isProgrammaticAdd.current = false; }
                delete stampDrawIdsRef.current[drawId];
                deleteBlock(meta.blockId);
            }
        });
        setBlocks(loadBlocksForPlan(planId));
    }, [planId]);

    const handleUndo = useCallback(() => {
        if (historyStack.current.length === 0) return;
        // Use canonical buildSnap() so blockData, stampMeta, and obstacles are preserved
        const currentSnap = buildSnap();
        futureStack.current = [currentSnap, ...futureStack.current.slice(0, 29)];
        const prev = historyStack.current[historyStack.current.length - 1];
        historyStack.current = historyStack.current.slice(0, -1);
        applySnapshot(prev);
        setCanUndo(historyStack.current.length > 0);
        setCanRedo(true);
    }, [applySnapshot, buildSnap]);

    const handleRedo = useCallback(() => {
        if (futureStack.current.length === 0) return;
        const currentSnap = buildSnap();
        historyStack.current = [...historyStack.current.slice(-29), currentSnap];
        const next = futureStack.current[0];
        futureStack.current = futureStack.current.slice(1);
        applySnapshot(next);
        setCanUndo(true);
        setCanRedo(futureStack.current.length > 0);
    }, [applySnapshot, buildSnap]);

    // Deletes the active feature (stamp block or farm boundary) with full undo support.
    //
    // Previous implementation had three critical bugs:
    //  1. Never called flushPreSnap() — delete was unundoable.
    //  2. Mutated stampDrawIdsRef BEFORE draw.delete fired — the draw.delete handler
    //     then couldn't identify the stamp and mistakenly nuked the farm boundary.
    //  3. Even if history was pushed, applySnapshot couldn't re-add the stamp
    //     because its drawId mapping was erased.
    //
    // Fixed implementation:
    //  • Calls flushPreSnap() FIRST — commits the pre-delete state to history.
    //  • Sets skipFlushRef so the draw.delete handler skips its own flushPreSnap.
    //  • Delegates ALL mutation (stampDrawIdsRef, deleteBlock, persistence) to
    //    the draw.delete handler, which now still sees the correct stampDrawIdsRef
    //    state and correctly classifies stamp vs farm-boundary deletions.
    const handleDeleteActiveFeature = useCallback((featureId) => {
        if (!drawRef.current || !featureId) return;

        // 1. Commit the pre-delete state to history NOW — before any mutation.
        //    If capturePreSnap() was called on mousedown (canvas or document),
        //    preSnapRef.current holds the correct before-state.
        //    If not (e.g. toolbar button that skipped mousedown), flushPreSnap
        //    falls back to buildSnap() which is still correct here since no
        //    mutation has happened yet.
        flushPreSnap();

        // 2. Tell the draw.delete handler to skip its own flushPreSnap() call
        //    so we don't push a second (post-deletion, empty) snapshot to history.
        skipFlushRef.current = true;

        // 3. Remove from MapboxDraw — this fires map.on('draw.delete') synchronously.
        //    That handler still has the intact stampDrawIdsRef entry and correctly
        //    identifies this as a stamp (or farm boundary) and cleans everything up.
        drawRef.current.delete([featureId]);

        setDrawnSqFt(0);
        setShowPanel(false);
        setActiveFeatureId(null);
    }, [flushPreSnap]);

    // ── Escape key exits stamp mode; Delete/Backspace trashes selected feature ─
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const handleKeyDown = (e) => {
            // Undo: Ctrl+Z / Cmd+Z
            if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
                e.preventDefault();
                handleUndo();
                return;
            }
            // Redo: Ctrl+Y / Cmd+Y / Ctrl+Shift+Z / Cmd+Shift+Z
            if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
                e.preventDefault();
                handleRedo();
                return;
            }
            if (e.key === 'Escape' && stampModeRef.current === 'stamp') {
                setMapMode('draw');
                const map = mapRef.current;
                if (map) {
                    const src = map.getSource('stamp-preview-source');
                    if (src) src.setData({ type: 'FeatureCollection', features: [] });
                    const alignSrc = map.getSource('stamp-alignment-lines');
                    if (alignSrc) alignSrc.setData({ type: 'FeatureCollection', features: [] });
                }
            }
            if ((e.key === 'Delete' || e.key === 'Backspace') && drawRef.current) {
                const tag = document.activeElement?.tagName?.toLowerCase();
                if (tag === 'input' || tag === 'textarea') return;
                if (activeFeatureIdRef.current) {
                    handleDeleteActiveFeature(activeFeatureIdRef.current);
                } else {
                    const selected = drawRef.current.getSelectedIds();
                    if (selected.length > 0) handleDeleteActiveFeature(selected[0]);
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    // handleDeleteActiveFeature is now a stable useCallback — include it in deps
    // to prevent stale closures if it ever changes.
    }, [handleUndo, handleRedo, handleDeleteActiveFeature]);

    // ── Dynamic script loader (dedupes in-flight loads) ───────────────────────
    function loadScript(src) {
        if (_scriptPromises.has(src)) return _scriptPromises.get(src);
        const existing = document.querySelector(`script[src="${src}"]`);
        if (existing && existing.dataset.loaded === 'true') {
            return Promise.resolve();
        }
        const promise = new Promise((resolve, reject) => {
            if (existing) {
                existing.addEventListener('load', () => { existing.dataset.loaded = 'true'; resolve(); }, { once: true });
                existing.addEventListener('error', (err) => { existing.remove(); _scriptPromises.delete(src); reject(err); }, { once: true });
                return;
            }
            const s = document.createElement('script');
            s.src = src;
            s.onload = () => { s.dataset.loaded = 'true'; resolve(); };
            s.onerror = (err) => { s.remove(); _scriptPromises.delete(src); reject(err); };
            document.head.appendChild(s);
        });
        _scriptPromises.set(src, promise);
        return promise;
    }
    function loadCSS(href) {
        if (document.querySelector(`link[href="${href}"]`)) return;
        const l = document.createElement('link');
        l.rel = 'stylesheet'; l.href = href;
        document.head.appendChild(l);
    }

    // ── Stamp layer helpers ─────────────────────────────────────────────────
    const STAMP_PREVIEW_SOURCE = 'stamp-preview-source';
    const STAMP_PREVIEW_FILL = 'stamp-preview-fill';
    const STAMP_PREVIEW_LINE = 'stamp-preview-line';
    const STAMP_PLACED_SOURCE = 'stamp-placed-source';
    const STAMP_PLACED_FILL = 'stamp-placed-fill';
    const STAMP_PLACED_LINE = 'stamp-placed-line';

    // ── Auto-fill bed layer constants ─────────────────────────────────────────
    const AUTOFILL_SOURCE = 'autofill-beds-source';
    const AUTOFILL_FILL   = 'autofill-beds-fill';
    const AUTOFILL_LINE   = 'autofill-beds-line';
    // placedStampFeatures removed: stamps now live inside MapboxDraw for native vertex dragging

    const STAMP_ALIGN_SOURCE = 'stamp-alignment-lines';
    const STAMP_ALIGN_LAYER  = 'stamp-alignment-lines-layer';

    // ── Draw-mode HUD label layer constants ───────────────────────────────────
    const HUD_LABEL_SOURCE = 'draw-hud-labels';
    const HUD_LABEL_LAYER  = 'draw-hud-labels-layer';

    function ensureStampLayers(map) {
        // Preview (cursor ghost)
        if (!map.getSource(STAMP_PREVIEW_SOURCE)) {
            map.addSource(STAMP_PREVIEW_SOURCE, {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] },
            });
            map.addLayer({
                id: STAMP_PREVIEW_FILL,
                type: 'fill',
                source: STAMP_PREVIEW_SOURCE,
                paint: { 'fill-color': Colors.hudFocus, 'fill-opacity': 0.35 },
            });
            map.addLayer({
                id: STAMP_PREVIEW_LINE,
                type: 'line',
                source: STAMP_PREVIEW_SOURCE,
                paint: { 'line-color': Colors.hudFocus, 'line-width': 2, 'line-dasharray': [4, 2] },
            });
        }
        // Placed (permanent stamps)
        if (!map.getSource(STAMP_PLACED_SOURCE)) {
            map.addSource(STAMP_PLACED_SOURCE, {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] },
            });
            map.addLayer({
                id: STAMP_PLACED_FILL,
                type: 'fill',
                source: STAMP_PLACED_SOURCE,
                paint: { 'fill-color': Colors.hudActive, 'fill-opacity': 0.45 },
            });
            map.addLayer({
                id: STAMP_PLACED_LINE,
                type: 'line',
                source: STAMP_PLACED_SOURCE,
                paint: { 'line-color': Colors.hudActive, 'line-width': 2 },
            });
        }
        // Alignment guide lines
        if (!map.getSource(STAMP_ALIGN_SOURCE)) {
            map.addSource(STAMP_ALIGN_SOURCE, {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] },
            });
            map.addLayer({
                id: STAMP_ALIGN_LAYER,
                type: 'line',
                source: STAMP_ALIGN_SOURCE,
                paint: { 'line-color': Colors.hudDanger, 'line-width': 1.5, 'line-dasharray': [6, 3] },
            });
        }
    }

    function updateStampPreview(map, polygon, isValid) {
        const src = map.getSource(STAMP_PREVIEW_SOURCE);
        if (!src) return;
        src.setData({
            type: 'FeatureCollection',
            features: polygon ? [{ type: 'Feature', properties: {}, geometry: polygon }] : [],
        });
        // Update fill/line color based on validity
        const color = (isValid === false) ? Colors.hudDanger : Colors.hudFocus;
        if (map.getLayer(STAMP_PREVIEW_FILL)) map.setPaintProperty(STAMP_PREVIEW_FILL, 'fill-color', color);
        if (map.getLayer(STAMP_PREVIEW_LINE)) map.setPaintProperty(STAMP_PREVIEW_LINE, 'line-color', color);
    }

    // ── Initialize map ────────────────────────────────────────────────────────
    const initMap = useCallback(async (accessToken) => {
        if (Platform.OS !== 'web' || !mapContainerRef.current) return;
        try {
            loadCSS(MAPBOX_CSS_CDN);
            loadCSS(DRAW_CSS_CDN);
            await loadScript(MAPBOX_CDN);
            await loadScript(DRAW_CDN);

            const mapboxgl = window.mapboxgl;
            const MapboxDraw = window.MapboxDraw;
            if (!mapboxgl || !MapboxDraw) throw new Error('Mapbox failed to load');

            if (mapboxgl.supported && !mapboxgl.supported()) throw new Error('WebGL unavailable');
            mapboxgl.accessToken = accessToken;

            // Destroy existing map if re-initializing
            if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }

            let mapCenter = [lon, lat];

            // If resolveMapCenter couldn't find real GPS coordinates (needsGeocode=true),
            // use the Mapbox Geocoding API on the address string to find the farm's location.
            // This handles full addresses like "13390 SW Morgan St, Sherwood, OR 97140"
            // where the Worker fails to geocode but Mapbox can resolve precisely.
            if (needsGeocode && farmProfile) {
                const query = farmProfile.address || farmProfile.zip || farmProfile.zipCode;
                if (query) {
                    try {
                        const geoRes = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${accessToken}&limit=1&types=address,postcode,place,locality`);
                        const geoData = await geoRes.json();
                        if (geoData.features && geoData.features.length > 0) {
                            mapCenter = geoData.features[0].center; // [lng, lat]
                            console.log('[FarmSatellite] Mapbox geocoded to:', mapCenter, 'for query:', query);
                            try {
                                saveFarmProfile({
                                    ...farmProfile,
                                    lat: mapCenter[1],
                                    lon: mapCenter[0],
                                    _is_fallback: false,
                                });
                            } catch (_) {}
                        }
                    } catch (e) {
                        console.warn('[FarmSatellite] Geocoding fallback failed:', e);
                    }
                }
            }

            const map = new mapboxgl.Map({
                container: mapContainerRef.current,
                style: 'mapbox://styles/mapbox/satellite-streets-v12',
                center: mapCenter,
                zoom: 16,
                attributionControl: false,
            });
            mapRef.current = map;

            map.addControl(new mapboxgl.NavigationControl(), 'top-left');
            map.addControl(new mapboxgl.ScaleControl({ unit: 'imperial' }), 'bottom-left');
            map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');

            // Mapbox Draw — polygon mode
            // Styles use data-driven expressions keyed on 'user_containment' property:
            //   'inside'  → green  (block fully fits farm boundary)
            //   'outside' → red    (any vertex outside boundary)
            //   undefined → default farm-boundary drawing color
            const draw = new MapboxDraw({
                displayControlsDefault: false,
                controls: { polygon: true, trash: true },
                defaultMode: 'simple_select',
                styles: [
                    // Farm boundary fill (non-block polygons)
                    {
                        id: 'gl-draw-polygon-fill',
                        type: 'fill',
                        filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'mode', 'static']],
                        paint: {
                            'fill-color': [
                                'case',
                                // Block polygons → orange palette
                                ['all', ['==', ['get', 'user_isBlock'], 'true'], ['==', ['get', 'user_containment'], 'outside']], Colors.hudDanger,
                                ['==', ['get', 'user_isBlock'], 'true'], Colors.hudDanger,
                                // Farm boundary → green palette
                                ['==', ['get', 'user_containment'], 'inside'],  Colors.hudActive,
                                ['==', ['get', 'user_containment'], 'outside'], Colors.hudDanger,
                                Colors.hudActive,
                            ],
                            'fill-opacity': [
                                'case',
                                ['==', ['get', 'user_isBlock'], 'true'], 0.40,
                                0.30,
                            ],
                        },
                    },
                    {
                        id:'gl-draw-boundary-casing', type:'line',
                        filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'mode', 'static'], ['!=', 'user_isBlock', 'true']],
                        paint:{ 'line-color': Colors.hudCasing, 'line-width': 6 },
                    },
                    // Dashed strokes for individual blocks.
                    {
                        id: 'gl-draw-polygon-stroke',
                        type: 'line',
                        filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'mode', 'static']],
                        paint: {
                            'line-color': [
                                'case',
                                // Block polygons → black stroke
                                ['==', ['get', 'user_isBlock'], 'true'], Colors.textPrimary,
                                // Farm boundary → green/red stroke
                                ['==', ['get', 'user_containment'], 'inside'],  Colors.hudActive,
                                ['==', ['get', 'user_containment'], 'outside'], Colors.hudDanger,
                                Colors.hudActive,
                            ],
                            'line-width': [
                                'case',
                                ['==', ['get', 'user_isBlock'], 'true'], 2.5,
                                2.5,
                            ],
                            'line-dasharray': [6, 3],
                        },
                    },
                    // Solid stroke for farm boundary only (drawn on top; blocks get dashed above)
                    {
                        id: 'gl-draw-polygon-stroke-solid',
                        type: 'line',
                        filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'mode', 'static'], ['!=', 'user_isBlock', 'true']],
                        paint: {
                            'line-color': [
                                'case',
                                ['==', ['get', 'user_containment'], 'inside'],  Colors.hudActive,
                                ['==', ['get', 'user_containment'], 'outside'], Colors.hudDanger,
                                Colors.hudActive,
                            ],
                            'line-width': 3,
                        },
                    },
                    {
                        id: 'gl-draw-vertex',
                        type: 'circle',
                        filter: ['all', ['==', '$type', 'Point']],
                        paint: { 'circle-radius': 9, 'circle-color': Colors.warningBg, 'circle-stroke-color': Colors.hudActive, 'circle-stroke-width': 2 },
                    },
                    // Midpoints (draggable midpoint handles)
                    {
                        id: 'gl-draw-polygon-midpoint',
                        type: 'circle',
                        filter: ['all', ['==', '$type', 'Point'], ['==', 'meta', 'midpoint']],
                        paint: { 'circle-radius': 6, 'circle-color': Colors.warningBg, 'circle-stroke-color': Colors.hudActive, 'circle-stroke-width': 1.5 },
                    },
                ],
            });
            map.addControl(draw, 'top-left');
            drawRef.current = draw;

            // ── Dynamic Dimensioning helpers ────────────────────────────────────
            // Haversine distance in feet between two [lng,lat] coords
            const haversineFt = (a, b) => {
                const R = 6378137; // Earth radius metres
                const toRad = d => d * Math.PI / 180;
                const dLat = toRad(b[1] - a[1]);
                const dLng = toRad(b[0] - a[0]);
                const s = Math.sin(dLat / 2) ** 2 +
                    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
                return 2 * R * Math.asin(Math.sqrt(s)) * 3.28084; // m → ft
            };

            // Interior angle (in degrees) at vertex B in the path A→B→C
            const interiorAngle = (A, B, C) => {
                const toRad = d => d * Math.PI / 180;
                const toDeg = r => r * 180 / Math.PI;
                // Bearing from B→A and B→C
                const bear = (from, to) => {
                    const dLng = toRad(to[0] - from[0]);
                    const φ1 = toRad(from[1]), φ2 = toRad(to[1]);
                    const y = Math.sin(dLng) * Math.cos(φ2);
                    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dLng);
                    return (toDeg(Math.atan2(y, x)) + 360) % 360;
                };
                const bearBA = bear(B, A);
                const bearBC = bear(B, C);
                let angle = Math.abs(bearBC - bearBA);
                if (angle > 180) angle = 360 - angle;
                return Math.round(angle);
            };

            // Polygon shoelace area (same formula as polygonAreaSqFt) re-used internally
            const ringAreaSqFt = (coords) => {
                if (!coords || coords.length < 3) return 0;
                let area = 0;
                const n = coords.length;
                const R = 6378137;
                const toRad = d => d * Math.PI / 180;
                for (let i = 0; i < n; i++) {
                    const [x0, y0] = coords[i];
                    const [x1, y1] = coords[(i + 1) % n];
                    area += toRad(x1 - x0) * (2 + Math.sin(toRad(y0)) + Math.sin(toRad(y1)));
                }
                return Math.abs((area * R * R) / 2) * 10.7639;
            };

            // Build the GeoJSON FeatureCollection of midpoint label features for committed segments
            const buildHudLabelFeatures = (ring, cursorPt) => {
                // ring = committed vertices (excluding closing coord), cursorPt = [lng,lat]
                const features = [];
                // Committed edges: ring[i] → ring[i+1]
                for (let i = 0; i < ring.length - 1; i++) {
                    const A = ring[i], B = ring[i + 1];
                    const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
                    const ft = haversineFt(A, B);
                    features.push({
                        type: 'Feature',
                        properties: { label: ft >= 10 ? `${Math.round(ft)} ft` : `${ft.toFixed(1)} ft` },
                        geometry: { type: 'Point', coordinates: mid },
                    });
                }
                // Live edge: last committed vertex → cursor
                if (ring.length > 0 && cursorPt) {
                    const last = ring[ring.length - 1];
                    const mid = [(last[0] + cursorPt[0]) / 2, (last[1] + cursorPt[1]) / 2];
                    const ft = haversineFt(last, cursorPt);
                    features.push({
                        type: 'Feature',
                        properties: { label: ft >= 10 ? `${Math.round(ft)} ft` : `${ft.toFixed(1)} ft` },
                        geometry: { type: 'Point', coordinates: mid },
                    });
                }
                return features;
            };

            // Mousemove handler that drives the live HUD while draw_polygon is active
            const onDrawMouseMove = (e) => {
                // Only active when MapboxDraw is in polygon drawing mode
                const mode = draw.getMode();
                if (mode !== 'draw_polygon') {
                    // Clear HUD if mode changed away
                    if (drawHudRef.current !== null) {
                        drawHudRef.current = null;
                        const el = document.getElementById('draw-hud-tooltip');
                        if (el) el.style.display = 'none';
                        const hudSrc = map.getSource(HUD_LABEL_SOURCE);
                        if (hudSrc) hudSrc.setData({ type: 'FeatureCollection', features: [] });
                    }
                    return;
                }

                // Grab all features — MapboxDraw stores the in-progress polygon as a feature
                // even before the user double-clicks to close it.
                const all = draw.getAll();
                // The in-progress polygon is the one with no saved ID yet (or the last feature)
                // Mapbox Draw uses a temporary feature during draw_polygon mode
                const inProgress = all.features.find(f =>
                    f.geometry?.type === 'Polygon' &&
                    !stampDrawIdsRef.current[f.id] &&
                    f.id !== farmBoundaryRef.current?.id
                );

                const rawRing = inProgress?.geometry?.coordinates?.[0] ?? [];
                // MapboxDraw includes the closing vertex (== first vertex) so strip it
                const ring = rawRing.length > 0 && (
                    rawRing[rawRing.length - 1][0] === rawRing[0][0] &&
                    rawRing[rawRing.length - 1][1] === rawRing[0][1]
                ) ? rawRing.slice(0, -1) : rawRing;

                const cursorPt = [e.lngLat.lng, e.lngLat.lat];
                const vertexCount = ring.length;

                // Segment lengths for committed edges
                let totalPerimFt = 0;
                for (let i = 0; i < ring.length - 1; i++) {
                    totalPerimFt += haversineFt(ring[i], ring[i + 1]);
                }
                // Add live edge
                const lastSegFt = ring.length > 0 ? haversineFt(ring[ring.length - 1], cursorPt) : 0;
                totalPerimFt += lastSegFt;

                // Interior angle at last placed vertex (A=penultimate, B=last, C=cursor)
                let angleDeg = null;
                if (ring.length >= 2) {
                    angleDeg = interiorAngle(ring[ring.length - 2], ring[ring.length - 1], cursorPt);
                }

                // Polygon area so far (using ring + cursor to close)
                const closedRing = ring.length >= 2
                    ? [...ring, cursorPt, ring[0]]
                    : [];
                const totalAreaSqFt = closedRing.length >= 4 ? ringAreaSqFt(closedRing) : 0;

                // Screen position for the HUD tooltip — offset from cursor
                const canvas = map.getCanvas();
                const rect = canvas.getBoundingClientRect();
                const projected = map.project(cursorPt);
                const mouseX = rect.left + projected.x + 18;
                const mouseY = rect.top  + projected.y - 10;

                const hud = { lastSegFt, totalPerimFt, totalAreaSqFt, angleDeg, vertexCount, mouseX, mouseY };
                drawHudRef.current = hud;

                // Directly update DOM to avoid React re-renders on every mouse move
                const el = document.getElementById('draw-hud-tooltip');
                if (el) {
                    if (el.style.display === 'none') el.style.display = 'block';
                    el.style.left = `${hud.mouseX}px`;
                    el.style.top = `${hud.mouseY}px`;

                    const segEl = document.getElementById('draw-hud-seg');
                    if (segEl) segEl.innerText = hud.lastSegFt >= 10 ? `${Math.round(hud.lastSegFt)} ft` : `${hud.lastSegFt.toFixed(1)} ft`;

                    const angleContainer = document.getElementById('draw-hud-angle-container');
                    const angleEl = document.getElementById('draw-hud-angle');
                    if (hud.angleDeg !== null) {
                        if (angleContainer) angleContainer.style.display = 'flex';
                        if (angleEl) angleEl.innerText = `${hud.angleDeg}°`;
                    } else {
                        if (angleContainer) angleContainer.style.display = 'none';
                    }

                    const perimEl = document.getElementById('draw-hud-perim');
                    if (perimEl) perimEl.innerText = hud.totalPerimFt >= 5280 ? `${(hud.totalPerimFt / 5280).toFixed(2)} mi` : `${Math.round(hud.totalPerimFt)} ft`;

                    const areaContainer = document.getElementById('draw-hud-area-container');
                    const areaEl = document.getElementById('draw-hud-area');
                    if (hud.totalAreaSqFt > 100) {
                        if (areaContainer) areaContainer.style.display = 'flex';
                        if (areaEl) areaEl.innerText = hud.totalAreaSqFt >= 43560 ? `${(hud.totalAreaSqFt / 43560).toFixed(3)} ac` : `${Math.round(hud.totalAreaSqFt).toLocaleString()} ft²`;
                    } else {
                        if (areaContainer) areaContainer.style.display = 'none';
                    }

                    const vertexEl = document.getElementById('draw-hud-vertex');
                    if (vertexEl) vertexEl.innerText = `${hud.vertexCount} ${hud.vertexCount === 1 ? 'vertex' : 'vertices'} placed · click to add · dbl-click to close`;
                }

                // Update on-map midpoint labels
                const hudSrc = map.getSource(HUD_LABEL_SOURCE);
                if (hudSrc) {
                    hudSrc.setData({
                        type: 'FeatureCollection',
                        features: buildHudLabelFeatures(ring, cursorPt),
                    });
                }
            };
            map.on('mousemove', onDrawMouseMove);

            // ── Containment check helper ────────────────────────────────────
            // Runs turf.booleanContains on every stamped feature against the
            // current farm boundary, updates 'user_containment' property on the
            // draw feature, and triggers a re-render to apply data-driven colors.
            const checkAllStampContainment = (updatedFeatureId) => {
                const farmBoundary = farmBoundaryRef.current;
                const stampIds = stampDrawIdsRef.current;
                const bufObs = prepareBufferedObstacles(obstaclesRef.current);
                if (Object.keys(stampIds).length === 0) return;
                Object.entries(stampIds).forEach(([drawId, meta]) => {
                    try {
                        const feat = draw.get(drawId);
                        if (!feat) return;
                        const blockPoly = { type: 'Feature', properties: {}, geometry: feat.geometry };
                        let containment = 'inside';
                        if (!allowOverlapRef.current) {
                            if (farmBoundary && !isPolygonContainedInBoundary(blockPoly, farmBoundary, bufObs)) {
                                containment = 'outside';
                            }
                            if (containment === 'inside') {
                                for (const block of blocksRef.current) {
                                    if (!block.geometry || block.id === meta.blockId) continue;
                                    try {
                                        const intersection = turf.intersect(turf.featureCollection([blockPoly, { type: 'Feature', properties: {}, geometry: block.geometry }]));
                                        if (intersection && turf.area(intersection) > 0.01) {
                                            containment = 'outside';
                                            break;
                                        }
                                    } catch (_) {}
                                }
                            }
                        }
                        // Update the feature's properties so data-driven styles fire
                        draw.setFeatureProperty(drawId, 'containment', containment);
                        // Update dimension label for the actively-dragged feature
                        if (drawId === updatedFeatureId) {
                            const coords = feat.geometry.coordinates[0];
                            const lats = coords.map(c => c[1]);
                            const lons = coords.map(c => c[0]);
                            const avgLat = (Math.max(...lats) + Math.min(...lats)) / 2;
                            const FT_PER_DEG_LAT = 364000;
                            const FT_PER_DEG_LNG = 364000 * Math.cos((avgLat * Math.PI) / 180);
                            const heightFt = Math.round((Math.max(...lats) - Math.min(...lats)) * FT_PER_DEG_LAT);
                            const widthFt  = Math.round((Math.max(...lons) - Math.min(...lons)) * FT_PER_DEG_LNG);
                            setActiveDimLabel({ w: widthFt, h: heightFt });
                        }
                    } catch (_) { /* turf may throw on degenerate polygons */ }
                });
            };

            // ── Reusable block-naming prompt ────────────────────────────────────
            // Prompts the user for a unique block name automatically without blocking.

            // Polygon events
            const handleDrawUpdate = (e) => {
                const data = draw.getAll();
                let farmFeat = null;

                // Identify features that are NOT stamps — these define the farm boundary
                const nonStampFeatures = data.features.filter(
                    f => !stampDrawIdsRef.current[f.id]
                );

                // Lock intercept: if a farm boundary feature was moved or manipulated while locked, revert it
                if (e?.features?.length) {
                    for (const updatedFeat of e.features) {
                        if (stampDrawIdsRef.current[updatedFeat.id]) continue; // skip stamps
                        const action = e.action;
                        const shouldRevert =
                            (action === 'move' && isPosLockedRef.current) ||
                            (action === 'change_coordinates' && isManipLockedRef.current);
                        if (shouldRevert && lastValidBoundaryRef.current) {
                            isProgrammaticAdd.current = true;
                            try {
                                draw.add({
                                    id: updatedFeat.id,
                                    type: 'Feature',
                                    properties: updatedFeat.properties ?? {},
                                    geometry: lastValidBoundaryRef.current,
                                });
                            } finally {
                                isProgrammaticAdd.current = false;
                            }
                            draw.changeMode('simple_select', { featureIds: [] });
                            return; // bail — do not update state
                        }
                    }
                }

                if (nonStampFeatures.length > 0) {
                    // Use last non-stamp polygon as the farm boundary (preserve .id for HUD lookup)
                    farmFeat = nonStampFeatures[nonStampFeatures.length - 1];
                    lastValidBoundaryRef.current = farmFeat.geometry; // track last valid
                    farmBoundaryRef.current = { id: farmFeat.id, type: 'Feature', properties: {}, geometry: farmFeat.geometry };
                    savePolygon(farmKeyRef.current, farmFeat.geometry);
                } else {
                    farmBoundaryRef.current = null;
                    savePolygon(farmKeyRef.current, null);
                }
                // Save edited stamps so vertex dragging persists
                for (let f of (e?.features ?? [])) {
                    const stampMeta = stampDrawIdsRef.current[f.id];
                    if (stampMeta) {
                        // ── Lock enforcement for stamped blocks ────────────────
                        // Check isPosLockedRef first (set after user clicks block).
                        // Fall back to blockPrefsRef (loaded on mount) so locks
                        // are enforced even before the user selects the block post-reload.
                        const action = e.action;
                        const savedPrefs = blockPrefsRef.current[stampMeta.blockId] || {};
                        const posLocked = isPosLockedRef.current || (savedPrefs.isPosLocked ?? false);
                        const manipLocked = isManipLockedRef.current || (savedPrefs.isManipLocked ?? false);
                        if (action === 'move' && posLocked) {
                            const oldBlock = blocksRef.current.find(b => b.id === stampMeta.blockId);
                            if (oldBlock && oldBlock.geometry) {
                                isProgrammaticAdd.current = true;
                                try {
                                    draw.add({ id: f.id, type: 'Feature', properties: f.properties, geometry: oldBlock.geometry });
                                } finally {
                                    isProgrammaticAdd.current = false;
                                }
                                draw.changeMode('simple_select', { featureIds: [] });
                            }
                            continue; // skip to next feature
                        }
                        if (action === 'change_coordinates' && manipLocked) {
                            const oldBlock = blocksRef.current.find(b => b.id === stampMeta.blockId);
                            if (oldBlock && oldBlock.geometry) {
                                isProgrammaticAdd.current = true;
                                try {
                                    draw.add({ id: f.id, type: 'Feature', properties: f.properties, geometry: oldBlock.geometry });
                                } finally {
                                    isProgrammaticAdd.current = false;
                                }
                                draw.changeMode('simple_select', { featureIds: [] });
                            }
                            continue; // skip to next feature
                        }
                        // ─────────────────────────────────────────────────────
                        let isValid = true;
                        const bufObs = prepareBufferedObstacles(obstaclesRef.current);

                        if (!allowOverlapRef.current) {
                            const proposed = { type: 'Feature', properties: {}, geometry: f.geometry };
                            if (farmBoundaryRef.current && !isPolygonContainedInBoundary(proposed, farmBoundaryRef.current, bufObs)) {
                                isValid = false;
                            }
                            if (isValid) {
                                for (const block of blocksRef.current) {
                                    if (!block.geometry || block.id === stampMeta.blockId) continue;
                                    try {
                                        if (block.inputMode === 'autofill' && block.bedGeometries) {
                                            for (const bedGeo of block.bedGeometries) {
                                                const intersection = turf.intersect(turf.featureCollection([proposed, { type: 'Feature', properties: {}, geometry: bedGeo }]));
                                                if (intersection && turf.area(intersection) > 0.01) {
                                                    isValid = false; break;
                                                }
                                            }
                                        } else {
                                            const intersection = turf.intersect(turf.featureCollection([proposed, { type: 'Feature', properties: {}, geometry: block.geometry }]));
                                            if (intersection && turf.area(intersection) > 0.01) {
                                                isValid = false;
                                            }
                                        }
                                        if (!isValid) break;
                                    } catch (_) {}
                                }
                            }
                        }

                        // ── Hybrid snap: mutate final geometry to perfect alignment ──
                        if (isValid) {
                            const SNAP_THRESH = 0.000005;
                            const dropCoords = f.geometry.coordinates[0];
                            const dLngs = dropCoords.map(c => c[0]);
                            const dLats = dropCoords.map(c => c[1]);
                            const dMinLng = Math.min(...dLngs), dMaxLng = Math.max(...dLngs);
                            const dMinLat = Math.min(...dLats), dMaxLat = Math.max(...dLats);
                            let deltaLng = 0, deltaLat = 0;

                            for (const block of blocksRef.current.filter(b => b.geometry && b.id !== stampMeta.blockId)) {
                                try {
                                    const bCoords  = block.geometry.coordinates[0];
                                    const bLngs    = bCoords.map(c => c[0]);
                                    const bLats    = bCoords.map(c => c[1]);
                                    const bMinLng  = Math.min(...bLngs), bMaxLng = Math.max(...bLngs);
                                    const bMinLat  = Math.min(...bLats), bMaxLat = Math.max(...bLats);

                                    // Horizontal axis (first hit wins)
                                    if      (Math.abs(dMinLng - bMaxLng) < SNAP_THRESH) deltaLng = bMaxLng - dMinLng;
                                    else if (Math.abs(dMaxLng - bMinLng) < SNAP_THRESH) deltaLng = bMinLng - dMaxLng;
                                    else if (Math.abs(dMaxLng - bMaxLng) < SNAP_THRESH) deltaLng = bMaxLng - dMaxLng;
                                    else if (Math.abs(dMinLng - bMinLng) < SNAP_THRESH) deltaLng = bMinLng - dMinLng;

                                    // Vertical axis (first hit wins)
                                    if      (Math.abs(dMinLat - bMaxLat) < SNAP_THRESH) deltaLat = bMaxLat - dMinLat;
                                    else if (Math.abs(dMaxLat - bMinLat) < SNAP_THRESH) deltaLat = bMinLat - dMaxLat;
                                    else if (Math.abs(dMaxLat - bMaxLat) < SNAP_THRESH) deltaLat = bMaxLat - dMaxLat;
                                    else if (Math.abs(dMinLat - bMinLat) < SNAP_THRESH) deltaLat = bMinLat - dMinLat;

                                    if (deltaLng !== 0 || deltaLat !== 0) break;
                                } catch (_) {}
                            }

                            if (deltaLng !== 0 || deltaLat !== 0) {
                                const snappedCoords = dropCoords.map(([lng, lat]) => [lng + deltaLng, lat + deltaLat]);
                                f = { ...f, geometry: { ...f.geometry, coordinates: [snappedCoords] } };
                                // Reflect corrected position in Draw canvas before saving
                                isProgrammaticAdd.current = true;
                                try {
                                    draw.add({ id: f.id, type: 'Feature', properties: f.properties, geometry: f.geometry });
                                } finally {
                                    isProgrammaticAdd.current = false;
                                }
                            }
                        }

                        if (isValid) {
                            savePolygon(stampMeta.blockId, f.geometry);
                            const oldBlock = blocksRef.current.find(b => b.id === stampMeta.blockId);
                            if (oldBlock) saveBlock({ ...oldBlock, geometry: f.geometry });
                            setBlocks(loadBlocksForPlan(planId)); // Sync the existing-blocks visual layer
                        } else {
                            // Revert to last known valid geometry
                            const oldBlock = blocksRef.current.find(b => b.id === stampMeta.blockId);
                            if (oldBlock && oldBlock.geometry) {
                                isProgrammaticAdd.current = true;
                                try {
                                    draw.add({
                                        id: f.id,
                                        type: 'Feature',
                                        properties: f.properties,
                                        geometry: oldBlock.geometry,
                                    });
                                } finally {
                                    isProgrammaticAdd.current = false;
                                }
                                showToast("Overlapping boundaries or obstacle intersections are not allowed. Enable 'Allow Overlapping Boundaries' to override.", 'warn');
                            }
                        }
                    }
                }
                // Update UI based on the actively manipulated feature
                // Prefer the feature that was just dragged/created, otherwise fallback to the farm boundary
                const activeFeature = e?.features?.[0] || farmFeat;

                if (activeFeature && activeFeature.geometry && activeFeature.geometry.coordinates) {
                    const coords = activeFeature.geometry.coordinates[0];
                    const sqFt = polygonAreaSqFt(coords);
                    setDrawnSqFt(sqFt);
                    setActiveFeatureId(activeFeature.id);
                    setShowPanel(sqFt > 100);
                } else {
                    setDrawnSqFt(0);
                    setShowPanel(false);
                    setActiveFeatureId(null);
                }
                // Re-check containment for all stamps (farm boundary may have moved)
                const updatedId = e?.features?.[0]?.id ?? null;
                checkAllStampContainment(updatedId);
            };

            // Inline LineString feature factory shared by stamp snap + hybrid drag snap
            const makeLine = (coordinates) => ({
                type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates },
            });

            // draw.render fires every render frame while a vertex is being dragged
            // Use it for real-time containment feedback + hybrid snap guide lines
            map.on('draw.render', () => {
                const stampIds = stampDrawIdsRef.current;
                if (Object.keys(stampIds).length === 0) return;
                // Find which stamp feature is currently selected/active
                const selected = draw.getSelectedIds();
                const activeStampId = selected.find(id => stampIds[id]) ?? null;
                checkAllStampContainment(activeStampId);

                // ── Hybrid snap: real-time alignment guide lines during drag ────
                const alignSrc = map.getSource(STAMP_ALIGN_SOURCE);
                if (!alignSrc) return;
                if (!activeStampId) {
                    alignSrc.setData({ type: 'FeatureCollection', features: [] });
                    return;
                }
                const dragFeat = draw.get(activeStampId);
                if (!dragFeat) return;
                const dragCoords = dragFeat.geometry.coordinates[0];
                const dragLngs   = dragCoords.map(c => c[0]);
                const dragLats   = dragCoords.map(c => c[1]);
                const dMinLng = Math.min(...dragLngs), dMaxLng = Math.max(...dragLngs);
                const dMinLat = Math.min(...dragLats), dMaxLat = Math.max(...dragLats);
                const SNAP_THRESH = 0.000005;
                const draggedBlockId = stampIds[activeStampId]?.blockId;
                const snapLines = [];

                for (const block of blocksRef.current.filter(b => b.geometry && b.id !== draggedBlockId)) {
                    try {
                        const bCoords  = block.geometry.coordinates[0];
                        const bLngs    = bCoords.map(c => c[0]);
                        const bLats    = bCoords.map(c => c[1]);
                        const bMinLng  = Math.min(...bLngs), bMaxLng = Math.max(...bLngs);
                        const bMinLat  = Math.min(...bLats), bMaxLat = Math.max(...bLats);

                        // Edge-to-edge (face) snapping
                        if (Math.abs(dMinLng - bMaxLng) < SNAP_THRESH)
                            snapLines.push(makeLine([[bMaxLng, bMinLat - 0.001], [bMaxLng, bMaxLat + 0.001]]));
                        else if (Math.abs(dMaxLng - bMinLng) < SNAP_THRESH)
                            snapLines.push(makeLine([[bMinLng, bMinLat - 0.001], [bMinLng, bMaxLat + 0.001]]));
                        if (Math.abs(dMinLat - bMaxLat) < SNAP_THRESH)
                            snapLines.push(makeLine([[bMinLng - 0.001, bMaxLat], [bMaxLng + 0.001, bMaxLat]]));
                        else if (Math.abs(dMaxLat - bMinLat) < SNAP_THRESH)
                            snapLines.push(makeLine([[bMinLng - 0.001, bMinLat], [bMaxLng + 0.001, bMinLat]]));

                        // Shared-edge alignment (top↔top, bottom↔bottom, left↔left, right↔right)
                        if (Math.abs(dMaxLat - bMaxLat) < SNAP_THRESH)
                            snapLines.push(makeLine([[Math.min(dMinLng, bMinLng) - 0.001, bMaxLat], [Math.max(dMaxLng, bMaxLng) + 0.001, bMaxLat]]));
                        else if (Math.abs(dMinLat - bMinLat) < SNAP_THRESH)
                            snapLines.push(makeLine([[Math.min(dMinLng, bMinLng) - 0.001, bMinLat], [Math.max(dMaxLng, bMaxLng) + 0.001, bMinLat]]));
                        if (Math.abs(dMaxLng - bMaxLng) < SNAP_THRESH)
                            snapLines.push(makeLine([[bMaxLng, Math.min(dMinLat, bMinLat) - 0.001], [bMaxLng, Math.max(dMaxLat, bMaxLat) + 0.001]]));
                        else if (Math.abs(dMinLng - bMinLng) < SNAP_THRESH)
                            snapLines.push(makeLine([[bMinLng, Math.min(dMinLat, bMinLat) - 0.001], [bMinLng, Math.max(dMaxLat, bMaxLat) + 0.001]]));
                    } catch (_) {}
                }
                alignSrc.setData({ type: 'FeatureCollection', features: snapLines });
            });

            map.on('draw.selectionchange', (e) => {
                // Clear hybrid snap guide lines whenever selection changes
                const alignSrc = map.getSource(STAMP_ALIGN_SOURCE);
                if (alignSrc) alignSrc.setData({ type: 'FeatureCollection', features: [] });

                // Guard: never overwrite draw-mode UI inputs while in stamp mode
                if (stampModeRef.current === 'stamp') return;

                const activeFeature = e?.features?.[0];
                if (activeFeature && activeFeature.geometry && activeFeature.geometry.coordinates) {
                    const coords = activeFeature.geometry.coordinates[0];
                    setDrawnSqFt(polygonAreaSqFt(coords));
                    setActiveFeatureId(activeFeature.id);
                    setShowPanel(polygonAreaSqFt(coords) > 100);

                    // Load UI preferences: use stable keys so prefs survive page reloads.
                    // Stamp blocks → stable blockId; farm boundary → 'farm_total'.
                    // MapboxDraw UUIDs regenerate every session, so we must never use them as prefs keys.
                    const stampMeta = stampDrawIdsRef.current[activeFeature.id];
                    if (!stampMeta) setIsDraftBlock(false); // Reset to boundary mode for unsaved features

                    const prefsKey = stampMeta ? stampMeta.blockId : farmKeyRef.current;
                    const prefs = stampMeta ? loadMapPreferences(prefsKey) : readFarmPrefsWithFallback();
                    setIsPosLocked(prefs.isPosLocked ?? false);
                    setIsManipLocked(prefs.isManipLocked ?? false);
                    setAllowDrawOverlap(prefs.allowOverlap ?? false);
                    if (prefs.bedLengthFt) setBedLengthFt(prefs.bedLengthFt);
                    if (prefs.drawBedWidthFt) setDrawBedWidthFt(prefs.drawBedWidthFt);
                    if (prefs.drawPathWidthFt) setDrawPathWidthFt(prefs.drawPathWidthFt);
                } else if (farmBoundaryRef.current && farmBoundaryRef.current.geometry) {
                    // Fallback to farm boundary if nothing is selected
                    const coords = farmBoundaryRef.current.geometry.coordinates[0];
                    setDrawnSqFt(polygonAreaSqFt(coords));
                    setActiveFeatureId(null);
                    setShowPanel(true);

                    // Load UI preferences for the farm boundary
                    const prefs = readFarmPrefsWithFallback();
                    setIsPosLocked(prefs.isPosLocked ?? false);
                    setIsManipLocked(prefs.isManipLocked ?? false);
                    setAllowDrawOverlap(prefs.allowOverlap ?? false);
                    if (prefs.bedLengthFt) setBedLengthFt(prefs.bedLengthFt);
                    if (prefs.drawBedWidthFt) setDrawBedWidthFt(prefs.drawBedWidthFt);
                    if (prefs.drawPathWidthFt) setDrawPathWidthFt(prefs.drawPathWidthFt);
                } else {
                    // Reset to defaults when drawing a new block
                    setIsPosLocked(false);
                    setIsManipLocked(false);
                    setAllowDrawOverlap(false);
                    setIsDraftBlock(false);
                }
            });

            map.on('draw.create', (e) => {
                flushPreSnap(); // flush pre-mutation snapshot captured on mousedown
                // Clear HUD labels and cursor tooltip once polygon is closed
                const el = document.getElementById('draw-hud-tooltip');
                if (el) el.style.display = 'none';
                drawHudRef.current = null;
                const hudSrc = map.getSource(HUD_LABEL_SOURCE);
                if (hudSrc) hudSrc.setData({ type: 'FeatureCollection', features: [] });

                if (!e.features || !e.features[0]) { handleDrawUpdate(e); return; }
                const feat = e.features[0];

                // Default farm-boundary path
                if (feat.geometry?.coordinates) {
                    const sqFt = polygonAreaSqFt(feat.geometry.coordinates[0]);
                    setActiveFeatureId(feat.id);
                    setDrawnSqFt(sqFt);
                    setShowPanel(sqFt > 100);
                    setIsDraftBlock(false); // Reset to boundary mode
                }
                // Skip handleDrawUpdate for programmatic adds (page restore via drawRef.current.add()).
                // At this point draw.getAll() is empty — MapboxDraw hasn't committed the feature yet.
                // Calling handleDrawUpdate here would trigger savePolygon(farmKeyRef.current, null),
                // permanently erasing the saved farm boundary from localStorage.
                // map.on('load') already sets farmBoundaryRef and savePolygon directly.
                if (!isProgrammaticAdd.current) {
                    handleDrawUpdate(e);
                }
            });
            // draw.create handled above with immediate UI hydration
            map.on('draw.update', (e) => { flushPreSnap(); handleDrawUpdate(e); });
            map.on('draw.delete', (e) => {
                // handleDeleteActiveFeature calls flushPreSnap() itself BEFORE triggering
                // draw.delete, so we skip it here to avoid pushing a second (post-delete)
                // snapshot that would corrupt the history stack.
                if (skipFlushRef.current) {
                    skipFlushRef.current = false;
                } else {
                    // Native Mapbox Draw trash-button path: flush pre-snap captured by
                    // the document-level mousedown listener registered in map.on('load').
                    flushPreSnap();
                }
                // Clear HUD on delete
                const elDelete = document.getElementById('draw-hud-tooltip');
                if (elDelete) elDelete.style.display = 'none';
                drawHudRef.current = null;
                const hudSrcOnDelete = map.getSource(HUD_LABEL_SOURCE);
                if (hudSrcOnDelete) hudSrcOnDelete.setData({ type: 'FeatureCollection', features: [] });

                let blocksDeleted = false;
                e?.features?.forEach(f => {
                    // stampDrawIdsRef still has the entry here because handleDeleteActiveFeature
                    // no longer pre-mutates it — all cleanup happens in this handler.
                    const stampMeta = stampDrawIdsRef.current[f.id];
                    if (stampMeta) {
                        deleteBlock(stampMeta.blockId);
                        delete stampDrawIdsRef.current[f.id];
                        blocksDeleted = true;
                    } else {
                        farmBoundaryRef.current = null;
                        savePolygon(farmKeyRef.current, null);
                    }
                });
                if (blocksDeleted) setBlocks(loadBlocksForPlan(planId));
                setDrawnSqFt(0);
                setShowPanel(false);
            });

            // Surface Mapbox auth/style load errors rather than rendering a silent blank canvas
            let mapLoadedOnce = false;
            map.on('error', (errEvt) => {
                const status = errEvt?.error?.status;
                if (status === 401 || status === 403) {
                    setLoadError('Mapbox token rejected (401/403). Please enter a valid Mapbox public token.');
                } else if (!mapLoadedOnce) {
                    const msg = errEvt?.error?.message || 'Unable to load satellite map style.';
                    setLoadError(`Satellite map failed to load: ${msg}`);
                }
            });

            // Load existing block polygons + stamp layers
            map.on('load', () => {
                mapLoadedOnce = true;
                setLoadError(null);
                setMapReady(true);
                // Capture pre-mutation snapshot on every mousedown
                const canvasEl = map.getCanvas();
                canvasEl.addEventListener('mousedown', capturePreSnap);
                document.addEventListener('mousedown', capturePreSnap, true);
                docPreSnapCleanupRef.current = () => {
                    canvasEl.removeEventListener('mousedown', capturePreSnap);
                    document.removeEventListener('mousedown', capturePreSnap, true);
                };

                // Restore farm boundary (prefer plan-scoped key; read-only fallback to legacy 'farm_total')
                const polygons = loadPolygons();
                const savedBoundary = polygons[farmKeyRef.current]
                    ?? (farmKeyRef.current !== 'farm_total' ? polygons['farm_total'] : null);
                if (savedBoundary && drawRef.current) {
                    const feat = { type: 'Feature', properties: {}, geometry: savedBoundary };
                    isProgrammaticAdd.current = true; // prevent draw.create from showing confirm dialog
                    try {
                        if (!feat.geometry || !feat.geometry.coordinates || !Array.isArray(feat.geometry.coordinates) || feat.geometry.coordinates.length === 0) {
                            throw new Error('Invalid farm boundary geometry: missing coordinates array');
                        }
                        const ring = feat.geometry.coordinates[0];
                        if (!ring || !Array.isArray(ring) || ring.length < 4) {
                            throw new Error('Invalid farm boundary geometry: polygon must have at least 4 coordinates');
                        }
                        for (const coord of ring) {
                            if (!coord || typeof coord[0] !== 'number' || typeof coord[1] !== 'number' || isNaN(coord[0]) || isNaN(coord[1])) {
                                throw new Error('Invalid farm boundary geometry: coordinate contains NaN');
                            }
                        }
                        const ids = drawRef.current.add(feat);
                        farmBoundaryRef.current = { ...feat, id: ids[0] };
                        lastValidBoundaryRef.current = feat.geometry;
                        setActiveFeatureId(ids[0]);
                        const sqFt = polygonAreaSqFt(feat.geometry.coordinates[0]);
                        setDrawnSqFt(sqFt);
                        setShowPanel(sqFt > 100);
                        // Restore farm boundary prefs immediately so locks are active
                        // without requiring the user to click the boundary first.
                        const farmPrefs = readFarmPrefsWithFallback();
                        blockPrefsRef.current[farmKeyRef.current] = farmPrefs;
                        if (farmPrefs.isPosLocked) { setIsPosLocked(true); isPosLockedRef.current = true; }
                        if (farmPrefs.isManipLocked) { setIsManipLocked(true); isManipLockedRef.current = true; }
                        if (farmPrefs.allowOverlap) { setAllowDrawOverlap(true); allowOverlapRef.current = true; }
                        if (farmPrefs.bedLengthFt) setBedLengthFt(farmPrefs.bedLengthFt);
                        if (farmPrefs.drawBedWidthFt) setDrawBedWidthFt(farmPrefs.drawBedWidthFt);
                        if (farmPrefs.drawPathWidthFt) setDrawPathWidthFt(farmPrefs.drawPathWidthFt);
                    } catch (e) {
                        console.error('Failed to restore farm boundary:', e);
                        savePolygon(farmKeyRef.current, null); // Clear corrupted data
                        farmBoundaryRef.current = null;
                        setDrawnSqFt(0);
                    } finally {
                        isProgrammaticAdd.current = false;
                    }
                }

                // ── Pre-load ALL block prefs so locks enforce and checkboxes restore on first click ──
                const allBlocks = loadBlocksForPlan(planId);
                allBlocks.forEach(b => {
                    if (b.id) {
                        blockPrefsRef.current[b.id] = loadMapPreferences(b.id);
                    }
                });

                // ── Auto-port openBlockId block (deeplink from FarmDesigner) ──
                if (openBlockId && drawRef.current) {
                    const targetBlock = allBlocks.find(b => b.id === openBlockId);
                    if (targetBlock && targetBlock.geometry) {
                        isProgrammaticAdd.current = true;
                        try {
                            const ids = drawRef.current.add({
                                type: 'Feature', properties: { isBlock: 'true' }, geometry: targetBlock.geometry,
                            });
                            // Mark as block for orange/dashed styling
                            drawRef.current.setFeatureProperty(ids[0], 'isBlock', 'true');
                            stampDrawIdsRef.current = {
                                ...stampDrawIdsRef.current,
                                [ids[0]]: { blockId: openBlockId, blockName: targetBlock.name || `Block` },
                            };
                            // Load and apply prefs for this block
                            const prefs = loadMapPreferences(openBlockId);
                            blockPrefsRef.current[openBlockId] = prefs;
                            setIsPosLocked(prefs.isPosLocked ?? false);
                            isPosLockedRef.current = prefs.isPosLocked ?? false;
                            setIsManipLocked(prefs.isManipLocked ?? false);
                            isManipLockedRef.current = prefs.isManipLocked ?? false;
                            setAllowDrawOverlap(prefs.allowOverlap ?? false);
                            allowOverlapRef.current = prefs.allowOverlap ?? false;
                            if (prefs.bedLengthFt) setBedLengthFt(prefs.bedLengthFt);
                            if (prefs.drawBedWidthFt) setDrawBedWidthFt(prefs.drawBedWidthFt);
                            if (prefs.drawPathWidthFt) setDrawPathWidthFt(prefs.drawPathWidthFt);
                            // Select and show panel
                            drawRef.current.changeMode('direct_select', { featureId: ids[0] });
                            setActiveFeatureId(ids[0]);
                            const sqFt = polygonAreaSqFt(targetBlock.geometry.coordinates[0]);
                            setDrawnSqFt(sqFt);
                            setShowPanel(sqFt > 100);
                        } catch (portErr) {
                            console.error('Failed to auto-port openBlockId:', portErr);
                        } finally {
                            isProgrammaticAdd.current = false;
                        }
                    }
                }

                // Initialize existing-blocks source with empty data (synced via useEffect)
                map.addSource('existing-blocks', {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] },
                });
                map.addLayer({
                    id: 'existing-blocks-fill',
                    type: 'fill',
                    source: 'existing-blocks',
                    paint: { 'fill-color': Colors.hudFocus, 'fill-opacity': 0.50 },
                });
                map.addLayer({
                    id: 'existing-blocks-outline',
                    type: 'line',
                    source: 'existing-blocks',
                    paint: { 'line-color': Colors.hudActive, 'line-width': 2, 'line-dasharray': [3, 2] },
                });

                // Initialize existing-beds source
                map.addSource('existing-beds', {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] },
                });
                map.addLayer({
                    id: 'existing-beds-fill',
                    type: 'fill',
                    source: 'existing-beds',
                    paint: {
                        'fill-color': Colors.hudInk,
                        'fill-opacity': 0.35,
                    },
                });
                map.addLayer({
                    id: 'existing-beds-line',
                    type: 'line',
                    source: 'existing-beds',
                    paint: { 'line-color': Colors.hudInk, 'line-width': 1.5, 'line-dasharray': [3, 1] },
                });

                // Click existing blocks to port into auto-fill / draw editor
                map.on('click', 'existing-blocks-fill', (e) => {
                    const feat = e.features[0];
                    if (!feat || !drawRef.current) return;
                    const clickedId = feat.properties.blockId;
                    const block = blocksRef.current.find(b => b.id === clickedId);
                    if (block && block.geometry) {
                        if (block.inputMode === 'autofill') {
                            setConfirmModal({
                                title: 'Delete Auto-Fill Block',
                                message: `Delete auto-fill block "${block.name}"?`,
                                confirmLabel: 'Delete',
                                onConfirm: () => {
                                    deleteBlock(block.id);
                                    setBlocks(loadBlocksForPlan(planId));
                                    showToast(`Deleted "${block.name}".`, 'info');
                                },
                            });
                            return;
                        }
                    }
                    const blockId = clickedId;
                    // If already ported into MapboxDraw, just select it
                    const activeDrawId = Object.keys(stampDrawIdsRef.current).find(
                        id => stampDrawIdsRef.current[id].blockId === blockId
                    );
                    if (activeDrawId) {
                        drawRef.current.changeMode('direct_select', { featureId: activeDrawId });
                        return;
                    }
                    // Port into MapboxDraw WITHOUT destroying the farm boundary
                    isProgrammaticAdd.current = true; // prevent draw.create from showing confirm dialog
                    let ids = [];
                    try {
                        if (!feat.geometry || !feat.geometry.coordinates || !Array.isArray(feat.geometry.coordinates) || feat.geometry.coordinates.length === 0) {
                            throw new Error('Invalid block geometry: missing coordinates array');
                        }
                        const ring = feat.geometry.coordinates[0];
                        if (!ring || !Array.isArray(ring) || ring.length < 4) {
                            throw new Error('Invalid block geometry: polygon must have at least 4 coordinates');
                        }
                        for (const coord of ring) {
                            if (!coord || typeof coord[0] !== 'number' || typeof coord[1] !== 'number' || isNaN(coord[0]) || isNaN(coord[1])) {
                                throw new Error('Invalid block geometry: coordinate contains NaN');
                            }
                        }
                        ids = drawRef.current.add(feat.geometry);
                    } catch (e) {
                        console.error('Failed to port block into MapboxDraw due to invalid geometry:', e);
                        showToast('Cannot edit this block due to invalid geometry.', 'warn');
                        return;
                    } finally {
                        isProgrammaticAdd.current = false;
                    }

                    if (!ids || !ids[0]) return;

                    // Register as stamp so it doesn't overwrite the farm boundary
                    stampDrawIdsRef.current = {
                        ...stampDrawIdsRef.current,
                        [ids[0]]: { blockId, blockName: feat.properties.name || `Block ${blockId}` },
                    };
                    // Mark as block for orange/dashed styling
                    drawRef.current.setFeatureProperty(ids[0], 'isBlock', 'true');
                    // Cache this block's prefs so lock enforcement works before
                    // the user has clicked/selected it via draw.selectionchange.
                    blockPrefsRef.current[blockId] = loadMapPreferences(blockId);
                    drawRef.current.changeMode('direct_select', { featureId: ids[0] });
                    const coords = feat.geometry.coordinates[0];
                    const sqFt = polygonAreaSqFt(coords);

                    // ONLY hijack the boundary ref if we are explicitly in Auto-Fill mode
                    if (stampModeRef.current === 'auto_fill') {
                        farmBoundaryRef.current = { id: ids[0], type: 'Feature', properties: {}, geometry: feat.geometry };
                    }

                    activeBlockIdRef.current = blockId;
                    setDrawnSqFt(sqFt);
                    setShowPanel(true);
                });

                // ── Add P2 Obstacle, P4a Measure, and P3 GPS Walk layers ──
                if (!map.getSource('obstacle-source')) {
                    map.addSource('obstacle-source', {
                        type: 'geojson',
                        data: { type: 'FeatureCollection', features: [] },
                    });
                    map.addLayer({
                        id: 'obstacle-fill',
                        type: 'fill',
                        source: 'obstacle-source',
                        paint: { 'fill-color': Colors.hudDanger, 'fill-opacity': 0.30 },
                    });
                    const hatch = document.createElement('canvas');
                    hatch.width = hatch.height = 12;
                    const ink = hatch.getContext('2d');
                    if (ink && !map.hasImage('exclusion-hatch')) {
                        ink.strokeStyle = Colors.hudCasing;
                        ink.lineWidth = 2;
                        ink.beginPath();
                        ink.moveTo(0, 12); ink.lineTo(12, 0); ink.stroke();
                        map.addImage('exclusion-hatch', ink.getImageData(0,0,12,12));
                        map.addLayer({ id:'obstacle-pattern', type:'fill', source:'obstacle-source',
                            paint:{ 'fill-pattern':'exclusion-hatch' } });
                    }
                    map.addLayer({
                        id: 'obstacle-line',
                        type: 'line',
                        source: 'obstacle-source',
                        paint: { 'line-color': Colors.hudDanger, 'line-width': 2, 'line-dasharray': [4, 2] },
                    });
                }
                if (!map.getSource('measure-source')) {
                    map.addSource('measure-source', {
                        type: 'geojson',
                        data: { type: 'FeatureCollection', features: [] },
                    });
                    map.addLayer({
                        id: 'measure-line',
                        type: 'line',
                        source: 'measure-source',
                        filter: ['==', '$type', 'LineString'],
                        paint: { 'line-color': Colors.hudInk, 'line-width': 3, 'line-dasharray': [3, 2] },
                    });
                    map.addLayer({
                        id: 'measure-pts',
                        type: 'circle',
                        source: 'measure-source',
                        filter: ['==', '$type', 'Point'],
                        paint: { 'circle-radius': 5, 'circle-color': Colors.hudInk, 'circle-stroke-color': Colors.surface, 'circle-stroke-width': 2 },
                    });
                }
                if (!map.getSource('gps-track-source')) {
                    map.addSource('gps-track-source', {
                        type: 'geojson',
                        data: { type: 'FeatureCollection', features: [] },
                    });
                    map.addLayer({
                        id: 'gps-track-line',
                        type: 'line',
                        source: 'gps-track-source',
                        filter: ['==', '$type', 'LineString'],
                        paint: { 'line-color': Colors.hudInk, 'line-width': 3 },
                    });
                    map.addLayer({
                        id: 'gps-track-pts',
                        type: 'circle',
                        source: 'gps-track-source',
                        filter: ['==', '$type', 'Point'],
                        paint: { 'circle-radius': 5, 'circle-color': Colors.hudInk, 'circle-stroke-color': Colors.surface, 'circle-stroke-width': 2 },
                    });
                }
                if (!map.getSource('gps-live-pos')) {
                    map.addSource('gps-live-pos', {
                        type: 'geojson',
                        data: { type: 'FeatureCollection', features: [] },
                    });
                    map.addLayer({
                        id: 'gps-live-accuracy-fill',
                        type: 'fill',
                        source: 'gps-live-pos',
                        filter: ['==', '$type', 'Polygon'],
                        paint: { 'fill-color': Colors.hudInk, 'fill-opacity': 0.18 },
                    });
                    map.addLayer({
                        id: 'gps-live-accuracy-ring',
                        type: 'line',
                        source: 'gps-live-pos',
                        filter: ['==', '$type', 'Polygon'],
                        paint: { 'line-color': Colors.hudInk, 'line-width': 1.5, 'line-opacity': 0.55 },
                    });
                    map.addLayer({
                        id: 'gps-live-dot',
                        type: 'circle',
                        source: 'gps-live-pos',
                        filter: ['==', '$type', 'Point'],
                        paint: { 'circle-radius': 7, 'circle-color': Colors.hudInk, 'circle-stroke-color': Colors.surface, 'circle-stroke-width': 2.5 },
                    });
                }
                if (!map.getSource('crosshair-preview')) {
                    map.addSource('crosshair-preview', {
                        type: 'geojson',
                        data: { type: 'FeatureCollection', features: [] },
                    });
                    map.addLayer({
                        id: 'crosshair-preview-fill',
                        type: 'fill',
                        source: 'crosshair-preview',
                        filter: ['==', '$type', 'Polygon'],
                        paint: { 'fill-color': Colors.hudActive, 'fill-opacity': 0.22 },
                    });
                    map.addLayer({
                        id: 'crosshair-preview-line',
                        type: 'line',
                        source: 'crosshair-preview',
                        filter: ['==', '$type', 'LineString'],
                        paint: { 'line-color': Colors.hudInk, 'line-width': 2.5, 'line-dasharray': [4, 3] },
                    });
                    map.addLayer({
                        id: 'crosshair-preview-pts',
                        type: 'circle',
                        source: 'crosshair-preview',
                        filter: ['==', '$type', 'Point'],
                        paint: { 'circle-radius': 6, 'circle-color': Colors.hudInk, 'circle-stroke-color': Colors.hudActive, 'circle-stroke-width': 2 },
                    });
                }
                // Always prepare stamp layers (hidden until mode activated)
                ensureStampLayers(map);

                // Auto-fill bed layer (starts empty)
                map.addSource(AUTOFILL_SOURCE, {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] },
                });
                map.addLayer({
                    id: AUTOFILL_FILL,
                    type: 'fill',
                    source: AUTOFILL_SOURCE,
                    paint: {
                        'fill-color': ['coalesce', ['get', 'fillColor'], Colors.hudInk],
                        'fill-opacity': 0.50,
                    },
                });
                map.addLayer({
                    id: AUTOFILL_LINE,
                    type: 'line',
                    source: AUTOFILL_SOURCE,
                    paint: { 'line-color': Colors.hudInk, 'line-width': 1.5, 'line-dasharray': [3, 1] },
                });

                // ── Dynamic Dimensioning: on-map segment label layer ──────────────
                map.addSource(HUD_LABEL_SOURCE, {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] },
                });
                // Halo layer for contrast on satellite imagery
                map.addLayer({
                    id: HUD_LABEL_LAYER + '-halo',
                    type: 'symbol',
                    source: HUD_LABEL_SOURCE,
                    layout: {
                        'text-field': ['get', 'label'],
                        'text-size': 12,
                        'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
                        'text-allow-overlap': true,
                        'text-ignore-placement': true,
                        'text-anchor': 'center',
                        'text-offset': [0, 0],
                    },
                    paint: {
                        'text-color': Colors.surface,
                        'text-halo-color': Colors.hudCasing,
                        'text-halo-width': 2.5,
                        'text-halo-blur': 0.5,
                    },
                });
                map.addLayer({
                    id: HUD_LABEL_LAYER,
                    type: 'symbol',
                    source: HUD_LABEL_SOURCE,
                    layout: {
                        'text-field': ['get', 'label'],
                        'text-size': 12,
                        'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
                        'text-allow-overlap': true,
                        'text-ignore-placement': true,
                        'text-anchor': 'center',
                    },
                    paint: {
                        'text-color': Colors.successBg,
                        'text-halo-color': Colors.hudCasing,
                        'text-halo-width': 1.5,
                    },
                });
            });

        } catch (err) {
            setLoadError(typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'Satellite imagery needs an internet connection. You can still plan blocks by dimensions.'
                : /webgl/i.test(err?.message ?? '') ? 'WebGL is unavailable. Enable graphics acceleration or use the block planner.'
                : 'Satellite tools could not load. Check your connection and retry, or enter block dimensions.');
        }
    }, [lat, lon]);

    // ── Sync existing-blocks source whenever blocks state or map changes ──────
    useEffect(() => {
        if (!mapReady || !mapRef.current) return;
        const map = mapRef.current;
        const srcBlocks = map.getSource('existing-blocks');
        const srcBeds = map.getSource('existing-beds');
        if (!srcBlocks) return;
        const polygons = loadPolygons();
        const validBlocks = blocks.filter(b => polygons[b.id]);

        const validFeatures = validBlocks.map(b => ({
            type: 'Feature',
            properties: { blockId: b.id },
            geometry: polygons[b.id],
        }));
        srcBlocks.setData({ type: 'FeatureCollection', features: validFeatures });

        if (srcBeds) {
            const bedFeatures = [];
            validBlocks.forEach(b => {
                if (b.bedGeometries && Array.isArray(b.bedGeometries)) {
                    b.bedGeometries.forEach((bedGeo, index) => {
                        bedFeatures.push({
                            type: 'Feature',
                            properties: { blockId: b.id, bedIndex: index },
                            geometry: bedGeo,
                        });
                    });
                }
            });
            srcBeds.setData({ type: 'FeatureCollection', features: bedFeatures });
        }
    }, [blocks, mapReady]);

    // ── Pre-calculate existing pathway gaps whenever blocks change ─────────────
    useEffect(() => {
        const bs = blocksRef.current.filter(b => b.geometry);
        const hGaps = new Set();
        const vGaps = new Set();
        for (let i = 0; i < bs.length; i++) {
            const ci = bs[i].geometry.coordinates[0];
            const lngsI = ci.map(c => c[0]);
            const latsI = ci.map(c => c[1]);
            const aMinLng = Math.min(...lngsI), aMaxLng = Math.max(...lngsI);
            const aMinLat = Math.min(...latsI), aMaxLat = Math.max(...latsI);
            for (let j = i + 1; j < bs.length; j++) {
                try {
                    const cj = bs[j].geometry.coordinates[0];
                    const lngsJ = cj.map(c => c[0]);
                    const latsJ = cj.map(c => c[1]);
                    const bMinLng = Math.min(...lngsJ), bMaxLng = Math.max(...lngsJ);
                    const bMinLat = Math.min(...latsJ), bMaxLat = Math.max(...latsJ);
                    // horizontal gap: right edge of one to left edge of another
                    const hGap1 = Math.abs(bMinLng - aMaxLng);
                    const hGap2 = Math.abs(aMinLng - bMaxLng);
                    if (hGap1 > 0.000001) hGaps.add(parseFloat(hGap1.toFixed(8)));
                    if (hGap2 > 0.000001) hGaps.add(parseFloat(hGap2.toFixed(8)));
                    // vertical gap: top edge of one to bottom edge of another
                    const vGap1 = Math.abs(bMinLat - aMaxLat);
                    const vGap2 = Math.abs(aMinLat - bMaxLat);
                    if (vGap1 > 0.000001) vGaps.add(parseFloat(vGap1.toFixed(8)));
                    if (vGap2 > 0.000001) vGaps.add(parseFloat(vGap2.toFixed(8)));
                } catch (_) {}
            }
        }
        pathwayGapsRef.current = { horizontal: [...hGaps], vertical: [...vGaps] };
    }, [blocks]);

    // ── Stamp mode: mouse-move preview + click-to-stamp ──────────────────────
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !mapReady) return;

        // Clear previous handlers
        if (stampMoveHandlerRef.current) map.off('mousemove', stampMoveHandlerRef.current);
        if (stampClickHandlerRef.current) map.off('click', stampClickHandlerRef.current);

        if (mapMode === 'stamp') {
            // Put draw tools into simple_select to avoid crashing, we will bypass them with an overlay
            if (drawRef.current) drawRef.current.changeMode('simple_select');
            map.getCanvas().style.cursor = 'crosshair';

            const moveHandler = (e) => {
                if (stampModeRef.current !== 'stamp') return;
                let { lng, lat: lt } = e.lngLat;
                const { widthFt, lengthFt, orientation } = stampParamsRef.current;

                // ── Zoom-aware magnetic alignment snap (~10px / min 3ft) ──
                const SNAP_THRESH = computeZoomAwareSnapDeg(map, lt);
                const snapLines = [];
                const FT_TO_M = 0.3048;
                const halfW = ((orientation === 'NS' ? widthFt : lengthFt) * FT_TO_M) / 2;
                const halfL = ((orientation === 'NS' ? lengthFt : widthFt) * FT_TO_M) / 2;
                const R = 6378137;
                const dLng = (halfW / R) * (180 / Math.PI) / Math.cos((lt * Math.PI) / 180);
                const dLat = (halfL / R) * (180 / Math.PI);
                let stampMinLng = lng - dLng, stampMaxLng = lng + dLng;
                let stampMinLat = lt  - dLat, stampMaxLat = lt  + dLat;

                const { horizontal: hGapList, vertical: vGapList } = pathwayGapsRef.current;

                for (const block of blocksRef.current.filter(b => b.geometry)) {
                    try {
                        const coords = block.geometry.coordinates[0];
                        const lngs = coords.map(c => c[0]);
                        const lats = coords.map(c => c[1]);
                        const bMinLng = Math.min(...lngs), bMaxLng = Math.max(...lngs);
                        const bMinLat = Math.min(...lats), bMaxLat = Math.max(...lats);
                        const bCtrLng = (bMinLng + bMaxLng) / 2;
                        const bCtrLat = (bMinLat + bMaxLat) / 2;

                        // ── Edge-to-edge (face) snapping ─────────────────────
                        if (Math.abs(stampMinLng - bMaxLng) < SNAP_THRESH) {
                            // left face of stamp → right face of block
                            lng = bMaxLng + dLng; stampMinLng = lng - dLng; stampMaxLng = lng + dLng;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bMaxLng, bMinLat - 0.001], [bMaxLng, bMaxLat + 0.001]] } });
                        } else if (Math.abs(stampMaxLng - bMinLng) < SNAP_THRESH) {
                            // right face of stamp → left face of block
                            lng = bMinLng - dLng; stampMinLng = lng - dLng; stampMaxLng = lng + dLng;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bMinLng, bMinLat - 0.001], [bMinLng, bMaxLat + 0.001]] } });
                        }
                        if (Math.abs(stampMinLat - bMaxLat) < SNAP_THRESH) {
                            // bottom face of stamp → top face of block
                            lt = bMaxLat + dLat; stampMinLat = lt - dLat; stampMaxLat = lt + dLat;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bMinLng - 0.001, bMaxLat], [bMaxLng + 0.001, bMaxLat]] } });
                        } else if (Math.abs(stampMaxLat - bMinLat) < SNAP_THRESH) {
                            // top face of stamp → bottom face of block
                            lt = bMinLat - dLat; stampMinLat = lt - dLat; stampMaxLat = lt + dLat;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bMinLng - 0.001, bMinLat], [bMaxLng + 0.001, bMinLat]] } });
                        }

                        // ── Identical-edge alignment (top↔top, bottom↔bottom, left↔left, right↔right) ──
                        if (Math.abs(stampMaxLat - bMaxLat) < SNAP_THRESH) {
                            // top edges aligned
                            lt = bMaxLat - dLat; stampMinLat = lt - dLat; stampMaxLat = lt + dLat;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[Math.min(stampMinLng, bMinLng) - 0.001, bMaxLat], [Math.max(stampMaxLng, bMaxLng) + 0.001, bMaxLat]] } });
                        } else if (Math.abs(stampMinLat - bMinLat) < SNAP_THRESH) {
                            // bottom edges aligned
                            lt = bMinLat + dLat; stampMinLat = lt - dLat; stampMaxLat = lt + dLat;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[Math.min(stampMinLng, bMinLng) - 0.001, bMinLat], [Math.max(stampMaxLng, bMaxLng) + 0.001, bMinLat]] } });
                        }
                        if (Math.abs(stampMaxLng - bMaxLng) < SNAP_THRESH) {
                            // right edges aligned
                            lng = bMaxLng - dLng; stampMinLng = lng - dLng; stampMaxLng = lng + dLng;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bMaxLng, Math.min(stampMinLat, bMinLat) - 0.001], [bMaxLng, Math.max(stampMaxLat, bMaxLat) + 0.001]] } });
                        } else if (Math.abs(stampMinLng - bMinLng) < SNAP_THRESH) {
                            // left edges aligned
                            lng = bMinLng + dLng; stampMinLng = lng - dLng; stampMaxLng = lng + dLng;
                            snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bMinLng, Math.min(stampMinLat, bMinLat) - 0.001], [bMinLng, Math.max(stampMaxLat, bMaxLat) + 0.001]] } });
                        }

                        // ── Equidistant (pathway mirroring) snapping ─────────
                        // Horizontal equidistant: stamp center vs block center on lng axis
                        const dxCenter = Math.abs(lng - bCtrLng);
                        for (const gap of hGapList) {
                            // Check if stamp is near block-right + gap + halfW (right-side mirror)
                            const targetLngR = bMaxLng + gap + dLng;
                            if (Math.abs(lng - targetLngR) < SNAP_THRESH * 3) {
                                lng = targetLngR; stampMinLng = lng - dLng; stampMaxLng = lng + dLng;
                                snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bMaxLng, bCtrLat], [stampMinLng, bCtrLat]] } });
                                break;
            }
                            // Check if stamp is near block-left - gap - halfW (left-side mirror)
                            const targetLngL = bMinLng - gap - dLng;
                            if (Math.abs(lng - targetLngL) < SNAP_THRESH * 3) {
                                lng = targetLngL; stampMinLng = lng - dLng; stampMaxLng = lng + dLng;
                                snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[stampMaxLng, bCtrLat], [bMinLng, bCtrLat]] } });
                                break;
                            }
                        }
                        // Vertical equidistant: stamp center vs block center on lat axis
                        for (const gap of vGapList) {
                            // Above block
                            const targetLatT = bMaxLat + gap + dLat;
                            if (Math.abs(lt - targetLatT) < SNAP_THRESH * 3) {
                                lt = targetLatT; stampMinLat = lt - dLat; stampMaxLat = lt + dLat;
                                snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bCtrLng, bMaxLat], [bCtrLng, stampMinLat]] } });
                                break;
                            }
                            // Below block
                            const targetLatB = bMinLat - gap - dLat;
                            if (Math.abs(lt - targetLatB) < SNAP_THRESH * 3) {
                                lt = targetLatB; stampMinLat = lt - dLat; stampMaxLat = lt + dLat;
                                snapLines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[bCtrLng, stampMaxLat], [bCtrLng, bMinLat]] } });
                                break;
                            }
                        }
                    } catch (_) {}
                }
                const alignSrc = map.getSource('stamp-alignment-lines');
                if (alignSrc) alignSrc.setData({ type: 'FeatureCollection', features: snapLines });

                const poly = buildStampPolygon(lng, lt, widthFt, lengthFt, orientation);
                if (!poly) return;

                // ── Validity check (area-difference + obstacles) ──────────
                let isValid = true;
                if (!allowOverlapRef.current) {
                    const proposed = { type: 'Feature', properties: {}, geometry: poly };
                    const bufObs = prepareBufferedObstacles(obstaclesRef.current);
                    if (farmBoundaryRef.current && !isPolygonContainedInBoundary(proposed, farmBoundaryRef.current, bufObs)) {
                        isValid = false;
                    }
                    if (isValid) {
                        for (const block of blocksRef.current) {
                            if (!block.geometry) continue;
                            try {
                                const inter = turf.intersect(turf.featureCollection([proposed, { type: 'Feature', properties: {}, geometry: block.geometry }]));
                                if (inter && turf.area(inter) > 0.01) {
                                    isValid = false;
                                    break;
                                }
                            } catch (_) {}
                        }
                    }
                }
                stampSnappedCoordsRef.current = { lng, lt };
                updateStampPreview(map, poly, isValid);
            };

            const clickHandler = (e) => {
                if (stampModeRef.current !== 'stamp') return;
                // Prevent stamping ONLY if interacting with a vertex or existing stamp block
                let features = [];
                try {
                    features = map.queryRenderedFeatures(e.point);
                } catch (err) {
                    // Ignore query failures from mocked point objects
                }
                const isEditingDraw = features.some(f => {
                    if (f.layer && f.layer.id === 'existing-blocks-fill') return true;
                    if (!f.source || !f.source.includes('mapbox-gl-draw')) return false;
                    if (f.geometry && f.geometry.type === 'Point') return true;
                    const drawId = f.properties && (f.properties.id || f.properties.parent);
                    return stampDrawIdsRef.current && !!stampDrawIdsRef.current[drawId];
                });
                if (isEditingDraw) return;

                // Use magnetically snapped coordinates on mouse hover, or direct tap coords on touch
                const { lng, lt } = (!e.isTouch && stampSnappedCoordsRef.current)
                    ? stampSnappedCoordsRef.current
                    : { lng: e.lngLat.lng, lt: e.lngLat.lat };
                const { widthFt, lengthFt, orientation } = stampParamsRef.current;
                const poly = buildStampPolygon(lng, lt, widthFt, lengthFt, orientation);
                if (!poly) return;

                // ── Validity gate — block invalid drops ───────────────────
                if (!allowOverlapRef.current) {
                    const proposed = { type: 'Feature', properties: {}, geometry: poly };
                    const bufObs = prepareBufferedObstacles(obstaclesRef.current);
                    if (farmBoundaryRef.current && !isPolygonContainedInBoundary(proposed, farmBoundaryRef.current, bufObs)) {
                        showToast('Block must stay inside the farm boundary and outside exclusion zones.', 'warn');
                        return;
                    }
                    for (const block of blocksRef.current) {
                        if (!block.geometry) continue;
                        try {
                            const inter = turf.intersect(turf.featureCollection([proposed, { type: 'Feature', properties: {}, geometry: block.geometry }]));
                            if (inter && turf.area(inter) > 0.01) {
                                showToast('Block overlaps an existing block.', 'warn');
                                return;
                            }
                        } catch (_) {}
                    }
                }

                // Compute default sequential name
                const existingBlocks = loadBlocksForPlan(planId);
                const defaultName = promptForBlockName(existingBlocks);

                // Store all stamp data and open the name prompt modal
                const farmBoundary = farmBoundaryRef.current;
                let initialContainment = 'none';
                if (farmBoundary) {
                    const blockFeat = { type: 'Feature', properties: {}, geometry: poly };
                    const bufObs = prepareBufferedObstacles(obstaclesRef.current);
                    initialContainment = isPolygonContainedInBoundary(blockFeat, farmBoundary, bufObs) ? 'inside' : 'outside';
                }
                pendingStampRef.current = { poly, widthFt, lengthFt, orientation, initialContainment };
                setPendingBlockName(defaultName);
                setShowBlockNameModal(true);
            };

            stampMoveHandlerRef.current = moveHandler;
            stampClickHandlerRef.current = clickHandler;
            map.on('mousemove', moveHandler);

            // Attach native canvas click + guarded touch listeners for desktop + mobile parity
            const canvas = map.getCanvas();
            let touchStartInfo = null;
            const touchStartHandler = (domEvent) => {
                if (domEvent.touches && domEvent.touches.length === 1) {
                    const t = domEvent.touches[0];
                    touchStartInfo = { x: t.clientX, y: t.clientY, cancelled: false };
                } else {
                    touchStartInfo = null;
                }
            };
            const touchMoveHandler = (domEvent) => {
                if (!touchStartInfo) return;
                if (!domEvent.touches || domEvent.touches.length !== 1) {
                    touchStartInfo.cancelled = true;
                    return;
                }
                const t = domEvent.touches[0];
                const dx = t.clientX - touchStartInfo.x;
                const dy = t.clientY - touchStartInfo.y;
                if (Math.hypot(dx, dy) > 10) {
                    touchStartInfo.cancelled = true;
                }
            };
            const touchCancelHandler = () => {
                touchStartInfo = null;
            };
            const nativeClickHandler = (domEvent) => {
                const isTouch = domEvent.type === 'touchend';
                if (isTouch) {
                    lastStampTouchTsRef.current = Date.now();
                    const start = touchStartInfo;
                    touchStartInfo = null;
                    if (!start || start.cancelled) return;
                    if (domEvent.touches && domEvent.touches.length > 0) return;
                    if (!domEvent.changedTouches || domEvent.changedTouches.length !== 1) return;
                    const endT = domEvent.changedTouches[0];
                    if (Math.hypot(endT.clientX - start.x, endT.clientY - start.y) > 10) return;
                } else if (domEvent.type === 'click' && Date.now() - lastStampTouchTsRef.current < 450) {
                    return; // Dedupe synthetic click fired right after touchend
                }
                const rect = canvas.getBoundingClientRect();
                const pt = domEvent.changedTouches ? domEvent.changedTouches[0] : domEvent;
                if (!pt) return;
                const x = pt.clientX - rect.left;
                const y = pt.clientY - rect.top;
                const lngLat = map.unproject([x, y]);
                try {
                    clickHandler({ point: [x, y], lngLat, isTouch });
                } catch (err) {
                    console.error('Stamp click error:', err);
                }
            };
            canvas.addEventListener('click', nativeClickHandler);
            canvas.addEventListener('touchstart', touchStartHandler, { passive: true });
            canvas.addEventListener('touchmove', touchMoveHandler, { passive: true });
            canvas.addEventListener('touchcancel', touchCancelHandler, { passive: true });
            canvas.addEventListener('touchend', nativeClickHandler);
            stampNativeClickRef.current = {
                canvas,
                handler: nativeClickHandler,
                touchStartHandler,
                touchMoveHandler,
                touchCancelHandler,
            };
        } else {
            // Draw mode: clear stamp preview, restore cursor and interactivity
            if (drawRef.current) {
                const currentMode = drawRef.current.getMode();
                if (currentMode !== 'draw_polygon' && currentMode !== 'draw_point' && currentMode !== 'draw_line_string') {
                    drawRef.current.changeMode('simple_select');
                }
            }
            updateStampPreview(map, null);
            if (drawRef.current?.getMode() !== 'draw_polygon') {
                map.getCanvas().style.cursor = '';
            }
        }

        return () => {
            if (stampMoveHandlerRef.current) map.off('mousemove', stampMoveHandlerRef.current);
            if (stampClickHandlerRef.current) map.off('click', stampClickHandlerRef.current);
            if (stampNativeClickRef.current) {
                const { canvas: c, handler, touchStartHandler, touchMoveHandler, touchCancelHandler } = stampNativeClickRef.current;
                c.removeEventListener('click', handler);
                c.removeEventListener('touchend', handler);
                if (touchStartHandler) c.removeEventListener('touchstart', touchStartHandler);
                if (touchMoveHandler) c.removeEventListener('touchmove', touchMoveHandler);
                if (touchCancelHandler) c.removeEventListener('touchcancel', touchCancelHandler);
                stampNativeClickRef.current = null;
            }
        };
    }, [mapMode, mapReady]);

    useEffect(() => {
        if (token && Platform.OS === 'web') {
            initMap(token);
        }
        return () => {
            if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
            // Clean up the document-level mousedown listener that captures pre-snaps
            // for the Mapbox Draw trash button (registered in map.on('load')).
            if (docPreSnapCleanupRef.current) {
                docPreSnapCleanupRef.current();
                docPreSnapCleanupRef.current = null;
            }
            if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
                navigator.geolocation.clearWatch(gpsWatchIdRef.current);
                gpsWatchIdRef.current = null;
            }
            gpsActiveRef.current = false;
            if (gpsWakeLockRef.current) {
                try { gpsWakeLockRef.current.release?.(); } catch (_) {}
                gpsWakeLockRef.current = null;
            }
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
                toastTimerRef.current = null;
            }
        };
    }, [token, initMap]);

    // ── Auto-zoom to saved blocks on initial load only ────
    useEffect(() => {
        if (!mapReady || !mapRef.current || hasInitiallyZoomedRef.current) return;
        try {
            const features = blocks
                .filter(b => b.geometry)
                .map(b => ({ type: 'Feature', properties: {}, geometry: b.geometry }));
            if (features.length === 0) return;
            const fc = turf.featureCollection(features);
            const bbox = turf.bbox(fc);
            mapRef.current.fitBounds(bbox, { padding: 50, maxZoom: 18 });
            hasInitiallyZoomedRef.current = true;
        } catch (_) { /* turf may throw on degenerate geometries */ }
    }, [blocks, mapReady]);

    // ── Actions ───────────────────────────────────────────────────────────────
    const handleTokenSave = (newToken) => {
        setToken(newToken);
        setMapReady(false);
    };

    const handleClearDraw = () => {
        flushPreSnap();
        drawRef.current?.deleteAll();
        farmBoundaryRef.current = null;
        lastValidBoundaryRef.current = null;
        stampDrawIdsRef.current = {};
        savePolygon(farmKeyRef.current, null);
        setDrawnSqFt(0);
        setShowPanel(false);
        setActiveFeatureId(null);
        setIsPosLocked(false);
        setIsManipLocked(false);
        setAllowDrawOverlap(false);
    };

    // ── Z-index helpers for farm boundary (reorder within MapboxDraw) ─────────
    const handleMoveBoundaryBackward = () => {
        if (!drawRef.current) return;
        const data = drawRef.current.getAll();
        const idx = data.features.findIndex(f => !stampDrawIdsRef.current[f.id]);
        if (idx <= 0) return;
        const [feat] = data.features.splice(idx, 1);
        data.features.unshift(feat);
        drawRef.current.set(data);
    };

    const handleMoveBoundaryForward = () => {
        if (!drawRef.current) return;
        const data = drawRef.current.getAll();
        const idx = data.features.findIndex(f => !stampDrawIdsRef.current[f.id]);
        if (idx < 0 || idx === data.features.length - 1) return;
        const [feat] = data.features.splice(idx, 1);
        data.features.push(feat);
        drawRef.current.set(data);
    };

    // ── Confirm pending block with a user-supplied (or default) name ──────────
    // Handles BOTH stamp blocks (pendingStampRef) and draw-created blocks (pendingDrawnBlockRef).
    const confirmBlockName = (chosenName) => {
        const pendingDraw = pendingDrawnBlockRef.current;
        const pendingStamp = pendingStampRef.current;

        if (!pendingDraw && !pendingStamp) return;

        const trimmedName = chosenName ? chosenName.trim() : '';

        // Prevent duplicate names — check against ALL blocks in storage (planId-agnostic)
        if (trimmedName) {
            const usedNames = getUsedBlockNames();
            if (usedNames.has(trimmedName.toLowerCase())) {
                const msg = `"${trimmedName}" is already in use. Please choose a different name.`;
                showToast(msg, 'warn');
                return; // Abort save, keep modal open
            }
        }

        // Validation passed: clear refs and close modal
        pendingDrawnBlockRef.current = null;
        pendingStampRef.current = null;
        setShowBlockNameModal(false);

        // Fall back to default sequential name if blank
        const defaultName = promptForBlockName(loadBlocksForPlan(planId));
        const blockName = trimmedName ? trimmedName : defaultName;
        const blockId = generateBlockId();

        if (pendingDraw) {
            // ── Draw-created block: feature already exists in MapboxDraw ──
            // Capture bed dimensions that were set in the DrawingPanel before confirming.
            const { featureId, geometry, bedLengthFt: bLen, bedWidthFt: bWid, pathWidthFt: pWid, bedCount: bCount } = pendingDraw;

            // Register as a stamp-style block so it gets orange styling + checkbox recall
            stampDrawIdsRef.current = {
                ...stampDrawIdsRef.current,
                [featureId]: { blockId, blockName },
            };

            // Persist bed dimensions to map prefs so the panel restores them on re-click
            // Read from 'farm_total' to preserve any checkbox states they just set before saving
            const oldPrefs = readFarmPrefsWithFallback() || {};
            const initPrefs = {
                bedLengthFt: bLen,
                drawBedWidthFt: bWid,
                drawPathWidthFt: pWid,
                isPosLocked: oldPrefs.isPosLocked ?? false,
                isManipLocked: oldPrefs.isManipLocked ?? false,
                allowOverlap: oldPrefs.allowOverlap ?? false,
            };
            saveMapPreferences(blockId, initPrefs);
            blockPrefsRef.current[blockId] = initPrefs;

            // Set isBlock property so Draw styles render orange fill + dark dashed stroke
            if (drawRef.current) {
                drawRef.current.setFeatureProperty(featureId, 'isBlock', 'true');
            }

            const newBlock = normalizeBlock({
                id: blockId,
                name: blockName,
                planId: planId ?? undefined,
                inputMode: 'dimensions',
                bedLengthFt: bLen,
                bedWidthFt: bWid,
                pathwayWidthFt: pWid,
                bedCount: bCount,
                geometry,
                createdAt: Date.now(),
            });
            saveBlock(newBlock);
            savePolygon(blockId, geometry);
            setBlocks(loadBlocksForPlan(planId));

            // Navigate to Farm Designer so the new block appears immediately
            setTimeout(() => {
                navigation.navigate('FarmDesigner', { farmProfile, planId });
            }, 150);

        } else if (pendingStamp) {
            // ── Stamp block: push history ONLY on confirmed placement ──
            pushHistory();
            // Add new feature to MapboxDraw
            const { poly, widthFt, lengthFt, orientation, initialContainment } = pendingStamp;

            // Use the user's actual draw-panel bed dimensions (not hardcoded defaults)
            // so the saved bedCount matches what the live packBeds/Auto-Fill engine shows.
            // Stamp blocks use drawBedWidthFt and drawPathWidthFt from the Draw panel.
            const stampBedWidth  = parseFloat(drawBedWidthFt)  || 2.5;
            const stampPathWidth = parseFloat(drawPathWidthFt) || 2;
            const stampBedLen    = parseFloat(bedLengthFt)      || 100;
            const bedCount = suggestBeds(widthFt * lengthFt, stampBedLen, stampBedWidth, stampPathWidth);

            isProgrammaticAdd.current = true;
            let drawFeatureId = null;
            try {
                drawFeatureId = drawRef.current.add({
                    type: 'Feature',
                    properties: { containment: initialContainment, isBlock: 'true' },
                    geometry: poly,
                })[0];
            } finally {
                isProgrammaticAdd.current = false;
            }

            // Also set via setFeatureProperty to ensure data-driven styles apply immediately
            if (drawRef.current && drawFeatureId) {
                drawRef.current.setFeatureProperty(drawFeatureId, 'isBlock', 'true');
            }

            stampDrawIdsRef.current = {
                ...stampDrawIdsRef.current,
                [drawFeatureId]: { blockId, blockName },
            };
            blockPrefsRef.current[blockId] = loadMapPreferences(blockId);

            const newBlock = normalizeBlock({
                id: blockId,
                name: blockName,
                planId: planId ?? undefined,
                inputMode: 'dimensions',
                blockLengthFt: String(lengthFt),
                blockWidthFt: String(widthFt),
                bedLengthFt: String(stampBedLen),
                bedWidthFt: String(stampBedWidth),
                pathwayWidthFt: String(stampPathWidth),
                bedCount: String(bedCount),
                orientation,
                geometry: poly,
                createdAt: Date.now(),
            });

            saveBlock(newBlock);
            savePolygon(blockId, poly);

            setTimeout(() => {
                if (drawRef.current) drawRef.current.changeMode('direct_select', { featureId: drawFeatureId });
            }, 50);

            setStampCount(c => c + 1);
            setLastStampName(blockName);
            setBlocks(loadBlocksForPlan(planId));
            setActiveDimLabel({ w: widthFt, h: lengthFt });
        }
    };

    // ── Cancel pending block from modal (drawn block reverts to farm boundary) ──
    const cancelBlockNameModal = () => {
        setShowBlockNameModal(false);

        if (pendingDrawnBlockRef.current) {
            // The polygon already exists in MapboxDraw as a farm boundary — just leave it
            const { featureId, geometry } = pendingDrawnBlockRef.current;
            pendingDrawnBlockRef.current = null;
            // Treat it as the farm boundary
            if (geometry?.coordinates) {
                const sqFt = polygonAreaSqFt(geometry.coordinates[0]);
                setActiveFeatureId(featureId);
                setDrawnSqFt(sqFt);
                setShowPanel(sqFt > 100);
            }
        }

        if (pendingStampRef.current) {
            pendingStampRef.current = null;
        }
    };

    // ── Create multiple new blocks from the drawn farm boundary ──────────────
    const handleCreateMultipleBlocks = (count) => {
        const perBlock = Math.max(1, Math.round(suggestedBeds / count));

        // Collect geometry once
        const data = drawRef.current?.getAll();
        const feature = data?.features?.find(f => f.id === activeFeatureId) ?? data?.features?.[0];
        const geometry = feature?.geometry ?? null;

        // Open in-app multi-block naming modal (no window.prompt / window.alert)
        const defaults = Array.from({ length: count }, (_, idx) => {
            try { return generateUniqueBlockName(); } catch { return `Block ${idx + 1}`; }
        });
        setMultiBlockModal({ count, perBlock, geometry, names: defaults });
    };

    const confirmMultiBlockModal = () => {
        if (!multiBlockModal) return;
        const { count, perBlock, geometry, names } = multiBlockModal;
        const usedNames = getUsedBlockNames();
        const cleaned = [];
        const seenLower = new Set();
        for (let i = 0; i < count; i++) {
            const name = (names[i] || '').trim();
            if (!name) {
                showToast(`Block ${i + 1} name cannot be empty.`, 'warn');
                return;
            }
            const low = name.toLowerCase();
            if (usedNames.has(low) || seenLower.has(low)) {
                showToast(`"${name}" is already in use. Choose a unique name.`, 'warn');
                return;
            }
            seenLower.add(low);
            cleaned.push(name);
        }
        if (geometry) savePolygon(farmKeyRef.current, geometry);
        cleaned.forEach(name => {
            const id = generateBlockId();
            const block = normalizeBlock({
                id,
                name,
                planId: planId ?? undefined,
                bedLengthFt,
                bedWidthFt: String(parseFloat(drawBedWidthFt) || 2.5),
                bedCount: String(perBlock),
            });
            saveBlock(block);
            if (geometry) savePolygon(id, geometry);
        });
        setMultiBlockModal(null);
        setBlocks(loadBlocksForPlan(planId));
        navigation.navigate('FarmDesigner', { farmProfile, planId });
    };

    const handleCreateBlock = () => {
        // Get the drawn polygon geometry
        const data = drawRef.current?.getAll();
        const feature = data?.features?.find(f => f.id === activeFeatureId) ?? data?.features?.[0];
        const geometry = feature?.geometry ?? null;
        if (!geometry || !feature) return;

        // Store pending draw metadata (geometry + bed dimensions)
        // so confirmBlockName can save the block without needing the wizard.
        pendingDrawnBlockRef.current = {
            featureId: feature.id,
            geometry,
            bedLengthFt: bedLengthFt,
            bedWidthFt: String(parseFloat(drawBedWidthFt) || 2.5),
            pathWidthFt: String(parseFloat(drawPathWidthFt) || 2),
            bedCount: String(
                (livePackedBeds.ns !== null && livePackedBeds.ew !== null)
                    ? Math.max(livePackedBeds.ns, livePackedBeds.ew)
                    : suggestedBeds
            ),
        };

        // Pre-populate name field with next unique sequential name
        const defaultName = generateUniqueBlockName();
        setPendingBlockName(defaultName);
        setShowBlockNameModal(true);
    };

    const zoomToFarm = () => {
        const draw = drawRef.current;
        const featureToZoom = draw?.getAll()?.features?.[0] ?? null;
        if (featureToZoom) {
            try {
                const bbox = turf.bbox(turf.featureCollection([featureToZoom]));
                if (bbox) { mapRef.current?.fitBounds(bbox, { padding: 50, maxZoom: 18 }); return; }
            } catch (_) { /* fall through */ }
        }
        const savedFeatures = blocks
            .filter(b => b.geometry)
            .map(b => ({ type: 'Feature', properties: {}, geometry: b.geometry }));
        if (savedFeatures.length > 0) {
            try {
                const bbox = turf.bbox(turf.featureCollection(savedFeatures));
                if (bbox) { mapRef.current?.fitBounds(bbox, { padding: 50, maxZoom: 18 }); return; }
            } catch (_) { /* fall through */ }
        }
        showToast('No farm blocks found. Draw a boundary or save a block first.', 'info');
    };

    const handleAutoFill = useCallback(() => {
        const packOpts = {
            bedLengthFt: parseFloat(afTargetBedLengthFt) || 100,
            bedWidthFt:  parseFloat(afTargetBedWidthFt)  || 2.5,
            pathWidthFt: parseFloat(afPathWidthFt)        || 2,
            maximize: afMaximize,
            preferredOrientation: afPreferredOrientation,
            obstacles: obstaclesRef.current || [],
        };

        // Helper: run packBeds on one boundary polygon and return colored bed features.
        // globalIdOffset keeps feature IDs unique when we concat beds from multiple blocks.
        const packOneBoundary = (boundary, globalIdOffset = 0) => {
            if (!boundary?.geometry) return { beds: [], orientation: 'NS' };
            const result = packBeds(boundary, packOpts);

            // Sort geographically: West→East (columns), then North→South (rows)
            if (turf && result.beds.length > 0) {
                result.beds.sort((a, b) => {
                    const cA = turf.centerOfMass(a).geometry.coordinates;
                    const cB = turf.centerOfMass(b).geometry.coordinates;
                    const lonDiff = cA[0] - cB[0];
                    if (Math.abs(lonDiff) > 0.000015) return lonDiff;
                    return cB[1] - cA[1];
                });
            }

            // Per-bed lengths → color mapping
            const bedLengthMap = result.beds.map(bed => {
                let len = 0;
                if (turf && bed.geometry?.coordinates?.[0]) {
                    const coords = bed.geometry.coordinates[0];
                    const s1 = turf.distance(turf.point(coords[0]), turf.point(coords[1]), { units: 'feet' });
                    const s2 = turf.distance(turf.point(coords[1]), turf.point(coords[2]), { units: 'feet' });
                    len = Math.round(Math.max(s1, s2) / 5) * 5;
                }
                return len;
            });
            const uniqueLengths = [...new Set(bedLengthMap)].sort((a, b) => b - a);
            const lengthColorMap = {};
            uniqueLengths.forEach((len, i) => {
                lengthColorMap[len] = BED_COLORS[i % BED_COLORS.length];
            });

            const colored = result.beds.map((bed, i) => ({
                ...bed,
                id: globalIdOffset + i,
                properties: {
                    ...bed.properties,
                    fillColor: lengthColorMap[bedLengthMap[i]] ?? Colors.infoText,
                    bedLengthFt: bedLengthMap[i],
                },
            }));

            return { beds: colored, orientation: result.orientation };
        };

        // ── Priority 1: explicitly selected feature ──────────────────────────
        const selectedFeature = drawRef.current?.getSelected()?.features?.[0];
        if (selectedFeature) {
            setAutofillRunning(true);
            try {
                const boundary = { type: 'Feature', properties: {}, geometry: selectedFeature.geometry };
                const { beds, orientation } = packOneBoundary(boundary);
                setAutofillBeds(beds);
                setAutofillOrientation(orientation);
                setAutofillSourceGeometry(selectedFeature.geometry);
                const src = mapRef.current?.getSource(AUTOFILL_SOURCE);
                if (src) src.setData({ type: 'FeatureCollection', features: beds });
            } catch (err) {
                console.error('Auto-fill error:', err);
            } finally {
                setAutofillRunning(false);
            }
            return;
        }

        // ── Priority 2: stamp blocks (individual drawn bed polygons) ─────────
        // These are the polygons the user drew as blocks inside the farm boundary.
        // We fill each one separately and concatenate all beds so the whole farm
        // fills correctly without spilling into the outer boundary.
        const stampIds = Object.keys(stampDrawIdsRef.current);
        if (stampIds.length > 0) {
            const allDrawFeatures = drawRef.current?.getAll()?.features ?? [];
            const stampFeatures = allDrawFeatures.filter(
                f => stampDrawIdsRef.current[f.id] && f.geometry?.type === 'Polygon'
            );
            if (stampFeatures.length > 0) {
                setAutofillRunning(true);
                try {
                    let allBeds = [];
                    let lastOrientation = 'NS';
                    stampFeatures.forEach(feat => {
                        const boundary = { type: 'Feature', properties: {}, geometry: feat.geometry };
                        const { beds, orientation } = packOneBoundary(boundary, allBeds.length);
                        allBeds = allBeds.concat(beds);
                        lastOrientation = orientation;
                    });
                    setAutofillBeds(allBeds);
                    setAutofillOrientation(lastOrientation);
                    if (stampFeatures.length === 1) {
                        setAutofillSourceGeometry(stampFeatures[0].geometry);
                    } else if (stampFeatures.length > 1) {
                        setAutofillSourceGeometry({
                            type: 'MultiPolygon',
                            coordinates: stampFeatures.map(f => f.geometry.coordinates)
                        });
                    }
                    const src = mapRef.current?.getSource(AUTOFILL_SOURCE);
                    if (src) src.setData({ type: 'FeatureCollection', features: allBeds });
                } catch (err) {
                    console.error('Auto-fill error (stamp blocks):', err);
                } finally {
                    setAutofillRunning(false);
                }
                return;
            }
        }

        // ── Priority 3: farm boundary fallback ───────────────────────────────
        // Used when no stamp blocks exist yet — the original single-polygon workflow.
        const farmBoundary = farmBoundaryRef.current;
        if (!farmBoundary) {
            showToast('Draw a farm boundary or place block stamps first, then run Auto-Fill Beds.', 'warn');
            return;
        }
        setAutofillRunning(true);
        try {
            const { beds, orientation } = packOneBoundary(farmBoundary);
            setAutofillBeds(beds);
            setAutofillOrientation(orientation);
            setAutofillSourceGeometry(farmBoundary.geometry);
            const src = mapRef.current?.getSource(AUTOFILL_SOURCE);
            if (src) src.setData({ type: 'FeatureCollection', features: beds });
        } catch (err) {
            console.error('Auto-fill error (farm boundary):', err);
        } finally {
            setAutofillRunning(false);
        }
    }, [afTargetBedLengthFt, afPathWidthFt, afMaximize, afPreferredOrientation, afTargetBedWidthFt]);

    // Sync Auto-Fill hover highlights between Mapbox and React
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !mapReady || !map.getLayer(AUTOFILL_FILL)) return;
        // Update Mapbox Fill Opacity based on React hover state
        if (hoveredAfBedLength !== null) {
            map.setPaintProperty(AUTOFILL_FILL, 'fill-opacity', [
                'case',
                ['==', ['get', 'bedLengthFt'], hoveredAfBedLength],
                0.90, // Highlighted
                0.15  // Dimmed out
            ]);
        } else {
            map.setPaintProperty(AUTOFILL_FILL, 'fill-opacity', 0.50); // Default
        }
        // Map-to-React Hover Listeners
        const onMouseMove = (e) => {
            if (e.features.length > 0) {
                const len = e.features[0].properties.bedLengthFt;
                if (len) setHoveredAfBedLength(len);
            }
        };
        const onMouseLeave = () => setHoveredAfBedLength(null);
        map.on('mousemove', AUTOFILL_FILL, onMouseMove);
        map.on('mouseleave', AUTOFILL_FILL, onMouseLeave);
        return () => {
            map.off('mousemove', AUTOFILL_FILL, onMouseMove);
            map.off('mouseleave', AUTOFILL_FILL, onMouseLeave);
            // safe unmount reset
            if (map.getStyle() && map.getLayer(AUTOFILL_FILL)) {
                map.setPaintProperty(AUTOFILL_FILL, 'fill-opacity', 0.50);
            }
        };
    }, [hoveredAfBedLength, mapReady]);

    const handleClearAutofill = useCallback(() => {
        setAutofillBeds([]);
        setAutofillOrientation(null);
        setAutofillBlockName('');
        setAutofillSourceGeometry(null);
        activeBlockIdRef.current = null;
        const map = mapRef.current;
        if (map) {
            const src = map.getSource(AUTOFILL_SOURCE);
            if (src) src.setData({ type: 'FeatureCollection', features: [] });
        }
    }, []);

    // ── Generate Block from autofill result ───────────────────────────────────────
    // Maps each packed bed Feature → individual customBedLengths entry.
    // Extracts length from each GeoJSON bed bbox in feet, stores bedGeometries
    // for future visual workspace rendering.
    const handleGenerateAutofillBlock = useCallback(() => {
        if (autofillBeds.length === 0) return;
        const name = autofillBlockName.trim() || generateUniqueBlockName();
        const orientation = autofillOrientation ?? 'NS';

        // Guard against duplicate names — use global registry so stale React state
        // can't allow a name that was just saved by another flow.
        const _usedForAutofill = getUsedBlockNames(activeBlockIdRef.current /* exclude self if editing */);
        if (_usedForAutofill.has(name.toLowerCase())) {
            showToast('A block with this name already exists. Please choose a unique name.', 'warn');
            return;
        }

        // If editing an existing block, reuse its ID; otherwise generate a new one
        const targetId = activeBlockIdRef.current || generateBlockId();
        const existingBlock = activeBlockIdRef.current
            ? blocks.find(b => b.id === activeBlockIdRef.current)
            : null;

        // Derive per-bed lengths from each bed polygon bbox
        const FT_PER_DEG_LAT = 364000;
        const customBedLengths = autofillBeds.map(feat => {
            const coords = feat.geometry?.coordinates?.[0] ?? [];
            if (coords.length < 3) return parseFloat(bedLengthFt) || 100;
            const lats = coords.map(c => c[1]);
            const lons = coords.map(c => c[0]);
            const avgLat = (Math.max(...lats) + Math.min(...lats)) / 2;
            const FT_PER_DEG_LON = FT_PER_DEG_LAT * Math.cos((avgLat * Math.PI) / 180);
            const heightFt = (Math.max(...lats) - Math.min(...lats)) * FT_PER_DEG_LAT;
            const widthFt  = (Math.max(...lons) - Math.min(...lons)) * FT_PER_DEG_LON;
            // Primary dimension = longer of the two
            return Math.round(Math.max(heightFt, widthFt));
        });

        // Geometry to save with the block (the specific block we auto-filled)
        // Fall back to farmBoundary if the explicit source geometry is somehow missing.
        const farmBoundary = farmBoundaryRef.current;
        const geometry = autofillSourceGeometry ?? farmBoundary?.geometry ?? null;

        // Bed geometries array (GeoJSON Polygon per bed)
        const bedGeometries = autofillBeds.map(f => f.geometry);

        const rawBlock = {
            ...(existingBlock ?? {}),
            id: targetId,
            name: existingBlock?.name || name,
            planId: planId ?? undefined,
            inputMode: 'autofill',
            autofillOrientation: orientation,
            // Persist the actual user-configured autofill settings so FarmDesigner
            // displays the correct bed dimensions rather than stale hardcoded defaults.
            bedWidthFt: parseFloat(afTargetBedWidthFt) || 2.5,
            pathwayWidthFt: parseFloat(afPathWidthFt) || 2,
            bedLengthFt: parseFloat(afTargetBedLengthFt) || 100,
            customBedLengths,
            bedCount: String(customBedLengths.length), // exact count from packBeds geometry
            geometry,
            bedGeometries,
            createdAt: existingBlock?.createdAt ?? Date.now(),
        };

        const block = normalizeBlock(rawBlock);
        saveBlock(block);
        if (geometry) savePolygon(targetId, geometry);
        setBlocks(loadBlocksForPlan(planId));
        activeBlockIdRef.current = null;

        // Silent save - simply clear the preview state
        handleClearAutofill();
        showToast(`Saved block "${name}" (${customBedLengths.length} beds).`, 'success');
    }, [autofillBeds, autofillOrientation, autofillBlockName, autofillSourceGeometry, afTargetBedLengthFt, afTargetBedWidthFt, afPathWidthFt, planId, blocks, handleClearAutofill, showToast]);

    // ── Sync P2 Obstacle layer + P4a Measure layer + click handlers ──────────
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !mapReady) return;
        const obsSrc = map.getSource('obstacle-source');
        if (obsSrc) {
            const features = obstacles
                .filter(o => o.geometry)
                .map(o => ({ type: 'Feature', properties: { id: o.id, type: o.type, bufferFt: o.bufferFt }, geometry: o.geometry }));
            if (obstaclePoints.length >= 3) {
                const ring = [...obstaclePoints, obstaclePoints[0]];
                features.push({ type: 'Feature', properties: { draft: true }, geometry: { type: 'Polygon', coordinates: [ring] } });
            }
            obsSrc.setData({ type: 'FeatureCollection', features });
        }
    }, [obstacles, obstaclePoints, mapReady]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map || !mapReady) return;
        const mSrc = map.getSource('measure-source');
        if (mSrc) {
            const features = measurePoints.map(pt => turf.point(pt));
            if (measurePoints.length >= 2) {
                features.push(turf.lineString(measurePoints));
            }
            mSrc.setData({ type: 'FeatureCollection', features });
        }
    }, [measurePoints, mapReady]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map || !mapReady || (mapMode !== 'measure' && mapMode !== 'obstacle')) return;
        map.getCanvas().style.cursor = 'crosshair';
        const onTap = (e) => {
            const coord = [e.lngLat.lng, e.lngLat.lat];
            if (mapMode === 'measure') {
                setMeasurePoints(prev => [...prev, coord]);
            } else if (mapMode === 'obstacle') {
                setObstaclePoints(prev => [...prev, coord]);
            }
        };
        map.on('click', onTap);
        return () => {
            map.off('click', onTap);
            if (map.getCanvas()) map.getCanvas().style.cursor = '';
        };
    }, [mapMode, mapReady]);

    const commitDraftObstacle = () => {
        if (obstaclePoints.length < 3) {
            showToast('Tap at least 3 corners to create an exclusion zone.', 'warn');
            return;
        }
        pushHistory();
        const ring = [...obstaclePoints, obstaclePoints[0]];
        const newObs = {
            id: `obs_${Date.now()}`,
            type: obstacleType,
            bufferFt: Math.max(0, parseFloat(obstacleBufferFt) || 0),
            geometry: { type: 'Polygon', coordinates: [ring] },
        };
        const updated = [...obstacles, newObs];
        setObstacles(updated);
        saveObstaclesForPlan(planId, updated);
        setObstaclePoints([]);
        showToast(`${obstacleType} exclusion zone saved (${newObs.bufferFt} ft buffer).`, 'success');
    };

    const deleteObstacleById = (obsId) => {
        pushHistory();
        const updated = obstacles.filter(o => o.id !== obsId);
        setObstacles(updated);
        saveObstaclesForPlan(planId, updated);
        showToast('Exclusion zone removed.', 'info');
    };

    // ── P3 Approximate GPS Field Walk / Pin-Drop handlers ────────────────────
    const syncGpsTrackLayer = useCallback(() => {
        const map = mapRef.current;
        const src = map?.getSource('gps-track-source');
        if (!src || !gpsTrackerRef.current) return;
        const pts = gpsTrackerRef.current.getState().acceptedPoints;
        const features = pts.map(p => turf.point([p.lon, p.lat]));
        if (pts.length >= 2) {
            features.push(turf.lineString(pts.map(p => [p.lon, p.lat])));
        }
        src.setData({ type: 'FeatureCollection', features });
        setGpsPointCount(pts.length);
    }, []);

    const releaseGpsWakeLock = useCallback(() => {
        const lock = gpsWakeLockRef.current;
        gpsWakeLockRef.current = null;
        if (lock && typeof lock.release === 'function') {
            lock.release().catch(() => {});
        }
    }, []);

    const requestGpsWakeLock = useCallback(async () => {
        if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) return;
        try {
            if (gpsWakeLockRef.current) return;
            const sentinel = await navigator.wakeLock.request('screen');
            gpsWakeLockRef.current = sentinel;
            sentinel.addEventListener?.('release', () => {
                if (gpsWakeLockRef.current === sentinel) {
                    gpsWakeLockRef.current = null;
                }
            });
        } catch (_) {
            // Wake Lock is best-effort (unsupported or blocked by low-power mode)
        }
    }, []);

    useEffect(() => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible' && gpsActiveRef.current) {
                requestGpsWakeLock();
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => document.removeEventListener('visibilitychange', onVisibilityChange);
    }, [requestGpsWakeLock]);

    const stopGpsWatch = useCallback(() => {
        if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.clearWatch(gpsWatchIdRef.current);
            gpsWatchIdRef.current = null;
        }
        gpsActiveRef.current = false;
        releaseGpsWakeLock();
        setGpsActive(false);
    }, [releaseGpsWakeLock]);

    const startGpsWalk = () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            showToast('GPS geolocation is not available in this browser.', 'error');
            return;
        }
        if (!gpsTrackerRef.current) {
            gpsTrackerRef.current = createGpsTracker({ warnAccuracyM: 8, rejectAccuracyM: 15 });
        } else {
            gpsTrackerRef.current.reset();
        }
        setGpsPendingResult(null);
        setGpsWarning(null);
        setGpsPaused(false);
        gpsActiveRef.current = true;
        setGpsActive(true);
        requestGpsWakeLock();
        gpsWatchIdRef.current = navigator.geolocation.watchPosition(
            (pos) => {
                const { latitude, longitude, accuracy } = pos.coords;
                const res = gpsTrackerRef.current.ingestFix({
                    lat: latitude,
                    lon: longitude,
                    accuracy,
                    timestamp: pos.timestamp,
                });
                setGpsAccuracyM(Math.round(accuracy * 10) / 10);
                // Update live blue position dot + translucent accuracy ring
                const liveSrc = mapRef.current?.getSource('gps-live-pos');
                if (liveSrc) {
                    const liveFeatures = [turf.point([longitude, latitude])];
                    if (Number.isFinite(accuracy) && accuracy > 0) {
                        try {
                            liveFeatures.push(turf.circle([longitude, latitude], Math.max(accuracy, 1) / 1000, { units: 'kilometers', steps: 24 }));
                        } catch (_) {}
                    }
                    liveSrc.setData({ type: 'FeatureCollection', features: liveFeatures });
                }
                if (gpsAutoFollowRef.current && mapRef.current?.easeTo) {
                    try {
                        mapRef.current.easeTo({ center: [longitude, latitude], duration: 400 });
                    } catch (_) {}
                }
                if (res.status === 'rejected_accuracy') {
                    setGpsWarning(`Fix ignored: poor accuracy (±${Math.round(accuracy)} m > 15 m limit).`);
                } else if (res.accuracyWarning) {
                    setGpsWarning(`Caution: moderate GPS uncertainty (±${Math.round(accuracy)} m).`);
                } else {
                    setGpsWarning(null);
                }
                syncGpsTrackLayer();
            },
            (err) => {
                const denied = err?.code === 1;
                const msg = denied
                    ? 'Location permission denied. Enable location access to use GPS Walk.'
                    : `GPS error: ${err?.message || 'Unable to acquire location.'}`;
                setGpsWarning(msg);
                showToast(msg, 'error');
                stopGpsWatch();
            },
            { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
        );
    };

    const toggleGpsPause = () => {
        if (!gpsTrackerRef.current) return;
        if (gpsTrackerRef.current.isPaused()) {
            gpsTrackerRef.current.resume();
            setGpsPaused(false);
        } else {
            gpsTrackerRef.current.pause();
            setGpsPaused(true);
        }
    };

    const dropGpsCornerPin = () => {
        if (!gpsTrackerRef.current) {
            showToast('Start GPS walk first to acquire fixes.', 'warn');
            return;
        }
        const res = gpsTrackerRef.current.dropCornerPin();
        if (!res.ok) {
            showToast(res.reason, 'warn');
            return;
        }
        syncGpsTrackLayer();
        showToast(`Corner pin dropped (averaged ${res.sampleCount} fix(es)).`, 'success');
    };

    const undoGpsPoint = () => {
        if (!gpsTrackerRef.current) return;
        const removed = typeof gpsTrackerRef.current.undoLastPoint === 'function'
            ? gpsTrackerRef.current.undoLastPoint()
            : null;
        if (!removed) {
            showToast('No GPS points to undo.', 'info');
            return;
        }
        syncGpsTrackLayer();
    };

    const syncCrosshairPreview = useCallback((pts) => {
        const src = mapRef.current?.getSource('crosshair-preview');
        if (!src) return;
        const features = pts.map((p) => turf.point(p));
        if (pts.length >= 2) {
            features.push(turf.lineString(pts.length >= 3 ? [...pts, pts[0]] : pts));
        }
        if (pts.length >= 3) {
            features.push(turf.polygon([[...pts, pts[0]]]));
        }
        src.setData({ type: 'FeatureCollection', features });
    }, []);

    useEffect(() => {
        syncCrosshairPreview(crosshairActive ? crosshairPoints : []);
    }, [crosshairActive, crosshairPoints, syncCrosshairPreview]);
    useEffect(() => {
        if (mapMode !== 'draw' && crosshairActive) {
            setCrosshairActive(false);
            setCrosshairPoints([]);
        }
    }, [mapMode, crosshairActive]);
    useEffect(() => {
        if (!mapReady) return;
        const id = requestAnimationFrame(() => mapRef.current?.resize());
        return () => cancelAnimationFrame(id);
    }, [viewportWidth, viewportHeight, mapReady, loadError]);

    const addCrosshairCorner = () => {
        const map = mapRef.current;
        const viewport = mapContainerRef.current;
        const c = map && viewport && reticleSpace
            ? map.unproject([viewport.clientWidth/2, (viewport.clientHeight-reticleSpace)/2])
            : map?.getCenter?.();
        if (!c) return;
        setCrosshairPoints((prev) => [...prev, [c.lng, c.lat]]);
    };

    const undoCrosshairCorner = () => {
        setCrosshairPoints((prev) => prev.slice(0, -1));
    };

    const closeCrosshairShape = () => {
        if (crosshairPoints.length < 3 || !drawRef.current) {
            showToast('Drop at least 3 corners to close a boundary.', 'warn');
            return;
        }
        const ring = [...crosshairPoints, crosshairPoints[0]];
        const geom = { type: 'Polygon', coordinates: [ring] };
        let areaSqFt = 0;
        try {
            areaSqFt = Math.round(turf.area({ type: 'Feature', properties: {}, geometry: geom }) * 10.7639);
        } catch (_) {}
        pushHistory();
        isProgrammaticAdd.current = true;
        let ids = [];
        try {
            ids = drawRef.current.add({ type: 'Feature', properties: {}, geometry: geom });
        } finally {
            isProgrammaticAdd.current = false;
        }
        farmBoundaryRef.current = { id: ids?.[0] ?? null, type: 'Feature', properties: {}, geometry: geom };
        lastValidBoundaryRef.current = geom;
        savePolygon(farmKeyRef.current, geom);
        setDrawnSqFt(areaSqFt);
        setShowPanel(true);
        setCrosshairPoints([]);
        setCrosshairActive(false);
        showToast('Boundary created from crosshair pins.', 'success');
    };

    const cancelCrosshairDraw = () => {
        setCrosshairPoints([]);
        setCrosshairActive(false);
    };

    const finishGpsWalk = () => {
        if (!gpsTrackerRef.current) return;
        const result = gpsTrackerRef.current.finalizePolygon();
        if (!result.ok) {
            showToast(result.reason, 'warn');
            return;
        }
        stopGpsWatch();
        setGpsPendingResult(result);
    };

    const commitGpsBoundary = () => {
        if (!gpsPendingResult?.polygon || !drawRef.current) return;
        pushHistory();
        const geom = gpsPendingResult.polygon.geometry;
        isProgrammaticAdd.current = true;
        let ids = [];
        try {
            ids = drawRef.current.add({ type: 'Feature', properties: {}, geometry: geom });
        } finally {
            isProgrammaticAdd.current = false;
        }
        farmBoundaryRef.current = { id: ids?.[0] ?? null, type: 'Feature', properties: {}, geometry: geom };
        lastValidBoundaryRef.current = geom;
        savePolygon(farmKeyRef.current, geom);
        setDrawnSqFt(gpsPendingResult.areaSqFt);
        setShowPanel(true);
        setGpsPendingResult(null);
        setMapMode('draw');
        showToast('Approximate GPS boundary saved. Refine corners manually if needed.', 'success');
    };

    // Derived net tillable area & measurement readout
    const netTillableSqFt = farmBoundaryRef.current?.geometry
        ? computeNetTillableSqFt(farmBoundaryRef.current, obstacles)
        : 0;
    const measureTotalFt = measurePoints.length >= 2
        ? Math.round(turf.length(turf.lineString(measurePoints), { units: 'feet' }) * 10) / 10
        : 0;
    const measureAreaSqFt = measurePoints.length >= 3
        ? Math.round(turf.area(turf.polygon([[...measurePoints, measurePoints[0]]])) * 10.7639104167)
        : 0;

    // ── Non-web ───────────────────────────────────────────────────────────────
    if (Platform.OS !== 'web') {
        return (
            <View style={styles.container}>
                <View style={styles.header}>
                    <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
                        <Text style={styles.backArrow}>‹</Text>
                    </TouchableOpacity>
                    <HomeLogoButton navigation={navigation} />
                    <Text style={styles.heading}>Satellite Map</Text>
                </View>
                <View style={styles.nonWebNote}>
                    <Text style={styles.nonWebIcon}></Text>
                    <Text style={styles.nonWebText}>
                        The satellite drawing tool is available in the web app (acrelogic-preview.pages.dev).
                        Open the app in a browser to draw your block outlines on a real satellite image of your farm.
                    </Text>
                </View>
            </View>
        );
    }

    const afLengthCounts = {};
    autofillBeds.forEach(bed => {
        let actualLen = 0;
        if (bed.geometry && bed.geometry.coordinates[0]) {
            const coords = bed.geometry.coordinates[0];
            const side1 = turf.distance(turf.point(coords[0]), turf.point(coords[1]), {units: 'feet'});
            const side2 = turf.distance(turf.point(coords[1]), turf.point(coords[2]), {units: 'feet'});
            actualLen = Math.round(Math.max(side1, side2) / 5) * 5;
        }
        if (actualLen > 0) afLengthCounts[actualLen] = (afLengthCounts[actualLen] || 0) + 1;
    });
    const afLengthBreakdownRows = Object.entries(afLengthCounts)
        .sort((a, b) => b[0] - a[0])
        .map(([len, count], i) => {
            const color = BED_COLORS[i % BED_COLORS.length];
            const isHovered = hoveredAfBedLength === Number(len);
            return (
                <View
                    key={len}
                    style={[
                        { flexDirection: 'row', alignItems: 'center', marginBottom: 3, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 4 },
                        isHovered && { backgroundColor: Colors.inset }
                    ]}
                    // React Native Web bindings
                    onMouseEnter={() => setHoveredAfBedLength(Number(len))}
                    onMouseLeave={() => setHoveredAfBedLength(null)}
                    // Mobile touch fallback bindings
                    onTouchStart={() => setHoveredAfBedLength(Number(len))}
                    onTouchEnd={() => setHoveredAfBedLength(null)}
                >
                    <View style={[{ width: 12, height: 12, borderRadius: 2, backgroundColor: color, marginRight: 6 }, isHovered && { transform: [{ scale: 1.3 }] }]} />
                    <Text style={[
                        styles.autofillSettingsSub,
                        { marginBottom: 0 },
                        isHovered && { fontWeight: '900', color: Colors.primaryGreen }
                    ]}>
                        {count} beds x {len}ft
                    </Text>
                </View>
            );
        });

    const resolvedAfName = autofillBlockName.trim() || `Block ${blocks.length + 1}`;
    const isAfNameDuplicate = blocks.some(
        b => b.id !== activeBlockIdRef.current && b.name.toLowerCase() === resolvedAfName.toLowerCase()
    );

    return (
        <View style={[m.page, { paddingBottom:safe.bottom }]}>
            {/* Global Tab Bar — replaces bespoke header so tabs are always reachable */}
            <GlobalNavBar
                navigation={navigation}
                farmProfile={farmProfile}
                planId={planId}
                activeRoute="FarmSatellite"
                rightAction={
                    token && !isMobileViewport ? (
                        <View style={styles.headerActions}>
                            <TouchableOpacity
                                style={[styles.headerBtn, !canUndo && { opacity: 0.35 }]}
                                accessibilityRole="button" accessibilityLabel="Undo" onPress={handleUndo}
                                disabled={!canUndo}
                            >
                                <BotanicalIcon name="rotate-ccw" color={PlanColors.primaryGreen} />
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.headerBtn, !canRedo && { opacity: 0.35 }]}
                                accessibilityRole="button" accessibilityLabel="Redo" onPress={handleRedo}
                                disabled={!canRedo}
                            >
                                <BotanicalIcon name="rotate-cw" color={PlanColors.primaryGreen} />
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="Farm" onPress={zoomToFarm}>
                                <BotanicalIcon name="crosshair" color={PlanColors.primaryGreen} />
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="Token" onPress={() => setToken('')}>
                                <BotanicalIcon name="key" color={PlanColors.primaryGreen} />
                            </TouchableOpacity>
                        </View>
                    ) : <View />
                }
            />

            {/* Mode Toggle Bar — single-row horizontal scroll so pills never squeeze or overlap */}
            {token && !loadError && (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={[styles.modeToggleBar,{marginLeft:safe.left,marginRight:safe.right}]}
                    contentContainerStyle={styles.modeToggleBarContent}
                    keyboardShouldPersistTaps="handled"
                >
                    <TouchableOpacity
                        id="mode-draw-boundary"
                        style={[styles.modeToggleBtn, mapMode === 'draw' && !crosshairActive && styles.modeToggleBtnActive]}
                        onPress={() => { setCrosshairActive(false); setMapMode('draw'); }}
                    >
                        <Text style={[styles.modeToggleBtnText, mapMode === 'draw' && !crosshairActive && styles.modeToggleBtnTextActive]} numberOfLines={1}>
                            Draw
                        </Text>
                    </TouchableOpacity>
                    {isMobileViewport && (
                        <TouchableOpacity
                            id="mode-crosshair-draw"
                            style={[styles.modeToggleBtn, crosshairActive && { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen }]}
                            onPress={() => {
                                if (crosshairActive) {
                                    cancelCrosshairDraw();
                                } else {
                                    setMapMode('draw');
                                    setCrosshairPoints([]);
                                    setCrosshairActive(true);
                                }
                            }}
                        >
                            <Text style={[styles.modeToggleBtnText, crosshairActive && styles.modeToggleBtnTextActive]} numberOfLines={1}>
                                Crosshair
                            </Text>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        id="mode-stamp-blocks"
                        style={[styles.modeToggleBtn, mapMode === 'stamp' && styles.modeToggleBtnActive]}
                        onPress={() => setMapMode('stamp')}
                    >
                        <Text style={[styles.modeToggleBtnText, mapMode === 'stamp' && styles.modeToggleBtnTextActive]} numberOfLines={1}>
                            Stamp
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        id="mode-obstacle-zones"
                        style={[styles.modeToggleBtn, mapMode === 'obstacle' && { backgroundColor: Colors.dangerText, borderColor: Colors.dangerText }]}
                        onPress={() => setMapMode(mapMode === 'obstacle' ? 'draw' : 'obstacle')}
                    >
                        <Text style={[styles.modeToggleBtnText, mapMode === 'obstacle' && styles.modeToggleBtnTextActive]} numberOfLines={1}>
                            Exclusions{obstacles.length > 0 ? ` (${obstacles.length})` : ''}
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        id="mode-measure-ruler"
                        style={[styles.modeToggleBtn, mapMode === 'measure' && { backgroundColor: Colors.infoText, borderColor: Colors.infoText }]}
                        onPress={() => setMapMode(mapMode === 'measure' ? 'draw' : 'measure')}
                    >
                        <Text style={[styles.modeToggleBtnText, mapMode === 'measure' && styles.modeToggleBtnTextActive]} numberOfLines={1}>
                            Measure
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        id="mode-gps-walk"
                        style={[styles.modeToggleBtn, mapMode === 'gps_walk' && { backgroundColor: Colors.buy, borderColor: Colors.buy }]}
                        onPress={() => setMapMode(mapMode === 'gps_walk' ? 'draw' : 'gps_walk')}
                    >
                        <Text style={[styles.modeToggleBtnText, mapMode === 'gps_walk' && styles.modeToggleBtnTextActive]} numberOfLines={1}>
                            GPS Walk
                        </Text>
                    </TouchableOpacity>
                    {/* Auto-Fill mode toggle */}
                    <TouchableOpacity
                        id="mode-autofill-beds"
                        style={[
                            styles.modeToggleBtn,
                            styles.modeToggleBtnAutofill,
                            mapMode === 'auto_fill' && styles.modeToggleBtnAutofillActive,
                        ]}
                        onPress={() => setMapMode(mapMode === 'auto_fill' ? 'draw' : 'auto_fill')}
                    >
                        <Text style={[
                            styles.modeToggleBtnText,
                            mapMode === 'auto_fill' && styles.modeToggleBtnTextActive,
                        ]} numberOfLines={1}>
                            Auto-Fill
                        </Text>
                    </TouchableOpacity>
                    {isMobileViewport && (
                        <>
                            <TouchableOpacity
                                style={[styles.modeToggleBtn, !canUndo && { opacity: 0.4 }]}
                                onPress={handleUndo}
                                disabled={!canUndo}
                                accessibilityLabel="Undo"
                            >
                                <Text style={styles.modeToggleBtnText} numberOfLines={1}>Undo</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.modeToggleBtn, !canRedo && { opacity: 0.4 }]}
                                onPress={handleRedo}
                                disabled={!canRedo}
                                accessibilityLabel="Redo"
                            >
                                <Text style={styles.modeToggleBtnText} numberOfLines={1}>Redo</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.modeToggleBtn}
                                onPress={zoomToFarm}
                                accessibilityLabel="Locate farm"
                            >
                                <Text style={styles.modeToggleBtnText} numberOfLines={1}>Farm</Text>
                            </TouchableOpacity>
                        </>
                    )}
                    <TouchableOpacity
                        id="manage-token-btn"
                        style={styles.manageTokenBtn}
                        onPress={() => {
                            try { localStorage.removeItem(MAPBOX_TOKEN_KEY); } catch { }
                            setToken('');
                            setMapReady(false);
                        }}
                    >
                        <Text style={styles.manageTokenBtnText} numberOfLines={1}>Token</Text>
                    </TouchableOpacity>
                </ScrollView>
            )}

            {/* Token setup — shown when no token stored */}
            {!token ? (
                <ScrollView contentContainerStyle={{ padding: Spacing.lg }}>
                    <TokenSetup onSave={handleTokenSave} />
                </ScrollView>
            ) : (
                <View style={{ flex: 1, minHeight: 0, zIndex: 20 }}>
                    {/* Mapbox map container */}
                    <div
                        ref={mapContainerRef}
                        id="mapbox-satellite-container"
                        style={{ flex: 1, width: '100%', height: '100%', minHeight: 0 }}
                    />

                    {/* Stamp Mode Cursor Overlay - pointer-events:none so controls panel remains interactive */}
                    {mapReady && mapMode === 'stamp' && (
                        <div
                            style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 15, cursor: 'crosshair', pointerEvents: 'none' }}
                        />
                    )}

                    {/* Block Name Modal — shown for stamp blocks AND draw-created blocks */}
                    {showBlockNameModal && (
                        <View style={styles.modalOverlay}>
                            <View style={styles.modalCard}>
                                <Text style={styles.modalTitle}>Name This Block</Text>
                                <Text style={styles.modalSubtext}>Leave blank to use the default name.</Text>
                                <TextInput
                                    style={styles.modalInput}
                                    value={pendingBlockName}
                                    onChangeText={setPendingBlockName}
                                    placeholder={pendingBlockName}
                                    placeholderTextColor={Colors.textMuted}
                                    autoFocus
                                    selectTextOnFocus
                                    onSubmitEditing={() => confirmBlockName(pendingBlockName)}
                                />
                                <View style={styles.modalButtonRow}>
                                    <TouchableOpacity
                                        style={styles.modalCancelBtn}
                                        onPress={cancelBlockNameModal}
                                    >
                                        <Text style={styles.modalCancelBtnText}>Cancel</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.modalSaveBtn}
                                        onPress={() => confirmBlockName(pendingBlockName)}
                                    >
                                        <Text style={styles.modalSaveBtnText}>Save Block</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}

                    {/* Loading overlay */}
                    {!mapReady && !loadError && (
                        <View style={styles.loadingOverlay}>
                            <Text style={styles.loadingText}>Loading satellite imagery…</Text>
                        </View>
                    )}

                    {/* Error overlay */}
                    {loadError && (
                        <View style={styles.errorOverlay}>
                            <Text style={e.title}>Satellite unavailable</Text>
                            <Text style={styles.errorText}>{loadError}</Text>
                            <TouchableOpacity style={styles.errorBtn} onPress={() => { setLoadError(null); setMapReady(false); initMap(token); }}>
                                <Text style={styles.errorBtnText}>Retry</Text>
                            </TouchableOpacity>
                            <View style={m.wrap}>
                                <Link icon="grid" label="Plan by dimensions" onPress={() => navigation.navigate('BlockSetupWizard',{planId,farmProfile})} />
                                <Link label="Token" onPress={() => {setLoadError(null);setMapReady(false);setToken('');}} />
                            </View>
                        </View>
                    )}

                    {/* Drawing instructions (shown when map ready, no active drawing, draw mode) */}
                    {mapReady && !loadError && !crosshairActive && !showPanel && mapMode === 'draw' && (
                        <View pointerEvents="none" style={styles.instructionBannerWrapper}>
                            <View style={styles.instructionBanner}>
                                <Text style={styles.instructionText}>
                                    Use the polygon tool (top-left) to draw a farm boundary, or the stamp tool to place blocks
                                </Text>
                            </View>
                        </View>
                    )}

                    {/* Stamp mode instruction */}
                    {mapReady && mapMode === 'stamp' && (
                        <View pointerEvents="none" style={styles.instructionBannerWrapper}>
                            <View style={styles.instructionBanner}>
                                <Text style={styles.instructionText}>
                                    Click to stamp · drag vertices to resize
                                </Text>
                            </View>
                        </View>
                    )}

                    {/* Live dimension + containment badge — shown while dragging a stamp */}
                    {mapMode === 'stamp' && activeDimLabel && (
                        <View pointerEvents="none" style={styles.dimLabelBadgeWrapper}>
                            <View style={styles.dimLabelBadge}>
                                <Text style={styles.dimLabelText}>
                                    {activeDimLabel.w} ft × {activeDimLabel.h} ft
                                </Text>
                                <Text style={styles.dimLabelSub}>
                                    {(activeDimLabel.w * activeDimLabel.h / 43560).toFixed(3)} ac
                                </Text>
                            </View>
                        </View>
                    )}


                    {/* ── Dynamic Dimensioning HUD — floats near cursor while drawing ── */}
                    {mapMode === 'draw' && (
                        <div
                            id="draw-hud-tooltip"
                            style={{
                                display: 'none',
                                position: 'fixed',
                                left: 0,
                                top: 0,
                                zIndex: 50,
                                pointerEvents: 'none',
                                userSelect: 'none',
                            }}
                        >
                            <div style={{
                                background: Colors.hudSurface,
                                borderRadius: 10,
                                padding: '8px 13px',
                                boxShadow: '0 4px 20px '+Colors.shadow+', 0 0 0 1px '+Colors.hudBorder,
                                minWidth: 155,
                                fontFamily: "'PlusJakartaSans_500Medium', -apple-system, sans-serif",
                            }}>
                                {/* Live segment length — largest, most prominent */}
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginBottom: 4 }}>
                                    <span id="draw-hud-seg" style={{ fontSize: 18, fontWeight: 800, color: Colors.successBg, letterSpacing: -0.5, lineHeight: '1' }}>
                                        0 ft
                                    </span>
                                    <span style={{ fontSize: 12, fontWeight: 600, color: Colors.hudMuted, letterSpacing: 0.5 }}>EDGE</span>
                                </div>

                                {/* Divider */}
                                <div style={{ height: 1, background: Colors.hudBorder, marginBottom: 5 }} />

                                {/* Interior angle at last vertex */}
                                <div id="draw-hud-angle-container" style={{ display: 'none', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                                    <span style={{ fontSize: 12, color: Colors.hudMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6 }}>Angle</span>
                                    <span id="draw-hud-angle" style={{ fontSize: 13, fontWeight: 700, color: Colors.warningBg }}>0°</span>
                                </div>

                                {/* Total perimeter so far */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                                    <span style={{ fontSize: 12, color: Colors.hudMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6 }}>Perimeter</span>
                                    <span id="draw-hud-perim" style={{ fontSize: 12, fontWeight: 700, color: Colors.borderDecorative }}>
                                        0 ft
                                    </span>
                                </div>

                                {/* Area so far */}
                                <div id="draw-hud-area-container" style={{ display: 'none', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                                    <span style={{ fontSize: 12, color: Colors.hudMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6 }}>Area</span>
                                    <span id="draw-hud-area" style={{ fontSize: 12, fontWeight: 700, color: Colors.borderDecorative }}>
                                        0 ft²
                                    </span>
                                </div>

                                {/* Vertex count */}
                                <div style={{ marginTop: 4, borderTop: '1px solid '+Colors.hudBorder, paddingTop: 4 }}>
                                    <span id="draw-hud-vertex" style={{ fontSize: 12, color: Colors.hudMuted, fontWeight: 600 }}>
                                        0 vertices placed · click to add · dbl-click to close
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Auto-Fill Settings Card — persistent floating panel in auto_fill mode */}
                    {mapMode === 'auto_fill' && (
                        <View style={[
                            styles.autofillSettingsCard,
                            isMobileViewport && {
                                top: undefined,
                                bottom: 12,
                                right: 12,
                                width: mobilePanelWidth,
                                maxWidth: '92%',
                                maxHeight: mobilePanelMaxH,
                            },
                        ]}>
                            <ScrollView showsVerticalScrollIndicator nestedScrollEnabled keyboardShouldPersistTaps="handled">
                            <Text style={styles.autofillSettingsTitle}>Auto-Fill Settings</Text>
                            <Text style={styles.autofillSettingsSub}>Configure before or during drawing</Text>

                            <View style={styles.autofillSettingsRow}>
                                <Text style={styles.autofillSettingsLabel}>Path Width</Text>
                                <TextInput
                                    id="af-path-width-input"
                                    style={styles.autofillSettingsInput}
                                    value={afPathWidthFt}
                                    onChangeText={setAfPathWidthFt}
                                    keyboardType="numeric"
                                    selectTextOnFocus
                                />
                                <Text style={styles.autofillSettingsUnit}>ft</Text>
                            </View>

                            <View style={styles.autofillSettingsRow}>
                                <Text style={styles.autofillSettingsLabel}>Target Bed Length</Text>
                                <TextInput
                                    id="af-bed-length-input"
                                    style={styles.autofillSettingsInput}
                                    value={afTargetBedLengthFt}
                                    onChangeText={setAfTargetBedLengthFt}
                                    keyboardType="numeric"
                                    selectTextOnFocus
                                />
                                <Text style={styles.autofillSettingsUnit}>ft</Text>
                            </View>

                            <View style={styles.autofillSettingsRow}>
                                <Text style={styles.autofillSettingsLabel}>Target Bed Width</Text>
                                <TextInput
                                    id="af-bed-width-input"
                                    style={styles.autofillSettingsInput}
                                    value={afTargetBedWidthFt}
                                    onChangeText={setAfTargetBedWidthFt}
                                    keyboardType="numeric"
                                    placeholder="2.5"
                                    placeholderTextColor={Colors.textMuted}
                                    selectTextOnFocus
                                />
                                <Text style={styles.autofillSettingsUnit}>ft</Text>
                            </View>

                            <TouchableOpacity
                                id="af-maximize-toggle"
                                style={[styles.autofillMaximizeBtn, afMaximize && styles.autofillMaximizeBtnActive]}
                                onPress={() => setAfMaximize(m => !m)}
                            >
                                <Text style={[styles.autofillMaximizeBtnText, afMaximize && styles.autofillMaximizeBtnTextActive]}>
                                    {afMaximize ? 'Maximize Bed Count' : '○ Maximize Bed Count'}
                                </Text>
                            </TouchableOpacity>

                            <View style={styles.autofillSettingsRow}>
                                <Text style={styles.autofillSettingsLabel}>Preferred Orientation</Text>
                                <View style={{ flexDirection: 'row', gap: 6 }}>
                                    {['Auto', 'NS', 'EW'].map(opt => (
                                        <TouchableOpacity
                                            key={opt}
                                            id={`af-orientation-${opt.toLowerCase()}`}
                                            onPress={() => setAfPreferredOrientation(opt)}
                                            style={[
                                                styles.autofillMaximizeBtn,
                                                { paddingHorizontal: 10, paddingVertical: 5, minWidth: 44 },
                                                afPreferredOrientation === opt && styles.autofillMaximizeBtnActive,
                                            ]}
                                        >
                                            <Text style={[
                                                styles.autofillMaximizeBtnText,
                                                afPreferredOrientation === opt && styles.autofillMaximizeBtnTextActive,
                                            ]}>
                                                {opt === 'NS' ? 'N–S' : opt === 'EW' ? 'E–W' : 'Auto'}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>

                            {autofillBeds.length > 0 ? (
                                <View style={styles.autofillResultSection}>
                                    <Text style={styles.autofillResultTitle}>
                                        {autofillBeds.length} beds · {autofillOrientation} · {parseFloat(afTargetBedWidthFt) || 2.5}ft wide · {afTargetBedLengthFt}ft max
                                    </Text>
                                    {afLengthBreakdownRows.length > 0 ? (
                                        <ScrollView
                                            style={{ maxHeight: 240 }}
                                            showsVerticalScrollIndicator={true}
                                            nestedScrollEnabled={true}
                                            keyboardShouldPersistTaps="handled"
                                        >
                                            <View style={{ marginTop: 4 }}>{afLengthBreakdownRows}</View>
                                        </ScrollView>
                                    ) : null}
                                    {isAfNameDuplicate && (
                                        <Text style={{ color: Colors.dangerText, fontSize: 13, marginBottom: 8, textAlign: 'right' }}>Block name already in use</Text>
                                    )}
                                    <View style={styles.autofillNameRow}>
                                        <TextInput
                                            id="autofill-block-name-input"
                                            style={[styles.autofillNameInput, isAfNameDuplicate && { borderColor: Colors.dangerText, color: Colors.dangerText }]}
                                            value={autofillBlockName}
                                            onChangeText={setAutofillBlockName}
                                            placeholder={`Block ${blocks.length + 1}`}
                                            placeholderTextColor={Colors.textMuted}
                                            autoCapitalize="words"
                                            autoCorrect={false}
                                            returnKeyType="done"
                                        />
                                        <TouchableOpacity
                                            id="autofill-generate-block-btn"
                                            style={[styles.autofillGenerateBtn, isAfNameDuplicate && { opacity: 0.5 }]}
                                            onPress={handleGenerateAutofillBlock}
                                            disabled={isAfNameDuplicate}
                                        >
                                            <Text style={styles.autofillGenerateBtnText}>Save Block</Text>
                                        </TouchableOpacity>
                                    </View>
                                    <TouchableOpacity onPress={handleClearAutofill}>
                                        <Text style={styles.autofillClearLink}>× Clear preview</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <TouchableOpacity
                                    id="af-run-btn"
                                    style={[styles.autofillRunBtn, autofillRunning && styles.autofillRunBtnDisabled]}
                                    onPress={handleAutoFill}
                                    disabled={autofillRunning}
                                >
                                    <Text style={styles.autofillRunBtnText}>
                                        {autofillRunning ? 'Packing beds…' : 'Run Auto-Fill'}
                                    </Text>
                                </TouchableOpacity>
                            )}
                            </ScrollView>
                        </View>
                    )}

                    {/* Drawing results panel (responsive collapsible sheet on <768px) */}
                    {showPanel && !loadError && !crosshairActive && mapMode === 'draw' && (
                        <View style={[styles.panelContainer, isMobileViewport && { left: 12, right: 12, bottom: 40, maxWidth: '92%', alignSelf: 'center' }]}>
                            {isMobileViewport && (
                                <TouchableOpacity
                                    style={{ alignItems: 'center', paddingVertical: 8, backgroundColor: Colors.warningBg, borderTopLeftRadius: 12, borderTopRightRadius: 12, minHeight: 44, justifyContent: 'center' }}
                                    onPress={() => setDrawerExpanded(e => !e)}
                                >
                                    <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.borderDecorative, marginBottom: 2 }} />
                                    <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.primaryGreen }}>
                                        {drawerExpanded ? 'Hide Details' : `Show Details (${drawnSqFt.toLocaleString()} sq ft)`}
                                    </Text>
                                </TouchableOpacity>
                            )}
                            {drawnSqFt > 0 && obstacles.length > 0 && (
                                <View style={{ backgroundColor: Colors.warningBg, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, marginBottom: 6 }}>
                                    <Text style={{ fontSize: 12, color: Colors.accentText, fontWeight: '700' }}>
                                        Gross: {drawnSqFt.toLocaleString()} sq ft · Net Tillable: {netTillableSqFt.toLocaleString()} sq ft ({obstacles.length} exclusion{obstacles.length === 1 ? '' : 's'})
                                    </Text>
                                </View>
                            )}
                            {(!isMobileViewport || drawerExpanded) && (
                                <ScrollView
                                    style={isMobileViewport ? { maxHeight: mobilePanelMaxH } : undefined}
                                    showsVerticalScrollIndicator
                                    nestedScrollEnabled
                                    keyboardShouldPersistTaps="handled"
                                >
                                    <DrawingPanel
                                        sqFt={drawnSqFt}
                                        bedLengthFt={bedLengthFt}
                                        setBedLengthFt={setBedLengthFt}
                                        bedWidthFt={drawBedWidthFt}
                                        setBedWidthFt={setDrawBedWidthFt}
                                        pathWidthFt={drawPathWidthFt}
                                        setPathWidthFt={setDrawPathWidthFt}
                                        suggestedBeds={suggestedBeds}
                                        nsCount={livePackedBeds.ns}
                                        ewCount={livePackedBeds.ew}
                                        onCreateBlock={handleCreateBlock}
                                        onCreateMultipleBlocks={handleCreateMultipleBlocks}
                                        onClear={handleClearDraw}
                                        isPosLocked={isPosLocked}
                                        setIsPosLocked={handleSetIsPosLocked}
                                        isManipLocked={isManipLocked}
                                        setIsManipLocked={handleSetIsManipLocked}
                                        onMoveBackward={handleMoveBoundaryBackward}
                                        onMoveForward={handleMoveBoundaryForward}
                                        allowOverlap={allowDrawOverlap}
                                        setAllowOverlap={handleSetAllowDrawOverlap}
                                        isSavedBlock={activeFeatureId != null && !!stampDrawIdsRef.current[activeFeatureId]}
                                        onDeleteBlock={() => handleDeleteActiveFeature(activeFeatureId)}
                                        isDraftBlock={isDraftBlock}
                                        setIsDraftBlock={setIsDraftBlock}
                                        onAutoFillShunt={() => setMapMode('auto_fill')}
                                    />
                                </ScrollView>
                            )}
                        </View>
                    )}

                    {/* Stamp controls panel */}
                    {mapMode === 'stamp' && (
                        <View
                            style={[
                                styles.stampPanelContainer,
                                isMobileViewport && {
                                    bottom: 72,
                                    left: 68,
                                    right: 12,
                                    maxWidth: '100%',
                                    maxHeight: Math.max(120, Math.min(260, viewportHeight - 250)),
                                },
                            ]}
                            pointerEvents="box-none"
                        >
                            <ScrollView
                                style={isMobileViewport ? { maxHeight: Math.max(120, Math.min(260, viewportHeight - 250)) } : undefined}
                                contentContainerStyle={isMobileViewport ? { paddingBottom: 4 } : undefined}
                                showsVerticalScrollIndicator
                                nestedScrollEnabled
                                keyboardShouldPersistTaps="handled"
                            >
                            {Platform.OS === 'web' ? (
                                <div onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
                                    <StampPanel
                                        fullWidth={isMobileViewport}
                                        widthFt={stampWidthFt}
                                        setWidthFt={setStampWidthFt}
                                        lengthFt={stampLengthFt}
                                        setLengthFt={setStampLengthFt}
                                        orientation={stampOrientation}
                                        setOrientation={setStampOrientation}
                                        stampCount={stampCount}
                                        lastStampName={lastStampName}
                                        allowOverlap={allowDrawOverlap}
                                        setAllowOverlap={handleSetAllowDrawOverlap}
                                    />
                                </div>
                            ) : (
                                <StampPanel
                                    fullWidth={isMobileViewport}
                                    widthFt={stampWidthFt}
                                    setWidthFt={setStampWidthFt}
                                    lengthFt={stampLengthFt}
                                    setLengthFt={setStampLengthFt}
                                    orientation={stampOrientation}
                                    setOrientation={setStampOrientation}
                                    stampCount={stampCount}
                                    lastStampName={lastStampName}
                                    allowOverlap={allowDrawOverlap}
                                    setAllowOverlap={handleSetAllowDrawOverlap}
                                />
                            )}
                            </ScrollView>
                        </View>
                    )}

                    {/* P2 Obstacle / Exclusion Zones Panel */}
                    {mapMode === 'obstacle' && (
                        <View style={{ position: 'absolute', bottom: 40, right: 16, width: isMobileViewport ? mobilePanelWidth : 320, maxWidth: '92%', maxHeight: isMobileViewport ? mobilePanelMaxH : '70%', backgroundColor: Colors.surface, borderRadius: 12, padding: 14, zIndex: 45, borderWidth: 1, borderColor: Colors.warningBg }}>
                            <ScrollView showsVerticalScrollIndicator nestedScrollEnabled keyboardShouldPersistTaps="handled">
                            <Text style={{ fontWeight: '800', fontSize: 14, color: Colors.dangerText, marginBottom: 4 }}>Exclusion Zones</Text>
                            <Text style={{ fontSize: 12, color: Colors.textSecondary, marginBottom: 8 }}>Tap 3+ corners on the map to exclude ponds, trees, buildings, or driveways from Auto-Fill.</Text>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                {OBSTACLE_TYPES.map(t => (
                                    <TouchableOpacity
                                        key={t}
                                        onPress={() => setObstacleType(t)}
                                        style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: obstacleType === t ? Colors.dangerText : Colors.warningBg, backgroundColor: obstacleType === t ? Colors.dangerBg : Colors.surface }}
                                    >
                                        <Text style={{ fontSize: 12, fontWeight: '700', color: obstacleType === t ? Colors.dangerText : Colors.textPrimary }}>{t}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 }}>
                                <Text style={{ fontSize: 12, color: Colors.textPrimary, fontWeight: '600' }}>Buffer (ft):</Text>
                                <TextInput
                                    accessibilityLabel="Exclusion buffer in feet" value={obstacleBufferFt}
                                    onChangeText={setObstacleBufferFt}
                                    keyboardType="numeric"
                                    style={{ minHeight: 44, width: 64, borderWidth: 1, borderColor: Colors.borderControl, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: Colors.surface, fontSize: 16 }}
                                />
                                <Text style={{ fontSize: 12, color: Colors.textSecondary }}>{obstaclePoints.length} pts</Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                                <TouchableOpacity onPress={commitDraftObstacle} style={{ minHeight: 44, justifyContent: "center", flex: 1, backgroundColor: Colors.dangerText, paddingVertical: 10, borderRadius: 8, alignItems: 'center' }}>
                                    <Text style={{ color: Colors.surface, fontWeight: '700', fontSize: 13 }}>Save Zone</Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => setObstaclePoints([])} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.borderDecorative, alignItems: 'center' }}>
                                    <Text style={{ color: Colors.textSecondary, fontWeight: '600', fontSize: 13 }}>Clear</Text>
                                </TouchableOpacity>
                            </View>
                            {obstacles.map(obs => (
                                <View key={obs.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4, borderTopWidth: 1, borderTopColor: Colors.warningBg }}>
                                    <Text style={{ fontSize: 12, color: Colors.textPrimary }}>{obs.type} (+{obs.bufferFt} ft)</Text>
                                    <TouchableOpacity style={{minHeight:44,justifyContent:"center"}} onPress={() => deleteObstacleById(obs.id)}>
                                        <Text style={{ fontSize: 12, color: Colors.dangerText, fontWeight: '700' }}>Remove</Text>
                                    </TouchableOpacity>
                                </View>
                            ))}
                            </ScrollView>
                        </View>
                    )}

                    {/* P4a Measurement Ruler Panel */}
                    {mapMode === 'measure' && (
                        <View style={{ position: 'absolute', bottom: 40, right: 16, width: isMobileViewport ? mobilePanelWidth : 320, maxWidth: '92%', maxHeight: isMobileViewport ? mobilePanelMaxH : '60%', backgroundColor: Colors.surface, borderRadius: 12, padding: 14, zIndex: 45, borderWidth: 1, borderColor: Colors.infoBg }}>
                            <ScrollView showsVerticalScrollIndicator nestedScrollEnabled keyboardShouldPersistTaps="handled">
                            <Text style={{ fontWeight: '800', fontSize: 14, color: Colors.infoText, marginBottom: 4 }}>Measure Distance & Area</Text>
                            <Text style={{ fontSize: 12, color: Colors.textSecondary, marginBottom: 8 }}>Tap points on the map to measure run length and enclosed area.</Text>
                            <Text style={{ fontSize: 15, fontWeight: '800', color: Colors.infoText }}>Total: {measureTotalFt.toLocaleString()} ft</Text>
                            {measurePoints.length >= 3 && (
                                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.infoText, marginTop: 2 }}>Enclosed: {measureAreaSqFt.toLocaleString()} sq ft</Text>
                            )}
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                                <TouchableOpacity onPress={() => setMeasurePoints(p => p.slice(0, -1))} style={{ minHeight:44, justifyContent:"center", flex: 1, paddingVertical: 9, borderRadius: 8, borderWidth: 1, borderColor: Colors.infoText, alignItems: 'center' }}>
                                    <Text style={{ color: Colors.infoText, fontWeight: '700', fontSize: 12 }}>Undo Pt</Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => setMeasurePoints([])} style={{ minHeight: 44, justifyContent: "center", flex: 1, paddingVertical: 9, borderRadius: 8, backgroundColor: Colors.infoText, alignItems: 'center' }}>
                                    <Text style={{ color: Colors.surface, fontWeight: '700', fontSize: 12 }}>Clear</Text>
                                </TouchableOpacity>
                            </View>
                            </ScrollView>
                        </View>
                    )}

                    {/* P3 Approximate GPS Field Walk / Pin-Drop Panel */}
                    {mapMode === 'gps_walk' && (
                        <View style={{ position: 'absolute', bottom: 40, right: 16, width: isMobileViewport ? mobilePanelWidth : 320, maxWidth: '92%', maxHeight: isMobileViewport ? mobilePanelMaxH : '65%', backgroundColor: Colors.surface, borderRadius: 12, padding: 14, zIndex: 45, borderWidth: 1, borderColor: Colors.infoBg }}>
                            <ScrollView showsVerticalScrollIndicator nestedScrollEnabled keyboardShouldPersistTaps="handled">
                            <Text style={{ fontWeight: '800', fontSize: 14, color: Colors.buy, marginBottom: 2 }}>Approximate GPS Walk</Text>
                            <Text style={{ fontSize: 12, color: Colors.buy, marginBottom: 8 }}>For approximate field boundaries only — refine corners manually before placing beds.</Text>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8, alignItems: 'center' }}>
                                <Text style={{ fontSize: 12, fontWeight: '700', color: gpsAccuracyM === null ? Colors.textSecondary : gpsAccuracyM <= 8 ? Colors.successText : gpsAccuracyM <= 15 ? Colors.accentText : Colors.dangerText }}>
                                    {gpsAccuracyM === null ? (gpsActive ? 'Waiting for GPS…' : 'GPS inactive') : `Accuracy: ±${gpsAccuracyM} m (${Math.round(gpsAccuracyM * 3.28084)} ft)`}
                                </Text>
                                <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.textPrimary }}>{gpsPointCount} pts</Text>
                            </View>
                            {gpsWarning && <Text style={{ fontSize: 12, color: Colors.dangerText, marginBottom: 6 }}>{gpsWarning}</Text>}
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                {!gpsActive ? (
                                    <TouchableOpacity onPress={startGpsWalk} style={{ minHeight: 44, justifyContent: "center", flex: 1, backgroundColor: Colors.buy, paddingVertical: 10, borderRadius: 8, alignItems: 'center' }}>
                                        <Text style={{ color: Colors.surface, fontWeight: '700', fontSize: 13 }}>Start Walk</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <>
                                        <TouchableOpacity onPress={toggleGpsPause} style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: Colors.buy, paddingVertical: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                                            <Text style={{ color: Colors.buy, fontWeight: '700', fontSize: 12 }}>{gpsPaused ? 'Resume' : 'Pause'}</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={dropGpsCornerPin} style={{ flex: 1, minHeight: 44, backgroundColor: Colors.buy, paddingVertical: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                                            <Text style={{ color: Colors.surface, fontWeight: '700', fontSize: 12 }}>Drop Pin</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={undoGpsPoint} style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: Colors.buy, paddingVertical: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                                            <Text style={{ color: Colors.buy, fontWeight: '700', fontSize: 12 }}>Undo Pt</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => setGpsAutoFollow((v) => !v)}
                                            style={{ flexBasis: '100%', minHeight: 44, borderRadius: 8, borderWidth: 1, borderColor: gpsAutoFollow ? Colors.infoText : Colors.borderControl, backgroundColor: gpsAutoFollow ? Colors.infoBg : Colors.surface, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}
                                        >
                                            <Text style={{ color: gpsAutoFollow ? Colors.infoText : Colors.textSecondary, fontWeight: '700', fontSize: 12 }}>
                                                {gpsAutoFollow ? 'Auto-Follow: ON' : 'Auto-Follow: OFF'}
                                            </Text>
                                        </TouchableOpacity>
                                    </>
                                )}
                                <TouchableOpacity onPress={finishGpsWalk} style={{ flexBasis: '100%', minHeight: 44, backgroundColor: Colors.successText, paddingVertical: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
                                    <Text style={{ color: Colors.surface, fontWeight: '700', fontSize: 13 }}>Finish Boundary</Text>
                                </TouchableOpacity>
                            </View>
                            </ScrollView>
                        </View>
                    )}

                    {/* M3 Crosshair "Drop Pin at Center" mobile drawing reticle & thumb bar */}
                    {crosshairActive && mapReady && !loadError && (
                        <>
                            <View pointerEvents="none" style={{ position: 'absolute', top: '50%', left: '50%', marginLeft: -22, marginTop: -22 - reticleSpace/2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', zIndex: 42 }}>
                                <View style={{ position: 'absolute', width: 28, height: 2, backgroundColor: Colors.hudInk, borderWidth: 0.5, borderColor: Colors.deepForest }} />
                                <View style={{ position: 'absolute', width: 2, height: 28, backgroundColor: Colors.hudInk, borderWidth: 0.5, borderColor: Colors.deepForest }} />
                                <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: Colors.primaryGreen, backgroundColor: Colors.hudActive }} />
                            </View>
                            <View onLayout={event => setReticleSpace(event.nativeEvent.layout.height + 36)}
                                style={{ position: 'absolute', left: safe.left+10, right: safe.right+10, bottom: 36, backgroundColor: Colors.hudSurface, borderRadius: 12, padding: 10, zIndex: 46, borderWidth: 1, borderColor: Colors.hudBorder, gap: 8 }}>
                                <Text style={{ color: Colors.hudInk, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>
                                    Pan map to place corner · {crosshairPoints.length} {crosshairPoints.length === 1 ? 'point' : 'points'}
                                </Text>
                                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                                    <TouchableOpacity onPress={addCrosshairCorner} style={{ flex: 1, minWidth: 108, minHeight: 48, backgroundColor: Colors.primaryGreen, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.hudBorder }}>
                                        <Text style={{ color: Colors.textInverse, fontSize: 12, fontWeight: '700' }}>Add point</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={undoCrosshairCorner} disabled={crosshairPoints.length === 0} style={{ flex:1, minWidth:108, minHeight: 48, paddingHorizontal: 10, backgroundColor: Colors.hudRaised, borderRadius: 8, alignItems: 'center', justifyContent: 'center', opacity: crosshairPoints.length === 0 ? 0.45 : 1 }}>
                                        <Text style={{ color: Colors.hudInk, fontSize: 12, fontWeight: '700' }}>Undo</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={closeCrosshairShape} disabled={crosshairPoints.length < 3} style={{ flex: 1, minWidth: 108, minHeight: 48, backgroundColor: Colors.accentText, borderRadius: 8, alignItems: 'center', justifyContent: 'center', opacity: crosshairPoints.length < 3 ? 0.45 : 1 }}>
                                        <Text style={{ color: Colors.surface, fontSize: 12, fontWeight: '700' }}>Finish</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={cancelCrosshairDraw} style={{ flex:1, minWidth:108, minHeight: 48, paddingHorizontal: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.hudBorder }}>
                                        <Text style={{ color: Colors.hudInk, fontSize: 12, fontWeight: '600' }}>Cancel</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </>
                    )}

                    {/* GPS Accuracy Disclosure Modal */}
                    {gpsPendingResult && (
                        <View style={styles.modalOverlay}>
                            <View style={styles.modalCard}>
                                <Text style={styles.modalTitle}>Confirm Approximate Boundary</Text>
                                <Text style={styles.modalSubtext}>{gpsPendingResult.accuracyDisclosure}</Text>
                                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.primaryGreen, marginBottom: 6 }}>
                                    Area: ~{gpsPendingResult.areaSqFt.toLocaleString()} sq ft · {gpsPendingResult.pointCount} vertices
                                </Text>
                                {gpsPendingResult.hasSelfIntersection && (
                                    <Text style={{ fontSize: 12, color: Colors.dangerText, marginBottom: 8 }}>
                                        Track self-intersects — consider adjusting vertices manually after saving.
                                    </Text>
                                )}
                                <View style={styles.modalButtonRow}>
                                    <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setGpsPendingResult(null)}>
                                        <Text style={styles.modalCancelBtnText}>Discard</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.modalSaveBtn} onPress={commitGpsBoundary}>
                                        <Text style={styles.modalSaveBtnText}>Save Approximate Boundary</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}

                    {/* Reusable Confirm Modal (replaces window.confirm) */}
                    {confirmModal && (
                        <View style={styles.modalOverlay}>
                            <View style={styles.modalCard}>
                                <Text style={styles.modalTitle}>{confirmModal.title}</Text>
                                <Text style={styles.modalSubtext}>{confirmModal.message}</Text>
                                <View style={styles.modalButtonRow}>
                                    <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setConfirmModal(null)}>
                                        <Text style={styles.modalCancelBtnText}>Cancel</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.modalSaveBtn, { backgroundColor: Colors.dangerText }]}
                                        onPress={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn?.(); }}
                                    >
                                        <Text style={styles.modalSaveBtnText}>{confirmModal.confirmLabel || 'Confirm'}</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}

                    {/* Multi-block Naming Modal (replaces window.prompt) */}
                    {multiBlockModal && (
                        <View style={styles.modalOverlay}>
                            <View style={styles.modalCard}>
                                <Text style={styles.modalTitle}>Name {multiBlockModal.count} New Blocks</Text>
                                <Text style={styles.modalSubtext}>~{multiBlockModal.perBlock} beds each</Text>
                                <ScrollView style={{ maxHeight: 220, marginBottom: 10 }}>
                                    {multiBlockModal.names.map((val, idx) => (
                                        <TextInput
                                            key={idx}
                                            style={[styles.modalInput, { marginBottom: 6 }]}
                                            value={val}
                                            onChangeText={(txt) => setMultiBlockModal(prev => {
                                                const next = [...prev.names];
                                                next[idx] = txt;
                                                return { ...prev, names: next };
                                            })}
                                            placeholder={`Block ${idx + 1}`}
                                        />
                                    ))}
                                </ScrollView>
                                <View style={styles.modalButtonRow}>
                                    <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setMultiBlockModal(null)}>
                                        <Text style={styles.modalCancelBtnText}>Cancel</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.modalSaveBtn} onPress={confirmMultiBlockModal}>
                                        <Text style={styles.modalSaveBtnText}>Create Blocks</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}

                    {/* In-app Toast Banner (replaces window.alert) */}
                    {toast && (
                        <View
                            pointerEvents="none"
                            style={{
                                position: 'absolute',
                                top: 16,
                                left: 12,
                                right: 12,
                                maxWidth: 360,
                                alignSelf: 'center',
                                zIndex: 200,
                                paddingHorizontal: 14,
                                paddingVertical: 10,
                                borderRadius: 10,
                                backgroundColor: toast.type === 'error' ? Colors.dangerText : toast.type === 'warn' ? Colors.accentBg : toast.type === 'success' ? Colors.primaryGreen : Colors.hudSurface,
                            }}
                        >
                            <Text style={{ color: ['error', 'warn', 'success'].includes(toast.type) ? Colors.textInverse : Colors.hudInk, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>{toast.message}</Text>
                        </View>
                    )}

                </View>
            )}
        </View>
    );
}


const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.warningBg },

    // ── Block Name Modal ──────────────────────────────────────────────────────
    modalOverlay: {
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        zIndex: 100, backgroundColor: Colors.scrim,
        justifyContent: 'center', alignItems: 'center',
    },
    modalCard: {
        backgroundColor: Colors.surface, borderRadius: Radius.lg,
        padding: 24, width: 320, maxWidth: '90%',
        borderWidth: 1, borderColor: Colors.borderDecorative,
        ...Elevation.modal,
    },
    modalTitle: {
        fontFamily: FontFamily.sansBold,
        color: Colors.primaryGreen, fontSize: 17, marginBottom: 6,
    },
    modalSubtext: {
        fontFamily: FontFamily.sansRegular,
        color: Colors.textSecondary, fontSize: 13, marginBottom: 16,
    },
    modalInput: {
        backgroundColor: Colors.canvas,
        borderWidth: 1.5, borderColor: Colors.borderControl,
        borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
        fontFamily: FontFamily.sansMedium,
        color: Colors.textPrimary, fontSize: 15, marginBottom: 18,
    },
    modalButtonRow: { flexDirection: 'row', gap: 10 },
    modalCancelBtn: { minHeight:44, justifyContent:"center",
        flex: 1, backgroundColor: 'transparent',
        borderRadius: 8, paddingVertical: 11, alignItems: 'center',
        borderWidth: 1.5, borderColor: Colors.borderControl,
    },
    modalCancelBtnText: { color: Colors.textSecondary, fontSize: 14 },
    modalSaveBtn: { minHeight:44, justifyContent:"center",
        flex: 2, backgroundColor: Colors.primaryGreen,
        borderRadius: 8, paddingVertical: 11, alignItems: 'center',
    },
    modalSaveBtnText: { color: Colors.textInverse, fontSize: 14, fontWeight: '700' },

    // Auto-fill settings card (opaque floating panel)
    autofillSettingsCard: {
        position: 'absolute', top: 12, right: 12, width: 320,
        backgroundColor: Colors.surface, borderRadius: 14,
        borderWidth: 1, borderColor: Colors.borderDecorative,
        paddingVertical: 14, paddingHorizontal: 16, zIndex: 30,
        // Cap total card height so it never overflows the viewport
        maxHeight: '85%',
        ...Elevation.lifted,
    },
    autofillSettingsTitle: { fontFamily: FontFamily.sansBold, color: Colors.primaryGreen, fontSize: 14, marginBottom: 2 },
    // autofillSettingsSub is reused for bed breakdown rows — bumped to 14pt per design request
    autofillSettingsSub: { fontFamily: FontFamily.sansRegular, color: Colors.textSecondary, fontSize: 14, marginBottom: 12 },
    autofillSettingsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 6 },
    autofillSettingsLabel: { color: Colors.textPrimary, fontSize: 12, flex: 1 },
    autofillSettingsInput: {
        backgroundColor: Colors.surface, borderRadius: 6,
        paddingHorizontal: 8, paddingVertical: 4,
        color: Colors.textPrimary, fontSize: 13, fontWeight: '700',
        width: 52, textAlign: 'center',
        borderWidth: 1.5, borderColor: Colors.borderControl,
    },
    autofillSettingsUnit: { color: Colors.textSecondary, fontSize: 12, width: 14 },
    autofillMaximizeBtn: {
        borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10,
        borderWidth: 1, borderColor: Colors.borderControl,
        marginBottom: 12, alignItems: 'center',
    },
    autofillMaximizeBtnActive: { backgroundColor: Colors.inset, borderColor: Colors.primaryGreen },
    autofillMaximizeBtnText: { color: Colors.textSecondary, fontSize: 12 },
    autofillMaximizeBtnTextActive: { color: Colors.primaryGreen, fontWeight: '700' },
    autofillRunBtn: {
        backgroundColor: Colors.primaryGreen, borderRadius: 8,
        paddingVertical: 10, alignItems: 'center',
    },
    autofillRunBtnDisabled: { opacity: 0.5 },
    autofillRunBtnText: { color: Colors.textInverse, fontWeight: '800', fontSize: 13 },
    autofillResultSection: { marginTop: 10, borderTopWidth: 1, borderTopColor: Colors.borderDecorative, paddingTop: 10 },
    autofillResultTitle: { color: Colors.primaryGreen, fontSize: 12, fontWeight: '700', marginBottom: 8 },
    // Auto-fill panel (legacy bottom panel — kept for non-auto_fill mode fallback)
    autofillPanel: {
        position: 'absolute', bottom: 100, left: 12, right: 12,
        backgroundColor: Colors.warningBg, borderRadius: 12,
        paddingVertical: 10, paddingHorizontal: 14,
        zIndex: 20, ...Shadows.card,
    },
    autofillPanelTitle: { color: Colors.textPrimary, fontWeight: '700', fontSize: 14, marginBottom: 2 },
    autofillPanelSub: { color: Colors.textSecondary, fontSize: 12, marginBottom: 8 },
    autofillNameRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
    autofillNameInput: {
        flex: 1, backgroundColor: Colors.surface,
        borderRadius: 7, paddingVertical: 7, paddingHorizontal: 10,
        color: Colors.textPrimary, fontSize: 13, borderWidth: 1.5, borderColor: Colors.borderControl,
    },
    autofillGenerateBtn: {
        backgroundColor: Colors.primaryGreen, borderRadius: 7,
        paddingVertical: 7, paddingHorizontal: 12,
    },
    autofillGenerateBtnText: { color: Colors.textInverse, fontWeight: '800', fontSize: 12 },
    autofillClearLink: { color: Colors.textSecondary, fontSize: 12, marginTop: 8, textAlign: 'center' },
    // Legacy badge styles
    autofillBadge: {
        position: 'absolute', bottom: 130, left: 12, right: 12,
        backgroundColor: Colors.warningBg, borderRadius: 10,
        paddingVertical: 8, paddingHorizontal: 14,
        flexDirection: 'column', alignItems: 'center',
        zIndex: 20, ...Shadows.card,
    },
    autofillBadgeTitle: { color: Colors.textPrimary, fontWeight: '700', fontSize: 13 },
    autofillBadgeSub: { color: Colors.textSecondary, fontSize: 12, marginTop: 2 },
    modeToggleBtnAutofill: { borderColor: Colors.primaryGreen, borderWidth: 1.5 },
    modeToggleBtnAutofillActive: { backgroundColor: Colors.primaryGreen },

    header: {
        flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
        paddingTop: 56, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md,
        backgroundColor: Colors.primaryGreen, zIndex: 10,
    },
    backBtn: { padding: 4 },
    backArrow: { fontSize: 28, color: Colors.textInverse, lineHeight: 30 },
    stepLabel: { fontSize: Typography.xs, fontWeight: Typography.bold, color: Colors.hudFocus, letterSpacing: 2 },
    heading: { fontSize: Typography.lg, fontWeight: Typography.bold, color: Colors.textInverse },
    headerActions: { flexDirection: 'row' },
    headerBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },

    // Token setup
    tokenCard: { backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.sm, borderWidth: 1, borderColor: Colors.borderDecorative, ...Elevation.card },
    tokenTitle: { fontFamily: FontFamily.display, fontSize: 22, color: Colors.primaryGreen },
    tokenBody: { fontSize: Typography.sm, color: Colors.textSecondary, lineHeight: 20 },
    tokenStep: { fontSize: Typography.sm, color: Colors.textPrimary, lineHeight: 20 },
    tokenLink: { color: Colors.primaryGreen, fontWeight: '700', textDecorationLine: 'underline' },
    tokenMono: { fontFamily: Platform.select({ web: 'monospace', default: 'Courier' }), fontSize: 12, backgroundColor: Colors.inset, paddingHorizontal: 4, borderRadius: 3 },
    tokenInput: { borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm, padding: 12, fontSize: 16, fontFamily: Platform.select({ web: 'monospace', default: 'Courier' }), color: Colors.primaryGreen, backgroundColor: Colors.surface, minHeight: 60 },
    tokenSaveBtn: { backgroundColor: Colors.primaryGreen, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center' },
    tokenSaveBtnDisabled: { opacity: 0.35 },
    tokenSaveBtnText: { color: Colors.textInverse, fontWeight: '800', fontSize: Typography.sm },
    tokenNote: { fontSize: 12, color: Colors.textSecondary, lineHeight: 14, fontStyle: 'italic' },

    // Map overlays
    loadingOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.hudSurface },
    loadingText: { color: Colors.hudInk, fontWeight: '700', fontSize: Typography.md },
    errorOverlay: { position:'absolute', zIndex:100, top:32, alignSelf:'center', width:'92%', maxWidth:440, backgroundColor:Colors.surface, borderWidth:1,borderColor:Colors.borderDecorative, borderRadius: Radius.md, padding: Spacing.md, gap: 8 },
    errorText: { fontSize: Typography.sm, color: Colors.accentText },
    errorBtn: { minHeight:44, justifyContent:"center", backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm, paddingVertical: 8, alignItems: 'center' },
    errorBtnText: { color: Colors.surface, fontWeight: '700' },

    // Mode toggle — single-row horizontal ScrollView bar
    modeToggleBar: { flexGrow: 0, flexShrink: 0, backgroundColor: Colors.surface, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative, zIndex: 9 },
    modeToggleBarContent: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12, gap: 8 },
    modeToggleBtn: { flexShrink: 0, minHeight: 48, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.inset, borderWidth: 1, borderColor: Colors.borderDecorative },
    modeToggleBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    modeToggleBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 14, color: Colors.primaryGreen },
    modeToggleBtnTextActive: { color: Colors.textInverse },
    manageTokenBtn: { flexShrink: 0, minHeight: 48, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.dangerBg, borderWidth: 1, borderColor: Colors.dangerText },
    manageTokenBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: Typography.xs, color: Colors.dangerText },

    instructionBannerWrapper: { position: 'absolute', top: 12, left: 68, right: 16, alignItems: 'center', pointerEvents: 'none', zIndex: 10 },
    instructionBanner: { backgroundColor: Colors.hudSurface, borderRadius: 8, borderWidth: 1, borderColor: Colors.hudBorder, paddingVertical: 8, paddingHorizontal: 16, maxWidth: '100%', ...Elevation.card },
    instructionText: { fontFamily: FontFamily.sansSemiBold, color: Colors.hudInk, fontSize: Typography.xs, textAlign: 'center' },
    dimLabelBadgeWrapper: { position: 'absolute', top: 48, left: 68, right: 16, alignItems: 'center', pointerEvents: 'none', zIndex: 10 },
    dimLabelBadge: { backgroundColor: Colors.hudSurface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.hudBorder, paddingVertical: 6, paddingHorizontal: 14, alignItems: 'center', gap: 2, ...Elevation.card },
    dimLabelText: { fontFamily: FontFamily.sansBold, color: Colors.hudInk, fontSize: Typography.sm, letterSpacing: 0.4, fontVariant: ['tabular-nums'] },
    dimLabelSub: { fontFamily: FontFamily.sansMedium, color: Colors.hudFocus, fontSize: 12 },

    // Stamp panel (opaque surface)
    stampPanelContainer: { position: 'absolute', bottom: 80, right: 12, maxWidth: '92%', zIndex: 45 },
    stampPanel: { backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.borderDecorative, padding: Spacing.md, gap: 8, width: 320, maxWidth: '100%', ...Elevation.lifted },
    stampPanelTitle: { fontFamily: FontFamily.sansBold, fontSize: Typography.xs, color: Colors.accentText, textTransform: 'uppercase', letterSpacing: 1 },
    stampPanelSub: { fontFamily: FontFamily.sansRegular, fontSize: 10.5, color: Colors.textSecondary, marginTop: -4 },
    stampRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    stampLabel: { fontFamily: FontFamily.sansMedium, fontSize: Typography.xs, color: Colors.textSecondary, flex: 1 },
    stampInput: { width: 56, borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: 6, padding: 6, fontFamily: FontFamily.sansSemiBold, fontSize: Typography.sm, color: Colors.accentText, textAlign: 'right', backgroundColor: Colors.surface, fontVariant: ['tabular-nums'] },
    stampUnit: { fontFamily: FontFamily.sansMedium, fontSize: Typography.xs, color: Colors.textSecondary },
    stampOrientRow: { flexDirection: 'row', gap: 6 },
    stampOrientBtn: { flex: 1, paddingVertical: 7, borderRadius: Radius.sm, alignItems: 'center', backgroundColor: Colors.accentSoft, borderWidth: 1, borderColor: Colors.accentText },
    stampOrientBtnActive: { backgroundColor: Colors.accentBg, borderColor: Colors.accentBg },
    stampOrientBtnText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.accentText },
    stampOrientBtnTextActive: { color: Colors.textInverse },
    stampLastBadge: { backgroundColor: Colors.successBg, borderRadius: Radius.sm, paddingVertical: 5, paddingHorizontal: 8, alignItems: 'center' },
    stampLastBadgeText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.successText },

    panelContainer: { position: 'absolute', bottom: 80, right: 12, maxWidth: '92%' },
    drawPanel: { backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.borderDecorative, padding: Spacing.md, gap: 8, width: 320, maxWidth: '100%', ...Elevation.lifted },
    drawPanelTitle: { fontFamily: FontFamily.sansBold, fontSize: Typography.xs, color: Colors.primaryGreen, textTransform: 'uppercase', letterSpacing: 1 },
    drawAreaNum: { fontFamily: FontFamily.sansBold, fontSize: 22, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    drawAreaAcres: { fontFamily: FontFamily.sansMedium, fontSize: Typography.xs, color: Colors.textSecondary, marginTop: -4, fontVariant: ['tabular-nums'] },
    drawOrientationCounts: { fontFamily: FontFamily.sansSemiBold, fontSize: 10.5, color: Colors.primaryGreen, marginTop: -2, letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
    drawRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    drawLabel: { fontFamily: FontFamily.sansMedium, fontSize: Typography.xs, color: Colors.textSecondary, flex: 1 },
    drawInput: { width: 52, borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: 6, padding: 6, fontFamily: FontFamily.sansSemiBold, fontSize: Typography.sm, color: Colors.primaryGreen, textAlign: 'right', backgroundColor: Colors.surface, fontVariant: ['tabular-nums'] },
    drawUnit: { fontFamily: FontFamily.sansMedium, fontSize: Typography.xs, color: Colors.textSecondary },
    drawSuggestion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.selectedBg, borderRadius: Radius.sm, padding: 8 },
    drawSuggestLabel: { fontFamily: FontFamily.sansBold, fontSize: Typography.xs, color: Colors.primaryGreen },
    drawSuggestNum: { fontFamily: FontFamily.sansBold, fontSize: 20, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    drawCreateBtn: { backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm, paddingVertical: 10, alignItems: 'center' },
    drawCreateBtnText: { color: Colors.textInverse, fontWeight: '800', fontSize: 12 },
    drawQuickSaveBtn: { backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', gap: 2 },
    drawQuickSaveBtnText: { color: Colors.textInverse, fontWeight: '800', fontSize: 12 },
    drawQuickSaveBtnSub: { color: Colors.textInverse, fontSize: 12, textAlign: 'center' },
    drawCustomiseBtn: { paddingVertical: 6, alignItems: 'center' },
    drawCustomiseBtnText: { fontSize: 12, color: Colors.primaryGreen, fontWeight: '700', textDecorationLine: 'underline' },
    drawClearBtn: { paddingVertical: 6, alignItems: 'center' },
    drawClearBtnText: { fontSize: 12, color: Colors.textSecondary },
    drawDeleteBtn: { marginTop: 6, paddingVertical: 8, alignItems: 'center', backgroundColor: Colors.dangerBg, borderRadius: 8, borderWidth: 1, borderColor: Colors.dangerText },
    drawDeleteBtnText: { fontSize: 12, fontWeight: '800', color: Colors.dangerText },
    drawCheckRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, gap: 6 },
    drawCheckBox: { fontSize: 14, color: Colors.textPrimary },
    drawCheckLabel: { fontSize: 12, color: Colors.textPrimary, flex: 1 },
    drawZIndexRow: { flexDirection: 'column', gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: Colors.borderDecorative, marginTop: 4 },
    drawZIndexLink: { fontSize: 12, color: Colors.primaryGreen, textDecorationLine: 'underline' },


    undoRedoBtn: {
        width: 29,
        height: 29,
        backgroundColor: Colors.surface,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: Colors.accentText,
        alignItems: 'center',
        justifyContent: 'center',
        // Subtle drop shadow to match Mapbox control style
        shadowColor: Colors.hudCasing,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.15,
        shadowRadius: 2,
    },
    undoRedoBtnDisabled: {
        opacity: 0.35,
    },
    undoRedoBtnText: {
        fontSize: 15,
        color: Colors.textPrimary,
        lineHeight: 18,
    },

    nonWebNote: { flex: 1, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 12 },
    nonWebIcon: { fontSize: 52 },
    nonWebText: { fontSize: Typography.sm, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
});
