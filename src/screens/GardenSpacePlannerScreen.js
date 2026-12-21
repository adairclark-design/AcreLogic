/**
 * GardenSpacePlannerScreen.js
 * ════════════════════════════
 * Four-step wizard for the "Plan My Garden Space" flow.
 *
 * Step 0 — Location
 * Step 1 — Space Dimensions
 * Step 2 — Space Results
 * Step 3 — Crops & Report (uses ResponsiveGrid for crop picker & report cards)
 */
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, ScrollView,
    TextInput, Image as RNImage, Switch, Animated,
    Platform, Alert, ActivityIndicator, Linking, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation, Layout,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import {
    BotanicalIcon, ActionButton, SurfaceCard, ResponsiveGrid, StepProgressRail,
} from '../components/ui';
import {
    checkSpaceGate, checkFamilyGate,
    LIMITS, TIER, getActiveTier,
} from '../services/tierLimits';
import {
    calculateBedsInSpace, calculateTotalSoilVolume,
    calculateGardenPlan,
} from '../services/homeGardenCalculator';
import UpgradeModal from '../components/UpgradeModal';
import ActionCalendar from '../components/ActionCalendar';
import SeedShoppingList from '../components/SeedShoppingList';
import YieldForecast from '../components/YieldForecast';
import CROP_IMAGES from '../data/cropImages';
import CROPS_DATA from '../data/crops.json';
import { exportGardenPlan } from '../services/planExporter';
import { loadSavedPlan, loadSharedLocation, saveSharedLocation } from '../services/persistence';
import {
    fetchFarmProfile,
    USDA_ZONES,
    getProfileFromZone,
    formatDateDisplay,
} from '../services/climateService';
import { formatVarietyLabel } from '../utils/cropDisplay';
import MegaMenuBar from '../components/MegaMenuBar';
import SharedCropCard from '../components/SharedCropCard';
import LocationStep from '../components/LocationStep';
import HomeLogoButton from '../components/HomeLogoButton';

const ALL_CROPS = CROPS_DATA.crops ?? [];
const PLANTABLE_CROPS = ALL_CROPS;
const MAX_GARDEN_FAMILY = 4;

const CropCard = SharedCropCard;

// ─── Report card ─────────────────────────────────────────────────────────────
function ReportCard({ item }) {
    if (!item.isSupported) return null;
    const isFlower = item.isFlower;
    return (
        <View style={styles.reportCard}>
            <View style={styles.reportCardHeader}>
                {CROP_IMAGES[item.cropId] ? (
                    <RNImage
                        source={CROP_IMAGES[item.cropId]}
                        style={styles.reportCropImg}
                        resizeMode="cover"
                    />
                ) : (
                    <Text style={styles.reportEmoji}>{item.emoji ?? '🌿'}</Text>
                )}
                <View style={{ flex: 1 }}>
                    <Text style={styles.reportCropName} numberOfLines={1}>{item.cropName}</Text>
                    {formatVarietyLabel(item.variety) ? (
                        <Text style={styles.reportVariety} numberOfLines={1}>{formatVarietyLabel(item.variety)}</Text>
                    ) : null}
                </View>
            </View>

            <View style={styles.reportMetrics}>
                {isFlower ? (
                    <>
                        <MetricPill icon="sun" label="Stems/wk" value={`${item.stemsPerWeek}`} />
                        <MetricPill icon="calendar" label="Season" value={`${item.weeksSeason} wks`} />
                        <MetricPill icon="layers" label="Plants" value={`${item.seedsToStart}`} />
                    </>
                ) : (
                    <>
                        <MetricPill icon="target" label="Season goal" value={`${item.targetLbs} lbs`} />
                        <MetricPill icon="layers" label={item.seedType === 'TP' ? 'Transplants' : 'Plants'} value={`${item.plantsNeeded ?? item.seedsToStart}`} />
                    </>
                )}
            </View>

            <View style={styles.reportDivider} />

            <View style={styles.reportFacts}>
                {item.dtm ? <FactRow icon="clock" label="Days to maturity" value={`${item.dtm} days`} /> : null}
                {item.inGroundDays && item.inGroundDays > item.dtm ? (
                    <FactRow icon="calendar" label="In-ground window" value={`${item.inGroundDays} days total`} />
                ) : null}
                {item.seedType ? (
                    <FactRow
                        icon="sun"
                        label="Starting method"
                        value={item.recommendBuyStarts ? 'Buy Starts' : (item.seedType === 'DS' ? 'Direct Sow' : 'Start Indoors')}
                    />
                ) : null}
                {item.indoorSeedDate ? (
                    <>
                        <FactRow
                            icon="calendar"
                            label="Start seeds indoors"
                            value={
                                item.todayIndoorDate && item.todayIndoorDate !== item.indoorSeedDate
                                    ? `${item.indoorSeedDate} · (${item.todayIndoorDate})`
                                    : item.indoorSeedDate
                            }
                            highlight
                        />
                        {item.transplantDate ? (
                            <FactRow
                                icon="sun"
                                label="Transplant date"
                                value={
                                    item.todayTransplantDate && item.todayTransplantDate !== item.transplantDate
                                        ? `${item.transplantDate} · (${item.todayTransplantDate})`
                                        : item.transplantDate
                                }
                                highlight={!item.isLateStart}
                            />
                        ) : null}
                        {item.lateStartCaveat ? <FactRow icon="clock" label="Note" value={item.lateStartCaveat} /> : null}
                    </>
                ) : item.seedType === 'TP' && item.seedStartWeeks ? (
                    <FactRow icon="calendar" label="Start seeds indoors" value={`${item.seedStartWeeks} wks before last frost`} />
                ) : null}
                {item.directSowDate ? (
                    <FactRow
                        icon="calendar"
                        label="Direct sow date"
                        value={
                            item.todayDirectSowDate && item.todayDirectSowDate !== item.directSowDate
                                ? `${item.directSowDate} · (${item.todayDirectSowDate})`
                                : item.directSowDate
                        }
                        highlight={!item.isLateStart}
                    />
                ) : null}
                {item.lateStartCaveat && !item.indoorSeedDate && item.directSowDate ? (
                    <FactRow icon="clock" label="Note" value={item.lateStartCaveat} />
                ) : null}
                {item.inRowSpacingIn ? <FactRow icon="maximize-2" label="In-row spacing" value={`${item.inRowSpacingIn}"`} /> : null}
                {item.rowSpacingIn ? <FactRow icon="minimize-2" label="Row spacing" value={`${item.rowSpacingIn}"`} /> : null}
                {item.harvestStyle ? (
                    <FactRow icon="scissors" label="Harvest" value={item.harvestStyle} />
                ) : item.harvestMethod ? (
                    <FactRow icon="scissors" label="Harvest method" value={item.harvestMethod} />
                ) : null}
                {item.yieldLow != null && item.yieldHigh != null ? (
                    <FactRow
                        icon="bar-chart-2"
                        label="Expected yield"
                        value={
                            item.headCountLow != null
                                ? `${item.yieldLow}–${item.yieldHigh} lbs · ${item.headCountLow}–${item.headCountHigh} heads (${item.headWeightLb} lb avg)`
                                : `${item.yieldLow}–${item.yieldHigh} lbs`
                        }
                    />
                ) : null}
                {item.season ? <FactRow icon="calendar" label="Season" value={item.season} /> : null}
            </View>

            {item.needsSuccession && item.successionNote ? (
                <View style={styles.successionCallout}>
                    <BotanicalIcon name="zap" size={13} color={Colors.accentText} style={{ marginTop: 2 }} />
                    <Text style={styles.successionText}>{item.successionNote}</Text>
                </View>
            ) : null}

            {item.consumptionNotes ? (
                <View style={styles.reportNoteRow}>
                    <BotanicalIcon name="info" size={11} color={Colors.textSecondary} style={{ marginTop: 2 }} />
                    <Text style={styles.reportNote}>{item.consumptionNotes}</Text>
                </View>
            ) : null}
        </View>
    );
}

function MetricPill({ icon, label, value }) {
    return (
        <View style={styles.metricPill}>
            <BotanicalIcon name={icon} size={14} color={Colors.primaryGreen} />
            <Text style={styles.metricValue}>{value}</Text>
            <Text style={styles.metricLabel}>{label}</Text>
        </View>
    );
}

function FactRow({ icon, label, value, highlight }) {
    return (
        <View style={styles.factRow}>
            <BotanicalIcon name={icon} size={11} color={highlight ? Colors.primaryGreen : Colors.textSecondary} style={{ marginTop: 2 }} />
            <Text style={styles.factLabel}>{label}</Text>
            <Text style={[styles.factValue, highlight && styles.factValueHighlight]}>{value}</Text>
        </View>
    );
}

// ─── Labelled number input ────────────────────────────────────────────────────
function DimInput({ label, hint, value, onChangeText, suffix = 'ft', keyboardType = 'decimal-pad', stacked = false }) {
    return (
        <View style={[styles.dimRow, stacked && styles.dimRowStacked]}>
            <View style={[styles.dimLabel, stacked && styles.dimLabelStacked]}>
                <Text style={styles.dimLabelText}>{label}</Text>
                {hint ? <Text style={styles.dimHint}>{hint}</Text> : null}
            </View>
            <View style={[styles.dimField, stacked && styles.dimFieldStacked]}>
                <TextInput
                    style={[styles.dimInput, stacked && styles.dimInputStacked]}
                    value={value}
                    onChangeText={onChangeText}
                    keyboardType={keyboardType}
                    inputMode="decimal"
                    placeholder="0"
                    placeholderTextColor={Colors.textSecondary}
                    selectTextOnFocus
                />
                <Text style={styles.dimSuffix}>{suffix}</Text>
            </View>
        </View>
    );
}

// ─── Stat tiles ──────────────────────────────────────────────────────────────
function StatTile({ icon, label, value, sub, wide }) {
    return (
        <SurfaceCard padded={false} style={[styles.statTile, wide && styles.statTileWide]}>
            <View style={styles.statIconWrap}>
                <BotanicalIcon name={icon} size={16} color={Colors.primaryGreen} />
            </View>
            <Text style={styles.statValue}>{value}</Text>
            {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
            <Text style={styles.statLabel}>{label}</Text>
        </SurfaceCard>
    );
}

const BACKYARD_PRESETS = [
    { label: '4×8 ft', length: '8', width: '4' },
    { label: '10×20 ft', length: '20', width: '10' },
    { label: '20×40 ft', length: '40', width: '20' },
];

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function GardenSpacePlannerScreen({ navigation, route }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const { width } = useWindowDimensions();
    const isNarrowHeader = width < 520;
    const isCompactChrome = width < 600;

    // ── Step state ────────────────────────────────────────────────────────────
    const skipLocParam = Boolean(route?.params?.skipLocationStep);
    const initialProfileParam = route?.params?.initialProfile ?? null;
    const [step, setStep] = useState(skipLocParam || initialProfileParam ? 1 : 0);   // 0 Location | 1 Dimensions | 2 Results | 3 Crops

    // ── Step 1: Dimension inputs ──────────────────────────────────────────────
    const [lengthFt, setLengthFt]       = useState('');
    const [widthFt, setWidthFt]         = useState('');
    const [isRaisedBed, setIsRaisedBed] = useState(false);
    const [bedHeightIn, setBedHeightIn] = useState('12');
    const [bedLengthFt, setBedLengthFt] = useState('8');
    const [bedWidthFt, setBedWidthFt]   = useState('4');
    const [pathwayFt, setPathwayFt]     = useState('2');
    const [orientation, setOrientation] = useState('NS');
    const [nsPathCount, setNsPathCount] = useState(1);
    const [ewPathCount, setEwPathCount] = useState(0);
    const [mainPathWidthFt, setMainPathWidthFt] = useState('4');
    const [equidistant, setEquidistant] = useState(false);

    // ── Step 2: Calculated results ────────────────────────────────────────────
    const [spaceResult, setSpaceResult] = useState(null);
    const [soilResult,  setSoilResult]  = useState(null);
    const [dimError,    setDimError]    = useState(null);

    // ── Step 3: Crops ─────────────────────────────────────────────────────────
    const [familySize, setFamilySize]   = useState(2);
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [filterFn, setFilterFn]       = useState(() => () => true);
    const [cropSearch, setCropSearch]   = useState('');
    const [planResult, setPlanResult]   = useState(null);
    const [showReport, setShowReport]   = useState(false);
    const [viewMode, setViewMode]       = useState('cards');
    const [showStep3Settings, setShowStep3Settings] = useState(false);

    // ── Upgrade modal ─────────────────────────────────────────────────────────
    const [upgradeVisible, setUpgradeVisible]   = useState(false);
    const [upgradeBlockedBy, setUpgradeBlockedBy] = useState(null);

    // ── Growing zone / location ────────────────────────────────────────────────
    const [locationQuery, setLocationQuery]     = useState('');
    const [locationLoading, setLocationLoading] = useState(false);
    const [locationError, setLocationError]     = useState(null);
    const [selectedZone, setSelectedZone]       = useState(null);
    const [resolvedProfile, setResolvedProfile] = useState(null);
    const [gardenFarmProfile, setGardenFarmProfile] = useState(null);

    // Reset only when explicitly launched with freshStart param
    const freshStartToken = route?.params?.freshStart;
    useFocusEffect(
        useCallback(() => {
            if (!freshStartToken) return;
            setStep(route?.params?.skipLocationStep ? 1 : 0);
            setSpaceResult(null);
            setSoilResult(null);
            setPlanResult(null);
            setShowReport(false);
            setDimError(null);
            navigation?.setParams?.({ freshStart: undefined });
        }, [freshStartToken, navigation, route?.params?.skipLocationStep])
    );

    useEffect(() => {
        if (initialProfileParam) {
            setResolvedProfile(initialProfileParam);
            setGardenFarmProfile(initialProfileParam);
            if (initialProfileParam.usda_zone) setSelectedZone(initialProfileParam.usda_zone.toLowerCase());
            return;
        }
        const shared = loadSharedLocation();
        if (shared) {
            setResolvedProfile(shared);
            setGardenFarmProfile(shared);
            if (shared.usda_zone) setSelectedZone(shared.usda_zone.toLowerCase());
            return;
        }
        const saved = loadSavedPlan();
        if (saved?.farmProfile) setGardenFarmProfile(saved.farmProfile);
    }, [initialProfileParam]);

    useEffect(() => {
        if (resolvedProfile) {
            setGardenFarmProfile(resolvedProfile);
        } else if (selectedZone) {
            setGardenFarmProfile(getProfileFromZone(selectedZone));
        }
    }, [resolvedProfile, selectedZone]);

    // ── Live preview result (Step 1 form) ────────────────────────────────────
    const previewResult = useMemo(() => {
        const l = parseFloat(lengthFt);
        const w = parseFloat(widthFt);
        if (!l || !w || l <= 0 || w <= 0) return null;
        const spaceLengthFt = orientation === 'EW' ? w : l;
        const spaceWidthFt  = orientation === 'EW' ? l : w;
        try {
            const r = calculateBedsInSpace({
                spaceLengthFt,
                spaceWidthFt,
                bedLengthFt:     parseFloat(bedLengthFt) || 8,
                bedWidthFt:      parseFloat(bedWidthFt)  || 4,
                pathwayWidthFt:  parseFloat(pathwayFt)   || 2,
                nsPathwayCount:  nsPathCount,
                ewPathwayCount:  ewPathCount,
                mainPathWidthFt: parseFloat(mainPathWidthFt) || 4,
                equidistant,
                isRaisedBed,
                bedHeightIn:     parseFloat(bedHeightIn) || 12,
            });
            r.spaceLengthFt = spaceLengthFt;
            r.spaceWidthFt  = spaceWidthFt;
            r.orientation   = orientation;
            return r;
        } catch {
            return null;
        }
    }, [lengthFt, widthFt, bedLengthFt, bedWidthFt, pathwayFt, orientation,
        nsPathCount, ewPathCount, mainPathWidthFt, equidistant, isRaisedBed, bedHeightIn]);

    const handleLocationLookup = async () => {
        const q = locationQuery.trim();
        if (!q) return;
        setLocationLoading(true);
        setLocationError(null);
        setResolvedProfile(null);
        try {
            const raw = await fetchFarmProfile(q);
            setResolvedProfile(raw);
            if (raw.usda_zone) setSelectedZone(raw.usda_zone.toLowerCase());
        } catch {
            setLocationError('Could not fetch climate data. Try a zip code.');
        } finally {
            setLocationLoading(false);
        }
    };

    const handleZonePick = (zone) => {
        setSelectedZone(zone);
        setResolvedProfile(null);
        setLocationQuery('');
        setLocationError(null);
    };

    const activeZoneLabel = (() => {
        const profile = gardenFarmProfile;
        if (!profile) return null;
        const zone = profile.usda_zone ?? selectedZone;
        if (!zone) return null;
        if (!profile.last_frost_date) return `Zone ${zone.toUpperCase()} · Frost-free`;
        return `Zone ${zone.toUpperCase()} · Last frost ${formatDateDisplay(profile.last_frost_date)}`;
    })();

    const slideAnim = useRef(new Animated.Value(0)).current;
    const limits = LIMITS[getActiveTier()] ?? LIMITS[TIER.FREE];

    const q = cropSearch.trim().toLowerCase();
    const filteredCrops = PLANTABLE_CROPS
        .filter(filterFn)
        .filter(c => !q || c.name.toLowerCase().includes(q) || (c.variety ?? '').toLowerCase().includes(q));

    // ─── Navigation helpers ───────────────────────────────────────────────────
    const goForward = (toStep) => {
        setStep(toStep);
        if (reducedMotion) {
            slideAnim.setValue(0);
            return;
        }
        slideAnim.setValue(24);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.screen }, reducedMotion);
    };
    const goBackward = (toStep) => {
        setStep(toStep);
        if (reducedMotion) {
            slideAnim.setValue(0);
            return;
        }
        slideAnim.setValue(-18);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.screen }, reducedMotion);
    };
    const handleBack = () => {
        if (showReport) { setShowReport(false); return; }
        if (step > 0) goBackward(step - 1);
        else navigation.goBack();
    };

    // ─── Step 1 → Step 2: calculate & gate ───────────────────────────────────
    const handleCalculate = () => {
        setDimError(null);
        const l = parseFloat(lengthFt) || 0;
        const w = parseFloat(widthFt)  || 0;
        if (l <= 0 || w <= 0) {
            setDimError('Please enter both a length and a width for your space.');
            return;
        }
        const sqFt = l * w;
        const gate = checkSpaceGate({ sqFt });
        if (!gate.allowed) {
            setDimError(`Space exceeds the free-tier limit of ${limits.maxSqFtPlot.toLocaleString()} sq ft. Upgrade to plan larger spaces.`);
            setUpgradeBlockedBy('plotSize');
            setUpgradeVisible(true);
            return;
        }

        const spaceLengthFt = orientation === 'EW' ? w : l;
        const spaceWidthFt  = orientation === 'EW' ? l : w;

        const result = calculateBedsInSpace({
            spaceLengthFt,
            spaceWidthFt,
            bedLengthFt:     parseFloat(bedLengthFt) || 8,
            bedWidthFt:      parseFloat(bedWidthFt)  || 4,
            pathwayWidthFt:  parseFloat(pathwayFt)   || 2,
            nsPathwayCount:  nsPathCount,
            ewPathwayCount:  ewPathCount,
            mainPathWidthFt: parseFloat(mainPathWidthFt) || 4,
            equidistant,
            isRaisedBed,
            bedHeightIn:     parseFloat(bedHeightIn) || 12,
        });
        result.spaceLengthFt = spaceLengthFt;
        result.spaceWidthFt  = spaceWidthFt;
        result.orientation   = orientation;

        setSpaceResult(result);

        if (isRaisedBed && result.totalBeds > 0) {
            const soil = calculateTotalSoilVolume(
                result.totalBeds,
                parseFloat(bedLengthFt) || 8,
                parseFloat(bedWidthFt)  || 4,
                parseFloat(bedHeightIn) || 12
            );
            setSoilResult(soil);
        } else {
            setSoilResult(null);
        }

        goForward(2);
    };

    // ─── Step 3: family & crop gates ─────────────────────────────────────────
    const adjustFamily = (delta) => {
        const next = Math.max(1, familySize + delta);
        if (next > MAX_GARDEN_FAMILY) {
            setUpgradeBlockedBy('familySize');
            setUpgradeVisible(true);
            return;
        }
        setFamilySize(next);
    };

    const toggleCrop = (id) => {
        const next = new Set(selectedIds);
        if (next.has(id)) { next.delete(id); setSelectedIds(next); return; }
        const gate = checkFamilyGate({ familySize, cropCount: next.size + 1 });
        if (!gate.allowed && gate.blockedBy === 'cropCount') {
            setUpgradeBlockedBy('cropCount');
            setUpgradeVisible(true);
            return;
        }
        next.add(id);
        setSelectedIds(next);
    };

    const generatePlan = () => {
        const crops = ALL_CROPS.filter(c => selectedIds.has(c.id));
        const result = calculateGardenPlan(crops, familySize, gardenFarmProfile);
        setPlanResult(result);
        setShowReport(true);
    };

    const handleExport = () => {
        if (!planResult || !spaceResult) return;
        exportGardenPlan(planResult, spaceResult, familySize).catch(err =>
            Alert.alert('Export failed', String(err?.message ?? err))
        );
    };

    const HEADINGS = {
        0: { step: 'STEP 1 OF 4', title: 'Your Location' },
        1: { step: 'STEP 2 OF 4', title: 'Your Garden Space' },
        2: { step: 'STEP 3 OF 4', title: 'Space Results' },
        3: { step: 'STEP 4 OF 4', title: showReport ? 'Your Planting Plan' : 'Crops & Family' },
    };

    const areaSqFt = (parseFloat(lengthFt) || 0) * (parseFloat(widthFt) || 0);

    return (
        <View style={styles.container}>
            {/* ── Header ── */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) + Spacing.sm, flexWrap: 'wrap' }]}>
                <TouchableOpacity
                    style={styles.backBtn}
                    onPress={handleBack}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                >
                    <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                </TouchableOpacity>
                <HomeLogoButton navigation={navigation} />
                {isNarrowHeader ? (
                    <>
                        <View style={{ flex: 1 }} />
                        {step === 3 && selectedIds.size > 0 && !showReport && (
                            <View style={styles.countBadge}>
                                <Text style={styles.countBadgeText}>{selectedIds.size}</Text>
                            </View>
                        )}
                        <TouchableOpacity
                            style={styles.feedbackBtn}
                            onPress={() => Linking.openURL('https://tally.so/r/68WBDA')}
                            activeOpacity={0.75}
                        >
                            <Text style={styles.feedbackBtnText}>Feedback</Text>
                        </TouchableOpacity>
                        <View style={{ width: '100%', paddingTop: Spacing.xs }}>
                            <Text style={styles.stepLabel}>{HEADINGS[step].step}</Text>
                            <Text style={styles.heading}>{HEADINGS[step].title}</Text>
                        </View>
                    </>
                ) : (
                    <>
                        <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.stepLabel}>{HEADINGS[step].step}</Text>
                            <Text style={styles.heading}>{HEADINGS[step].title}</Text>
                        </View>
                        {step === 3 && selectedIds.size > 0 && !showReport && (
                            <View style={styles.countBadge}>
                                <Text style={styles.countBadgeText}>{selectedIds.size}</Text>
                            </View>
                        )}
                        <TouchableOpacity
                            style={styles.feedbackBtn}
                            onPress={() => Linking.openURL('https://tally.so/r/68WBDA')}
                            activeOpacity={0.75}
                        >
                            <Text style={styles.feedbackBtnText}>Beta Feedback</Text>
                        </TouchableOpacity>
                    </>
                )}
            </View>

            {/* ── Progress rail ── */}
            <View style={styles.progressWrap}>
                <StepProgressRail steps={['Location', 'Space', 'Results', 'Crops']} currentStep={step} />
            </View>

            {/* ── Animated body ── */}
            <Animated.View style={[{ flex: 1 }, { transform: [{ translateX: slideAnim }] }]}>

                {/* ══════ STEP 0: LOCATION ══════ */}
                {step === 0 && (
                    <LocationStep
                        title="Where is your garden?"
                        subtitle="We'll use your frost dates to show exact planting dates for every crop in your plan."
                        onDone={(profile) => {
                            if (profile) {
                                saveSharedLocation(profile);
                                setResolvedProfile(profile);
                                if (profile.usda_zone) setSelectedZone(profile.usda_zone.toLowerCase());
                            }
                            goForward(1);
                        }}
                        onBack={() => navigation.goBack()}
                    />
                )}

                {/* ══════ STEP 1: DIMENSIONS ══════ */}
                {step === 1 && (
                    <ScrollView
                        contentContainerStyle={[
                            styles.formScroll,
                            { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.xl },
                        ]}
                        showsVerticalScrollIndicator={false}
                        style={Platform.OS === 'web' ? { overflowY: 'auto' } : {}}
                        keyboardShouldPersistTaps="handled"
                    >
                        <View style={styles.narrowInner}>
                            <TouchableOpacity
                                style={[
                                    styles.presetChip,
                                    { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
                                ]}
                                onPress={() => goBack(0)}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel="Add or change garden location"
                            >
                                <BotanicalIcon name="map-pin" size={13} color={Colors.primaryGreen} />
                                <Text style={styles.presetChipText} numberOfLines={1}>
                                    {gardenFarmProfile?.address
                                        ? `${gardenFarmProfile.address}${gardenFarmProfile.usda_zone ? ` · Zone ${gardenFarmProfile.usda_zone}` : ''} (Change)`
                                        : 'Add location for exact dates'}
                                </Text>
                            </TouchableOpacity>
                            <Text style={styles.sectionTitle}>Space Dimensions</Text>

                            <View style={styles.presetRow}>
                                <Text style={styles.presetLabel}>Quick presets:</Text>
                                {BACKYARD_PRESETS.map(preset => {
                                    const active = lengthFt === preset.length && widthFt === preset.width;
                                    return (
                                        <TouchableOpacity
                                            key={preset.label}
                                            style={[styles.presetChip, active && styles.presetChipActive]}
                                            onPress={() => {
                                                setLengthFt(preset.length);
                                                setWidthFt(preset.width);
                                                setDimError(null);
                                            }}
                                            activeOpacity={0.8}
                                        >
                                            <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                                                {preset.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <DimInput label="Length" hint="The longest side of your space" value={lengthFt} onChangeText={setLengthFt} stacked={isNarrowHeader} />
                            <DimInput label="Width" hint="The shorter side of your space" value={widthFt} onChangeText={setWidthFt} stacked={isNarrowHeader} />

                            {areaSqFt > 0 && (
                                <View style={styles.areaPreview}>
                                    <BotanicalIcon name="maximize-2" size={13} color={Colors.primaryGreen} />
                                    <Text style={styles.areaPreviewText}>
                                        {areaSqFt.toLocaleString()} sq ft · {(areaSqFt / 43560).toFixed(4)} acres
                                        {areaSqFt > limits.maxSqFtPlot ? (
                                            <Text style={styles.areaOverLimit}> · over free-tier limit</Text>
                                        ) : null}
                                    </Text>
                                </View>
                            )}

                            <View style={styles.divider} />
                            <Text style={styles.sectionTitle}>Bed Configuration</Text>

                            <View style={styles.toggleRow}>
                                <View style={styles.dimLabel}>
                                    <Text style={styles.dimLabelText}>Raised Beds?</Text>
                                    <Text style={styles.dimHint}>Toggle on if using raised bed frames</Text>
                                </View>
                                <Switch
                                    value={isRaisedBed}
                                    onValueChange={setIsRaisedBed}
                                    trackColor={{ true: Colors.primaryGreen, false: Colors.disabledBg }}
                                    thumbColor={isRaisedBed ? Colors.cream : Colors.surface}
                                />
                            </View>

                            {isRaisedBed && (
                                <DimInput
                                    label="Bed Height"
                                    hint="Height of your raised bed frame"
                                    value={bedHeightIn}
                                    onChangeText={setBedHeightIn}
                                    suffix="in"
                                    stacked={isNarrowHeader}
                                />
                            )}

                            <DimInput label="Bed Length" hint="Length of each individual bed" value={bedLengthFt} onChangeText={setBedLengthFt} stacked={isNarrowHeader} />
                            <DimInput label="Bed Width" hint="4ft is standard (reachable from both sides)" value={bedWidthFt} onChangeText={setBedWidthFt} stacked={isNarrowHeader} />

                            <View style={styles.divider} />
                            <Text style={styles.sectionTitle}>Orientation</Text>

                            <View style={[styles.dimRow, isNarrowHeader && styles.dimRowStacked]}>
                                <View style={[styles.dimLabel, isNarrowHeader && styles.dimLabelStacked]}>
                                    <Text style={styles.dimLabelText}>Bed Orientation</Text>
                                    <Text style={styles.dimHint}>N/S maximizes sun; E/W suits slope drainage</Text>
                                </View>
                                <View style={[styles.segRow, isNarrowHeader && { alignSelf: 'flex-start' }]}>
                                    {['NS', 'EW'].map(opt => {
                                        const active = orientation === opt;
                                        return (
                                            <TouchableOpacity
                                                key={opt}
                                                style={[styles.segBtn, active && styles.segBtnActive]}
                                                onPress={() => setOrientation(opt)}
                                                activeOpacity={0.8}
                                            >
                                                <Text style={[styles.segBtnText, active && styles.segBtnTextActive]}>
                                                    {opt === 'NS' ? 'N / S' : 'E / W'}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            <View style={styles.divider} />
                            <Text style={styles.sectionTitle}>Pathways</Text>

                            <DimInput label="Path Width" hint="Space between beds (min 2ft for comfort)" value={pathwayFt} onChangeText={setPathwayFt} stacked={isNarrowHeader} />

                            <View style={styles.sectionSubheader}>
                                <Text style={styles.dimLabelText}>Access Pathways (Wheelbarrow / UTV)</Text>
                                <Text style={styles.dimHint}>Wider aisles for equipment · 4ft fits a wheelbarrow · 6ft fits a UTV</Text>
                            </View>

                            <View style={styles.stepperRow}>
                                <View style={styles.dimLabel}>
                                    <Text style={styles.dimLabelText}>N/S Paths</Text>
                                    <Text style={styles.dimHint}>Vertical strips running north to south</Text>
                                </View>
                                <View style={styles.stepper}>
                                    <TouchableOpacity style={styles.stepperBtn} onPress={() => setNsPathCount(c => Math.max(0, c - 1))}>
                                        <BotanicalIcon name="minus" size={14} color={Colors.cream} />
                                    </TouchableOpacity>
                                    <Text style={styles.stepperVal}>{nsPathCount}</Text>
                                    <TouchableOpacity style={styles.stepperBtn} onPress={() => setNsPathCount(c => Math.min(6, c + 1))}>
                                        <BotanicalIcon name="plus" size={14} color={Colors.cream} />
                                    </TouchableOpacity>
                                </View>
                            </View>

                            <View style={styles.stepperRow}>
                                <View style={styles.dimLabel}>
                                    <Text style={styles.dimLabelText}>E/W Paths</Text>
                                    <Text style={styles.dimHint}>Horizontal strips running east to west</Text>
                                </View>
                                <View style={styles.stepper}>
                                    <TouchableOpacity style={styles.stepperBtn} onPress={() => setEwPathCount(c => Math.max(0, c - 1))}>
                                        <BotanicalIcon name="minus" size={14} color={Colors.cream} />
                                    </TouchableOpacity>
                                    <Text style={styles.stepperVal}>{ewPathCount}</Text>
                                    <TouchableOpacity style={styles.stepperBtn} onPress={() => setEwPathCount(c => Math.min(6, c + 1))}>
                                        <BotanicalIcon name="plus" size={14} color={Colors.cream} />
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {(nsPathCount > 0 || ewPathCount > 0) && (
                                <>
                                    <DimInput
                                        label="Access Path Width"
                                        hint="Shared width for all access paths"
                                        value={mainPathWidthFt}
                                        onChangeText={setMainPathWidthFt}
                                        stacked={isNarrowHeader}
                                    />
                                    <View style={[styles.dimRow, isNarrowHeader && styles.dimRowStacked]}>
                                        <View style={[styles.dimLabel, isNarrowHeader && styles.dimLabelStacked]}>
                                            <Text style={styles.dimLabelText}>Placement</Text>
                                            <Text style={styles.dimHint}>Edge = border · Even = divide space equally</Text>
                                        </View>
                                        <View style={[styles.segRow, isNarrowHeader && { alignSelf: 'flex-start' }]}>
                                            {[false, true].map(opt => {
                                                const active = equidistant === opt;
                                                return (
                                                    <TouchableOpacity
                                                        key={String(opt)}
                                                        style={[styles.segBtn, active && styles.segBtnActive]}
                                                        onPress={() => setEquidistant(opt)}
                                                    >
                                                        <Text style={[styles.segBtnText, active && styles.segBtnTextActive]}>
                                                            {opt ? 'Even' : 'Edge'}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>
                                    </View>
                                </>
                            )}

                            {getActiveTier() === TIER.FREE && (
                                <View style={styles.tierNote}>
                                    <BotanicalIcon name="info" size={14} color={Colors.primaryGreen} />
                                    <Text style={styles.tierNoteText}>
                                        Free plan supports spaces up to {limits.maxSqFtPlot.toLocaleString()} sq ft (1/10 acre). Upgrade for unlimited acreage.
                                    </Text>
                                </View>
                            )}

                            {/* ── Growing Zone section ── */}
                            <View style={styles.divider} />
                            <Text style={styles.sectionTitle}>
                                Growing Zone <Text style={styles.optionalTag}>(optional)</Text>
                            </Text>
                            <Text style={styles.sectionHint}>
                                Add your location so planting dates (transplant &amp; seed-start) appear on your crop plan.
                            </Text>

                            <View style={[styles.locationInput, locationError && { borderColor: Colors.dangerText }]}>
                                <BotanicalIcon name="map-pin" size={15} color={Colors.textSecondary} />
                                <TextInput
                                    style={styles.locationTextInput}
                                    value={locationQuery}
                                    onChangeText={setLocationQuery}
                                    placeholder="Zip code or city, state"
                                    placeholderTextColor={Colors.textSecondary}
                                    onSubmitEditing={handleLocationLookup}
                                    returnKeyType="search"
                                    autoCapitalize="words"
                                    selectTextOnFocus
                                />
                                {locationLoading ? (
                                    <ActivityIndicator size="small" color={Colors.primaryGreen} />
                                ) : (
                                    <TouchableOpacity onPress={handleLocationLookup} style={styles.locationGoBtn}>
                                        <BotanicalIcon name="arrow-right" size={15} color={Colors.cream} />
                                    </TouchableOpacity>
                                )}
                            </View>

                            {locationError ? <Text style={styles.locationError}>{locationError}</Text> : null}

                            {activeZoneLabel ? (
                                <View style={styles.zoneBadge}>
                                    <BotanicalIcon name="check-circle" size={14} color={Colors.successText} />
                                    <Text style={styles.zoneBadgeText}>{activeZoneLabel}</Text>
                                </View>
                            ) : null}

                            <Text style={styles.zonePickerLabel}>— or pick your USDA zone —</Text>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.zoneChipsContent}
                            >
                                {USDA_ZONES.map(zone => {
                                    const active = selectedZone === zone;
                                    return (
                                        <TouchableOpacity
                                            key={zone}
                                            style={[styles.zoneChip, active && styles.zoneChipActive]}
                                            onPress={() => handleZonePick(zone)}
                                        >
                                            <Text style={[styles.zoneChipText, active && styles.zoneChipTextActive]}>
                                                {zone.toUpperCase()}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>

                            {previewResult && previewResult.totalBeds > 0 && (
                                <SurfaceCard style={styles.previewSummaryCard}>
                                    <View style={styles.previewSummaryRow}>
                                        <View style={styles.previewSumStat}>
                                            <Text style={styles.previewSumVal}>{previewResult.totalBeds}</Text>
                                            <Text style={styles.previewSumLbl}>beds</Text>
                                        </View>
                                        <View style={styles.previewSumDivider} />
                                        <View style={styles.previewSumStat}>
                                            <Text style={styles.previewSumVal}>{previewResult.bedAreaSqFt?.toLocaleString?.() ?? '—'} ft²</Text>
                                            <Text style={styles.previewSumLbl}>growing area</Text>
                                        </View>
                                        <View style={styles.previewSumDivider} />
                                        <View style={styles.previewSumStat}>
                                            <Text style={styles.previewSumVal}>{previewResult.efficiency}%</Text>
                                            <Text style={styles.previewSumLbl}>efficiency</Text>
                                        </View>
                                    </View>
                                    <Text style={styles.previewSumHint}>
                                        {previewResult.bedsAcrossWidth} × {previewResult.bedsAlongLength} grid · tap Calculate to continue
                                    </Text>
                                </SurfaceCard>
                            )}
                            {previewResult && previewResult.totalBeds === 0 && (
                                <View style={styles.noBedsBanner}>
                                    <BotanicalIcon name="alert-triangle" size={14} color={Colors.accentText} />
                                    <Text style={styles.noBedsText}>
                                        No beds fit at these dimensions — try narrower pathways or smaller beds.
                                    </Text>
                                </View>
                            )}

                            {dimError ? (
                                <View style={styles.dimErrorBanner}>
                                    <BotanicalIcon name="alert-circle" size={15} color={Colors.dangerText} />
                                    <Text style={styles.dimErrorText}>{dimError}</Text>
                                </View>
                            ) : null}

                            <View style={{ marginTop: Spacing.md }}>
                                <ActionButton
                                    label="Calculate My Space"
                                    iconRight="arrow-right"
                                    variant="primary"
                                    onPress={handleCalculate}
                                    fullWidth
                                />
                            </View>
                        </View>
                    </ScrollView>
                )}

                {/* ══════ STEP 2: RESULTS ══════ */}
                {step === 2 && spaceResult && (
                    <ScrollView
                        contentContainerStyle={[
                            styles.resultsScroll,
                            { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.xl },
                        ]}
                        showsVerticalScrollIndicator={false}
                        style={Platform.OS === 'web' ? { overflowY: 'auto' } : {}}
                    >
                        <View style={styles.narrowInner}>
                            <View style={styles.statsRow}>
                                <StatTile
                                    icon="grid"
                                    label="Total Beds"
                                    value={spaceResult.totalBeds}
                                    sub={`${spaceResult.bedsAcrossWidth} × ${spaceResult.bedsAlongLength}`}
                                />
                                <StatTile
                                    icon="maximize-2"
                                    label="Growing Area"
                                    value={`${spaceResult.bedAreaSqFt.toLocaleString()} ft²`}
                                />
                                <StatTile
                                    icon="trending-up"
                                    label="Efficiency"
                                    value={`${spaceResult.efficiency}%`}
                                    sub="of total space"
                                />
                            </View>

                            <SurfaceCard style={styles.infoCard}>
                                <View style={styles.infoCardHeader}>
                                    <BotanicalIcon name="layers" size={16} color={Colors.primaryGreen} />
                                    <Text style={styles.infoCardTitle}>Bed Specifications</Text>
                                </View>
                                <View style={styles.infoRow}>
                                    <Text style={styles.infoLabel}>Individual bed size</Text>
                                    <Text style={styles.infoValue}>
                                        {spaceResult.bedLengthFt}′ × {spaceResult.bedWidthFt}′ ({spaceResult.bedLengthFt * spaceResult.bedWidthFt} sq ft)
                                    </Text>
                                </View>
                                <View style={styles.infoRow}>
                                    <Text style={styles.infoLabel}>Orientation</Text>
                                    <Text style={styles.infoValue}>
                                        {spaceResult.orientation === 'EW' ? 'East–West' : 'North–South'}
                                    </Text>
                                </View>
                                <View style={styles.infoRow}>
                                    <Text style={styles.infoLabel}>Path between beds</Text>
                                    <Text style={styles.infoValue}>{spaceResult.pathwayWidthFt}′</Text>
                                </View>
                                {spaceResult.nsPathwayCount > 0 && (
                                    <View style={styles.infoRow}>
                                        <Text style={styles.infoLabel}>N/S access paths</Text>
                                        <Text style={styles.infoValue}>
                                            {spaceResult.nsPathwayCount} × {spaceResult.mainPathWidthFt}′{spaceResult.equidistant ? ' (equidistant)' : ' (edge)'}
                                        </Text>
                                    </View>
                                )}
                                {spaceResult.ewPathwayCount > 0 && (
                                    <View style={styles.infoRow}>
                                        <Text style={styles.infoLabel}>E/W access paths</Text>
                                        <Text style={styles.infoValue}>
                                            {spaceResult.ewPathwayCount} × {spaceResult.mainPathWidthFt}′{spaceResult.equidistant ? ' (equidistant)' : ' (edge)'}
                                        </Text>
                                    </View>
                                )}
                                {spaceResult.nsPathwayCount === 0 && spaceResult.ewPathwayCount === 0 && (
                                    <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
                                        <Text style={styles.infoLabel}>Access paths</Text>
                                        <Text style={[styles.infoValue, { color: Colors.textSecondary }]}>None</Text>
                                    </View>
                                )}
                            </SurfaceCard>

                            {isRaisedBed && soilResult && (
                                <SurfaceCard variant="inset" style={styles.infoCard}>
                                    <View style={styles.infoCardHeader}>
                                        <BotanicalIcon name="box" size={16} color={Colors.primaryGreen} />
                                        <Text style={styles.infoCardTitle}>Soil Required</Text>
                                    </View>
                                    <View style={styles.soilRow}>
                                        <StatTile icon="box" label="Cubic Yards" value={soilResult.total.displayYards} wide />
                                        <StatTile icon="package" label="Standard Bags" value={soilResult.total.displayBags} wide />
                                    </View>
                                    <Text style={styles.soilNote}>
                                        Based on {spaceResult.totalBeds} beds × {bedLengthFt}′ × {bedWidthFt}′ × {bedHeightIn}″ height. Bags are 2 cu ft standard size.
                                    </Text>
                                </SurfaceCard>
                            )}

                            <View style={{ gap: Spacing.sm, marginTop: Spacing.xs }}>
                                <ActionButton
                                    label="Adjust Space"
                                    icon="arrow-left"
                                    variant="secondary"
                                    onPress={() => goBackward(1)}
                                    fullWidth
                                />
                                <ActionButton
                                    label="Plan My Crops"
                                    iconRight="arrow-right"
                                    variant="primary"
                                    onPress={() => goForward(3)}
                                    fullWidth
                                />
                            </View>
                        </View>
                    </ScrollView>
                )}

                {/* ══════ STEP 3: CROPS ══════ */}
                {step === 3 && !showReport && (
                    <View style={{ flex: 1 }}>
                        {isCompactChrome && (
                            <TouchableOpacity
                                style={styles.compactSettingsToggle}
                                onPress={() => setShowStep3Settings(prev => !prev)}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: showStep3Settings }}
                            >
                                <View style={styles.compactSettingsSummary}>
                                    <BotanicalIcon name="sliders" size={14} color={Colors.primaryGreen} />
                                    <Text style={styles.compactSettingsText} numberOfLines={1}>
                                        Family {familySize >= MAX_GARDEN_FAMILY ? `${MAX_GARDEN_FAMILY}+` : familySize} · {spaceResult?.totalBeds ?? 0} beds
                                        {gardenFarmProfile?.usda_zone ? ` · Zone ${gardenFarmProfile.usda_zone.toUpperCase()}` : ''}
                                    </Text>
                                </View>
                                <View style={styles.compactSettingsRight}>
                                    {getActiveTier() === TIER.FREE && (
                                        <Text style={styles.compactSettingsCount}>{selectedIds.size}/{limits.maxCropsSelected}</Text>
                                    )}
                                    <BotanicalIcon
                                        name={showStep3Settings ? 'chevron-up' : 'chevron-down'}
                                        size={16}
                                        color={Colors.primaryGreen}
                                    />
                                </View>
                            </TouchableOpacity>
                        )}

                        {(!isCompactChrome || showStep3Settings) && (
                            <>
                                <View style={styles.familyRow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.familyTitle}>Family Size</Text>
                                        <Text style={styles.familyHint}>Quantities are sized to feed everyone.</Text>
                                    </View>
                                    <View style={styles.stepper}>
                                        <TouchableOpacity style={styles.stepperBtn} onPress={() => adjustFamily(-1)}>
                                            <BotanicalIcon name="minus" size={15} color={Colors.cream} />
                                        </TouchableOpacity>
                                        <Text style={styles.stepperValue}>
                                            {familySize >= MAX_GARDEN_FAMILY ? `${MAX_GARDEN_FAMILY}+` : familySize}
                                        </Text>
                                        <TouchableOpacity style={styles.stepperBtn} onPress={() => adjustFamily(+1)}>
                                            <BotanicalIcon name="plus" size={15} color={Colors.cream} />
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                <View style={styles.spaceReminder}>
                                    <BotanicalIcon name="grid" size={13} color={Colors.primaryGreen} />
                                    <Text style={styles.spaceReminderText}>
                                        {spaceResult?.totalBeds ?? 0} beds available in your space · you'll decide what fits where
                                    </Text>
                                </View>

                                {activeZoneLabel ? (
                                    <View style={styles.zoneBadgeStep3}>
                                        <BotanicalIcon name="map-pin" size={13} color={Colors.primaryGreen} />
                                        <Text style={styles.zoneBadgeStep3Text}>{activeZoneLabel} · planting dates included</Text>
                                    </View>
                                ) : (
                                    <View style={styles.zoneBadgeStep3Absent}>
                                        <BotanicalIcon name="info" size={13} color={Colors.accentText} />
                                        <Text style={styles.zoneBadgeStep3AbsentText}>
                                            No growing zone set — go back to Location to add planting dates
                                        </Text>
                                    </View>
                                )}

                                {getActiveTier() === TIER.FREE && (
                                    <View style={styles.tierBar}>
                                        <Text style={styles.tierBarText}>
                                            Free · up to {limits.maxFamilyMembers} people · {limits.maxCropsSelected} crops
                                        </Text>
                                        <Text style={styles.tierBarCount}>{selectedIds.size}/{limits.maxCropsSelected}</Text>
                                    </View>
                                )}
                            </>
                        )}

                        <MegaMenuBar
                            onFilterChange={({ filterFn: nextFilterFn }) =>
                                setFilterFn(() => nextFilterFn)
                            }
                        />

                        <View style={styles.searchRow}>
                            <BotanicalIcon name="search" size={16} color={Colors.textSecondary} style={{ marginLeft: 12 }} />
                            <TextInput
                                style={styles.searchInput}
                                value={cropSearch}
                                onChangeText={setCropSearch}
                                placeholder="Search crops..."
                                placeholderTextColor={Colors.textSecondary}
                                clearButtonMode="while-editing"
                            />
                            {cropSearch.length > 0 && (
                                <TouchableOpacity onPress={() => setCropSearch('')} style={{ paddingHorizontal: 10 }}>
                                    <BotanicalIcon name="x" size={16} color={Colors.textSecondary} />
                                </TouchableOpacity>
                            )}
                        </View>

                        {/* Crop grid via ResponsiveGrid */}
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={[styles.grid, { paddingBottom: 120 + insets.bottom }]}
                            style={Platform.OS === 'web' ? { overflowY: 'auto', flex: 1 } : { flex: 1 }}
                            keyboardShouldPersistTaps="handled"
                        >
                            <ResponsiveGrid
                                items={filteredCrops}
                                keyExtractor={(item) => item.id}
                                minItemWidth={130}
                                minColumns={2}
                                maxColumns={9}
                                gap={Spacing.sm}
                                renderItem={(item, itemWidth) => (
                                    <CropCard
                                        crop={item}
                                        selected={selectedIds.has(item.id)}
                                        onPress={toggleCrop}
                                        cardWidth={itemWidth}
                                    />
                                )}
                            />
                        </ScrollView>

                        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
                            <ActionButton
                                label={
                                    selectedIds.size === 0
                                        ? 'Select at least 1 crop'
                                        : `See My Plan for ${selectedIds.size} Crop${selectedIds.size !== 1 ? 's' : ''}`
                                }
                                iconRight={selectedIds.size > 0 ? 'arrow-right' : undefined}
                                variant="primary"
                                onPress={generatePlan}
                                disabled={selectedIds.size === 0}
                                fullWidth
                            />
                        </View>
                    </View>
                )}

                {/* ══════ STEP 3 REPORT ══════ */}
                {step === 3 && showReport && planResult && (
                    <View style={{ flex: 1 }}>
                        <View style={styles.summaryBar}>
                            <SummaryCell label="Crops" value={planResult.supported.length} />
                            <View style={styles.sumDiv} />
                            <SummaryCell label="Family" value={familySize} />
                        </View>

                        <View style={styles.compatNote}>
                            <Text style={styles.compatNoteText}>
                                You have <Text style={{ fontFamily: FontFamily.sansBold, color: Colors.textPrimary }}>{spaceResult?.totalBeds ?? 0} beds</Text> available.
                                The plan below tells you how much to grow — organizing what fits in each bed is up to you.
                            </Text>
                        </View>

                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            style={styles.viewTabBarScroll}
                            contentContainerStyle={styles.viewTabBar}
                        >
                            {[
                                { id: 'cards',    label: 'Cards',    icon: 'list' },
                                { id: 'calendar', label: 'Calendar', icon: 'calendar' },
                                { id: 'seeds',    label: 'Seeds',    icon: 'shopping-cart' },
                                { id: 'yield',    label: 'Yield',    icon: 'bar-chart-2' },
                            ].map(tab => {
                                const active = viewMode === tab.id;
                                return (
                                    <TouchableOpacity
                                        key={tab.id}
                                        style={[styles.viewTab, active && styles.viewTabActive]}
                                        onPress={() => setViewMode(tab.id)}
                                        activeOpacity={0.8}
                                        accessibilityRole="tab"
                                        accessibilityState={{ selected: active }}
                                    >
                                        <BotanicalIcon
                                            name={tab.icon}
                                            size={13}
                                            color={active ? Colors.cream : Colors.primaryGreen}
                                        />
                                        <Text style={[styles.viewTabText, active && styles.viewTabTextActive]} numberOfLines={1}>
                                            {tab.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>

                        {viewMode === 'calendar' ? (
                            <ActionCalendar crops={planResult.supported} gardenProfile={gardenFarmProfile} />
                        ) : viewMode === 'seeds' ? (
                            <SeedShoppingList crops={planResult.supported} />
                        ) : viewMode === 'yield' ? (
                            <YieldForecast crops={planResult.supported} />
                        ) : (
                            <ScrollView
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 140 + insets.bottom }}
                                style={Platform.OS === 'web' ? { overflowY: 'auto', flex: 1 } : { flex: 1 }}
                            >
                                <ResponsiveGrid
                                    items={planResult.supported}
                                    keyExtractor={(item) => item.cropId}
                                    minItemWidth={270}
                                    minColumns={1}
                                    maxColumns={4}
                                    gap={Spacing.md}
                                    renderItem={(item) => <ReportCard item={item} />}
                                />

                                <View style={styles.disclaimer}>
                                    <BotanicalIcon name="info" size={15} color={Colors.primaryGreen} style={{ marginTop: 2 }} />
                                    <Text style={styles.disclaimerText}>
                                        <Text style={{ fontFamily: FontFamily.sansBold, color: Colors.textPrimary }}>Estimates, not guarantees.</Text> Quantities are based on average household consumption and typical backyard yields. Your results will vary based on sun exposure, soil quality, seed age, climate, and how your family eats.
                                    </Text>
                                </View>

                                <View style={styles.goodLuck}>
                                    <View style={styles.goodLuckIcon}>
                                        <BotanicalIcon name="sun" size={26} color={Colors.primaryGreen} />
                                    </View>
                                    <Text style={styles.goodLuckTitle}>Good Luck Gardening!</Text>
                                    <Text style={styles.goodLuckSub}>Happy planting this season.</Text>
                                </View>
                            </ScrollView>
                        )}

                        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
                            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                                <View style={{ flex: 1 }}>
                                    <ActionButton
                                        label="Edit"
                                        icon="edit-2"
                                        variant="secondary"
                                        onPress={() => setShowReport(false)}
                                        fullWidth
                                    />
                                </View>
                                <View style={{ flex: 2 }}>
                                    <ActionButton
                                        label="Export PDF"
                                        icon="download"
                                        variant="primary"
                                        onPress={handleExport}
                                        fullWidth
                                    />
                                </View>
                            </View>
                        </View>
                    </View>
                )}

            </Animated.View>

            <UpgradeModal
                visible={upgradeVisible}
                blockedBy={upgradeBlockedBy}
                onDismiss={() => setUpgradeVisible(false)}
                onUpgrade={() => { setUpgradeVisible(false); navigation.navigate('Pricing'); }}
            />
        </View>
    );
}

function SummaryCell({ label, value }) {
    return (
        <View style={styles.sumCell}>
            <Text style={styles.sumValue}>{value}</Text>
            <Text style={styles.sumLabel}>{label}</Text>
        </View>
    );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...Platform.select({ web: { maxHeight: '100dvh' } }),
    },

    // ── Header ────────────────────────────────────────────────────────────────
    header: {
        backgroundColor: Colors.primaryGreen,
        paddingHorizontal: Spacing.lg,
        paddingBottom: Spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: Colors.deepForest,
    },
    backBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.22)',
    },
    stepLabel: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
        fontSize: 10,
    },
    heading: {
        fontFamily: FontFamily.display,
        fontSize: 22,
        lineHeight: 28,
        color: Colors.cream,
    },
    countBadge: {
        backgroundColor: Colors.accentBg,
        minWidth: 28,
        height: 28,
        borderRadius: 14,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    countBadgeText: {
        color: Colors.textInverse,
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        fontVariant: ['tabular-nums'],
    },
    feedbackBtn: {
        backgroundColor: 'rgba(245,245,220,0.14)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: Radius.full,
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.24)',
    },
    feedbackBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 11,
        color: Colors.cream,
    },

    progressWrap: {
        backgroundColor: Colors.surface,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },

    narrowInner: {
        width: '100%',
        maxWidth: Layout.narrowMaxWidth,
        alignSelf: 'center',
        gap: Spacing.sm + 2,
    },

    // ── Step 1 form ───────────────────────────────────────────────────────────
    formScroll: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
    },
    sectionTitle: {
        ...TypeScale.eyebrow,
        color: Colors.primaryGreen,
        marginBottom: 2,
    },
    optionalTag: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 11,
        color: Colors.textSecondary,
        textTransform: 'none',
    },
    sectionHint: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        lineHeight: 19,
        marginBottom: 4,
    },
    divider: {
        height: 1,
        backgroundColor: Colors.borderDecorative,
        marginVertical: Spacing.sm,
    },

    dimRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm + 4,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        gap: Spacing.sm,
    },
    dimRowStacked: {
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: Spacing.xs + 2,
    },
    dimLabel: { flex: 1 },
    dimLabelStacked: {
        flexGrow: 0,
        flexShrink: 0,
        flexBasis: 'auto',
        width: '100%',
    },
    dimLabelText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 15,
        color: Colors.textPrimary,
    },
    dimHint: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        marginTop: 2,
    },
    dimField: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    dimFieldStacked: {
        width: '100%',
    },
    dimInput: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.primaryGreen,
        minWidth: 72,
        textAlign: 'right',
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        borderRadius: Radius.sm,
        backgroundColor: Colors.canvas,
        fontVariant: ['tabular-nums'],
    },
    dimInputStacked: {
        flex: 1,
        textAlign: 'left',
    },
    dimSuffix: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 13,
        color: Colors.textSecondary,
        minWidth: 20,
    },
    presetRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: Spacing.xs + 2,
        marginBottom: 4,
    },
    presetLabel: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textSecondary,
    },
    presetChip: {
        minHeight: 36,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: Radius.full,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.surface,
        justifyContent: 'center',
        alignItems: 'center',
    },
    presetChipActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    presetChipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    presetChipTextActive: {
        color: Colors.cream,
    },

    toggleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm + 4,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        gap: Spacing.sm,
    },
    sectionSubheader: {
        paddingVertical: 4,
    },
    stepperRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm + 2,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        gap: Spacing.sm,
    },
    stepper: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    stepperBtn: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stepperVal: {
        minWidth: 28,
        textAlign: 'center',
        fontFamily: FontFamily.sansBold,
        fontSize: 17,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },

    segRow: { flexDirection: 'row', gap: 6 },
    segBtn: {
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: Radius.full,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.canvas,
    },
    segBtnActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    segBtnText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    segBtnTextActive: { color: Colors.cream },

    areaPreview: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: Colors.selectedBg,
        borderRadius: Radius.sm,
        padding: Spacing.sm + 2,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    areaPreviewText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    areaOverLimit: { color: Colors.accentText, fontFamily: FontFamily.sansBold },

    tierNote: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        backgroundColor: Colors.inset,
        borderRadius: Radius.sm,
        padding: Spacing.sm + 2,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    tierNoteText: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        lineHeight: 18,
    },

    locationInput: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        paddingHorizontal: Spacing.sm + 4,
        paddingVertical: 6,
        gap: 8,
    },
    locationTextInput: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
        paddingVertical: 8,
    },
    locationGoBtn: {
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.sm,
        width: 36,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
    },
    locationError: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.dangerText,
    },
    zoneBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: Colors.successBg,
        borderRadius: Radius.sm,
        paddingHorizontal: Spacing.md,
        paddingVertical: 9,
        borderWidth: 1,
        borderColor: 'rgba(35,83,39,0.2)',
    },
    zoneBadgeText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.successText,
    },
    zonePickerLabel: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textSecondary,
        textAlign: 'center',
        marginTop: 4,
    },
    zoneChipsContent: {
        gap: 6,
        paddingVertical: 4,
    },
    zoneChip: {
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: Radius.sm,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.surface,
    },
    zoneChipActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    zoneChipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    zoneChipTextActive: { color: Colors.cream },

    previewSummaryCard: {
        padding: Spacing.md + 2,
        marginTop: Spacing.xs,
    },
    previewSummaryRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
    },
    previewSumStat: {
        flex: 1,
        alignItems: 'center',
        gap: 2,
    },
    previewSumVal: {
        fontFamily: FontFamily.sansBold,
        fontSize: 20,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    previewSumLbl: {
        ...TypeScale.eyebrow,
        fontSize: 9,
        color: Colors.textSecondary,
    },
    previewSumDivider: {
        width: 1,
        height: 36,
        backgroundColor: Colors.borderDecorative,
    },
    previewSumHint: {
        marginTop: Spacing.sm,
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        textAlign: 'center',
    },

    noBedsBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: Colors.accentSoft,
        borderRadius: Radius.sm,
        padding: Spacing.md,
        borderLeftWidth: 3,
        borderLeftColor: Colors.accentBg,
    },
    noBedsText: {
        flex: 1,
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.accentText,
        lineHeight: 17,
    },
    dimErrorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: Colors.dangerBg,
        borderRadius: Radius.sm,
        borderLeftWidth: 3,
        borderLeftColor: Colors.dangerText,
        padding: Spacing.md,
    },
    dimErrorText: {
        flex: 1,
        fontFamily: FontFamily.sansMedium,
        fontSize: 13,
        color: Colors.dangerText,
        lineHeight: 18,
    },

    // ── Step 2 Results ────────────────────────────────────────────────────────
    resultsScroll: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
    },
    statsRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
    },
    statTile: {
        flex: 1,
        alignItems: 'center',
        padding: Spacing.md,
        gap: 4,
    },
    statTileWide: { flex: 1 },
    statIconWrap: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 2,
    },
    statValue: {
        fontFamily: FontFamily.sansBold,
        fontSize: 18,
        color: Colors.primaryGreen,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    statSub: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 11,
        color: Colors.textSecondary,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    statLabel: {
        ...TypeScale.eyebrow,
        fontSize: 9,
        color: Colors.textSecondary,
        textAlign: 'center',
    },

    infoCard: {
        padding: Spacing.lg,
        gap: Spacing.xs,
    },
    infoCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        marginBottom: Spacing.xs,
    },
    infoCardTitle: {
        ...TypeScale.cardTitle,
        color: Colors.textPrimary,
    },
    infoRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    infoLabel: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
    },
    infoValue: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    soilRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
    soilNote: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        lineHeight: 17,
        marginTop: Spacing.xs,
    },

    compactSettingsToggle: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 42,
        paddingHorizontal: Spacing.md,
        paddingVertical: 8,
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: Spacing.sm,
    },
    compactSettingsSummary: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        flex: 1,
        minWidth: 0,
    },
    compactSettingsText: {
        flex: 1,
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    compactSettingsRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
    },
    compactSettingsCount: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },

    // ── Step 3 Crop selection ─────────────────────────────────────────────────
    familyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm + 4,
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: Spacing.sm,
    },
    familyTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        color: Colors.textPrimary,
    },
    familyHint: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
    },
    stepperValue: {
        fontFamily: FontFamily.sansBold,
        fontSize: 20,
        color: Colors.primaryGreen,
        minWidth: 38,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    spaceReminder: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: Colors.inset,
        paddingHorizontal: Spacing.lg,
        paddingVertical: 7,
    },
    spaceReminderText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    zoneBadgeStep3: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginHorizontal: Spacing.lg,
        marginTop: Spacing.xs,
        marginBottom: 4,
        backgroundColor: Colors.selectedBg,
        borderRadius: Radius.sm,
        paddingHorizontal: Spacing.sm + 2,
        paddingVertical: 7,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    zoneBadgeStep3Text: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    zoneBadgeStep3Absent: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginHorizontal: Spacing.lg,
        marginTop: Spacing.xs,
        marginBottom: 4,
        backgroundColor: Colors.accentSoft,
        borderRadius: Radius.sm,
        paddingHorizontal: Spacing.sm + 2,
        paddingVertical: 7,
        borderWidth: 1,
        borderColor: 'rgba(153,64,0,0.18)',
    },
    zoneBadgeStep3AbsentText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.accentText,
    },
    tierBar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: Colors.selectedBg,
        paddingHorizontal: Spacing.lg,
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    tierBarText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    tierBarCount: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },

    searchRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: Spacing.lg,
        marginVertical: Spacing.sm,
        borderRadius: Radius.md,
        backgroundColor: Colors.surface,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
    },
    searchInput: {
        flex: 1,
        paddingHorizontal: Spacing.sm,
        paddingVertical: 10,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
    },
    grid: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.xs,
    },

    // ── Step 3 Report ─────────────────────────────────────────────────────────
    summaryBar: {
        flexDirection: 'row',
        backgroundColor: Colors.deepForest,
        paddingVertical: Spacing.sm + 2,
        paddingHorizontal: Spacing.md,
        justifyContent: 'space-around',
        alignItems: 'center',
    },
    sumCell: { alignItems: 'center', flex: 1 },
    sumValue: {
        fontFamily: FontFamily.sansBold,
        fontSize: 18,
        color: Colors.cream,
        fontVariant: ['tabular-nums'],
    },
    sumLabel: {
        ...TypeScale.eyebrow,
        fontSize: 9,
        color: Colors.warmTan,
        letterSpacing: 0.8,
    },
    sumDiv: { width: 1, height: 28, backgroundColor: 'rgba(245,245,220,0.2)' },
    compatNote: {
        backgroundColor: Colors.inset,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    compatNoteText: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        lineHeight: 17,
    },

    viewTabBarScroll: {
        flexGrow: 0,
        flexShrink: 0,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        backgroundColor: Colors.surface,
    },
    viewTabBar: {
        flexDirection: 'row',
        flexGrow: 1,
        paddingHorizontal: Spacing.md,
        paddingVertical: 10,
        gap: 8,
        alignItems: 'center',
    },
    viewTab: {
        flexGrow: 1,
        flexShrink: 0,
        flexDirection: 'row',
        gap: 5,
        minHeight: 40,
        paddingVertical: 9,
        paddingHorizontal: 14,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: Colors.borderDecorative,
        backgroundColor: Colors.canvas,
    },
    viewTabActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    viewTabText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    viewTabTextActive: { color: Colors.cream },

    reportCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    reportCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        backgroundColor: Colors.primaryGreen,
        paddingVertical: Spacing.sm + 2,
        paddingHorizontal: Spacing.md,
    },
    reportCropImg: { width: 38, height: 38, borderRadius: Radius.sm },
    reportEmoji: { fontSize: 28 },
    reportCropName: {
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        color: Colors.cream,
    },
    reportVariety: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.warmTan,
        marginTop: 1,
    },
    reportMetrics: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        paddingVertical: 10,
        paddingHorizontal: Spacing.sm,
        backgroundColor: Colors.inset,
    },
    metricPill: { alignItems: 'center', flex: 1, gap: 2 },
    metricValue: {
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    metricLabel: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 9,
        color: Colors.textSecondary,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        textAlign: 'center',
    },
    reportDivider: { height: 1, backgroundColor: Colors.borderDecorative },
    reportFacts: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm + 2, gap: 5 },
    factRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    factLabel: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        flex: 1,
    },
    factValue: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.textPrimary,
        textAlign: 'right',
        flexShrink: 1,
        maxWidth: '58%',
        fontVariant: ['tabular-nums'],
    },
    factValueHighlight: { color: Colors.primaryGreen },
    reportNoteRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 6,
        paddingHorizontal: Spacing.md,
        paddingBottom: Spacing.md,
    },
    reportNote: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 11,
        color: Colors.textSecondary,
        lineHeight: 16,
    },
    successionCallout: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        backgroundColor: Colors.accentSoft,
        borderLeftWidth: 3,
        borderLeftColor: Colors.accentBg,
        marginHorizontal: Spacing.md,
        marginBottom: Spacing.sm,
        borderRadius: Radius.sm,
        paddingVertical: 8,
        paddingHorizontal: 10,
    },
    successionText: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 11,
        color: Colors.accentText,
        lineHeight: 16,
    },

    disclaimer: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: Spacing.sm,
        marginTop: Spacing.lg,
        padding: Spacing.md,
        backgroundColor: Colors.inset,
        borderRadius: Radius.md,
        borderLeftWidth: 3,
        borderLeftColor: Colors.primaryGreen,
    },
    disclaimerText: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        lineHeight: 18,
    },
    goodLuck: {
        alignItems: 'center',
        paddingVertical: Spacing.xl,
        gap: Spacing.xs + 2,
    },
    goodLuckIcon: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: Spacing.xs,
    },
    goodLuckTitle: {
        fontFamily: FontFamily.display,
        fontSize: 24,
        color: Colors.primaryGreen,
    },
    goodLuckSub: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 14,
        color: Colors.textSecondary,
    },

    footer: {
        position: 'absolute',
        bottom: 0, left: 0, right: 0,
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.md,
        backgroundColor: Colors.surface,
        borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative,
        ...Elevation.card,
    },
});
