/**
 * FamilyPlannerScreen.js
 * ══════════════════════
 * Three-step wizard for the "Feed My Family" flow.
 *
 * Step 0 — Location
 * Step 1 — Setup (settings bar + crop selection grid via ResponsiveGrid)
 * Step 2 — Report (Cards / Calendar / Seeds / Yield tabs + exports)
 */
import React, { useState, useRef, useEffect } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity,
    ScrollView, TextInput,
    Animated, Platform, useWindowDimensions, Alert,
    ActivityIndicator, Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    PlanColors as Colors, FontFamily, Spacing, Radius, Elevation,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import {
    ActionMenu, BotanicalIcon, ActionButton, SurfaceCard, ResponsiveGrid, StepProgressRail, ScreenHeader,
} from '../components/ui';
import { checkFamilyGate, LIMITS, TIER, getActiveTier, BETA_MODE } from '../services/tierLimits';
import { calculateGardenPlan, getCropEarliestActionOffset } from '../services/homeGardenCalculator';
import { fetchFarmProfile } from '../services/climateService';
import PlantingPlan from '../components/PlantingPlan';
import UpgradeModal from '../components/UpgradeModal';
import CategorySidebar from '../components/CategorySidebar';
import { MEGA_CATEGORIES } from '../components/MegaMenuBar';
import { exportFamilyPlan } from '../services/planExporter';
import SharedCropCard from '../components/SharedCropCard';
import LocationStep from '../components/LocationStep';
import CROPS_DATA from '../data/crops.json';
import { loadSharedLocation, saveSharedLocation } from '../services/persistence';

function toFamilyGardenProfile(profile) {
    if (!profile) return null;
    if (profile._raw && profile.frostFreeDays !== undefined) return profile;
    const raw = profile._raw ?? profile;
    return {
        address:        raw.address ?? profile.address ?? 'Location set',
        frostFreeDays:  raw.frost_free_days ?? profile.frostFreeDays,
        lastFrostDate:  raw.last_frost_date ?? profile.lastFrostDate,
        firstFrostDate: raw.first_frost_date ?? profile.firstFrostDate,
        usdaZone:       raw.usda_zone ?? profile.usdaZone,
        _raw: raw,
    };
}

const FLOWER_CATEGORY = MEGA_CATEGORIES.find(cat => cat.label === 'Flowers');
const FLOWER_FILTER_LABELS = new Set([
    'Flowers',
    ...(FLOWER_CATEGORY?.subcategories?.map(s => s.label) ?? []),
]);

// ─── Full PDF monthly cap ────────────────────────────────────────────────────
const FULL_PDF_MONTHLY_LIMIT = 10;
const PDF_USAGE_KEY = 'acrelogic_pdf_usage';

function getPdfUsage() {
    try {
        const monthKey = new Date().toISOString().slice(0, 7);
        const raw = localStorage.getItem(PDF_USAGE_KEY);
        const saved = raw ? JSON.parse(raw) : {};
        const count = saved.month === monthKey ? (saved.count ?? 0) : 0;
        return { count, remaining: FULL_PDF_MONTHLY_LIMIT - count, monthKey };
    } catch {
        return null;
    }
}
function incrementPdfUsage(monthKey, currentCount) {
    try {
        localStorage.setItem(PDF_USAGE_KEY, JSON.stringify({
            month: monthKey,
            count: currentCount + 1,
        }));
    } catch {}
}

// ─── Crop Data ────────────────────────────────────────────────────────────────
const CROPS = CROPS_DATA.crops ?? [];
const PLANTABLE_CROPS = CROPS;

// ─── Calendar off-season / raw-date helper ────────────────────────────────────
const MONTH_INDEX = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
    jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function parseDisplayDateToIso(displayStr, fallbackYear) {
    if (!displayStr || typeof displayStr !== 'string') return null;
    const match = displayStr.trim().match(/^([A-Za-z]+)\s+(\d{1,2})/);
    if (!match) return null;
    const m = MONTH_INDEX[match[1].toLowerCase()];
    const d = parseInt(match[2], 10);
    if (!m || !d || d < 1 || d > 31) return null;
    return `${fallbackYear}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function shiftIsoByYears(isoStr, yearDelta) {
    if (!isoStr || typeof isoStr !== 'string' || !yearDelta) return isoStr ?? null;
    const match = isoStr.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return isoStr;
    const nextYear = parseInt(match[1], 10) + yearDelta;
    const mm = match[2];
    let dd = match[3];
    if (mm === '02' && dd === '29') {
        const isLeap = (nextYear % 4 === 0 && nextYear % 100 !== 0) || nextYear % 400 === 0;
        if (!isLeap) dd = '28';
    }
    return `${nextYear}-${mm}-${dd}`;
}

function prepareCalendarProps(crops, gardenProfile) {
    const rawProfile = gardenProfile?._raw ?? (gardenProfile ? {
        address: gardenProfile.address ?? null,
        last_frost_date: gardenProfile.lastFrostDate ?? gardenProfile.last_frost_date ?? null,
        first_frost_date: gardenProfile.firstFrostDate ?? gardenProfile.first_frost_date ?? null,
        frost_free_days: gardenProfile.frostFreeDays ?? gardenProfile.frost_free_days ?? null,
        usda_zone: gardenProfile.usdaZone ?? gardenProfile.usda_zone ?? null,
    } : null);

    if (!rawProfile) return { calendarCrops: crops, calendarProfile: null };

    const todayIso = new Date().toISOString().slice(0, 10);
    const todayYear = parseInt(todayIso.slice(0, 4), 10);
    const firstFrostIso = rawProfile.first_frost_date ? String(rawProfile.first_frost_date).slice(0, 10) : null;
    const lastFrostIso = rawProfile.last_frost_date ? String(rawProfile.last_frost_date).slice(0, 10) : null;

    // Roll past-season frost windows forward to the upcoming growing season so
    // ActionCalendar's viability filter doesn't mute every crop in off-season planning.
    let yearDelta = 0;
    if (firstFrostIso && firstFrostIso < todayIso) {
        yearDelta = Math.max(1, todayYear - parseInt(firstFrostIso.slice(0, 4), 10));
        while (shiftIsoByYears(firstFrostIso, yearDelta) < todayIso) {
            yearDelta += 1;
        }
    }

    const calendarProfile = yearDelta > 0
        ? {
            ...rawProfile,
            last_frost_date: shiftIsoByYears(lastFrostIso, yearDelta),
            first_frost_date: shiftIsoByYears(firstFrostIso, yearDelta),
        }
        : rawProfile;

    const targetYear = calendarProfile.last_frost_date
        ? parseInt(String(calendarProfile.last_frost_date).slice(0, 4), 10)
        : todayYear + yearDelta;

    const calendarCrops = (crops ?? []).map(crop => {
        const baseIndoor = crop.indoorSeedDateRaw ?? parseDisplayDateToIso(crop.indoorSeedDate, targetYear - yearDelta);
        const baseSow = crop.directSowDateRaw ?? parseDisplayDateToIso(crop.directSowDate, targetYear - yearDelta);
        const baseTransplant = crop.transplantDateRaw ?? parseDisplayDateToIso(crop.transplantDate, targetYear - yearDelta);
        const baseHarvestStart = crop.harvestStartDateRaw ?? null;
        const baseHarvestEnd = crop.harvestEndDateRaw ?? null;

        if (!yearDelta && crop.indoorSeedDateRaw === baseIndoor && crop.directSowDateRaw === baseSow && crop.transplantDateRaw === baseTransplant) {
            return crop;
        }

        return {
            ...crop,
            indoorSeedDateRaw: yearDelta > 0 ? shiftIsoByYears(baseIndoor, yearDelta) : baseIndoor,
            directSowDateRaw: yearDelta > 0 ? shiftIsoByYears(baseSow, yearDelta) : baseSow,
            transplantDateRaw: yearDelta > 0 ? shiftIsoByYears(baseTransplant, yearDelta) : baseTransplant,
            harvestStartDateRaw: yearDelta > 0 ? shiftIsoByYears(baseHarvestStart, yearDelta) : baseHarvestStart,
            harvestEndDateRaw: yearDelta > 0 ? shiftIsoByYears(baseHarvestEnd, yearDelta) : baseHarvestEnd,
            recommendBuyStarts: yearDelta > 0 ? false : crop.recommendBuyStarts,
            successionDates: Array.isArray(crop.successionDates)
                ? crop.successionDates.map(s => ({
                    ...s,
                    dateRaw: yearDelta > 0 ? shiftIsoByYears(s.dateRaw, yearDelta) : s.dateRaw,
                }))
                : crop.successionDates,
        };
    });

    return { calendarCrops, calendarProfile };
}

// ─── Compact Settings Bar (location + family size + growing goal) ────────────
function SettingsBar({
    gardenProfile,
    onProfileFetched,
    familySize,
    onAdjustFamily,
    onSetFamily,
    limits,
    selectedCount,
    coveragePct,
    onCoverageChange,
    coverageSteps,
    isCompact = false,
}) {
    const [modalVisible, setModalVisible] = useState(false);
    const [expanded, setExpanded] = useState(!isCompact);
    const [address, setAddress] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError]     = useState(null);
    const [familyDraft, setFamilyDraft] = useState(String(familySize));

    React.useEffect(() => { setFamilyDraft(String(familySize)); }, [familySize]);
    React.useEffect(() => {
        if (!isCompact) setExpanded(true);
    }, [isCompact]);

    const handleAnalyze = async () => {
        if (address.trim().length < 3) return;
        setLoading(true);
        setError(null);
        try {
            const raw = await fetchFarmProfile(address.trim());
            onProfileFetched({
                address: raw.address ?? address,
                frostFreeDays:   raw.frost_free_days,
                lastFrostDate:   raw.last_frost_date,
                firstFrostDate:  raw.first_frost_date,
                usdaZone:        raw.usda_zone,
                _raw: raw,
            });
            setModalVisible(false);
            setAddress('');
        } catch {
            setError('Could not fetch climate data. Try a different zip.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            {isCompact && (
                <TouchableOpacity
                    style={styles.compactSettingsToggle}
                    onPress={() => setExpanded(prev => !prev)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                >
                    <View style={styles.compactSettingsLeft}>
                        <BotanicalIcon name="sliders" size={14} color={Colors.primaryGreen} />
                        <Text style={styles.compactSettingsText} numberOfLines={1}>
                            {(gardenProfile?.address ?? 'Add location')} · Family {familySize} · {coveragePct ?? 100}%
                        </Text>
                    </View>
                    <View style={styles.compactSettingsRight}>
                        <Text style={styles.compactSettingsCount}>
                            {Number.isFinite(limits.maxCropsSelected)
                                ? `${selectedCount}/${limits.maxCropsSelected}`
                                : `${selectedCount}`}
                        </Text>
                        <BotanicalIcon
                            name={expanded ? 'chevron-up' : 'chevron-down'}
                            size={16}
                            color={Colors.primaryGreen}
                        />
                    </View>
                </TouchableOpacity>
            )}

            {(!isCompact || expanded) && (
                <>
                    {/* ── Row 1: location + family size + crop count ── */}
                    <View style={[styles.settingsBar, isCompact && styles.settingsBarCompact]}>
                        <TouchableOpacity
                            style={[styles.settingsLocationPill, isCompact && styles.settingsLocationPillCompact]}
                            onPress={() => setModalVisible(true)}
                            activeOpacity={0.75}
                        >
                            <BotanicalIcon name="map-pin" size={14} color={Colors.primaryGreen} />
                            <Text style={styles.settingsLocationText} numberOfLines={isCompact ? 2 : 1}>
                                {gardenProfile ? (gardenProfile.address ?? 'Location set') : 'Add location'}
                            </Text>
                        </TouchableOpacity>

                        {!isCompact && <View style={styles.settingsDivider} />}

                        <View style={styles.settingsFamilyRow}>
                            <BotanicalIcon name="users" size={14} color={Colors.textSecondary} />
                            <TouchableOpacity
                                style={styles.settingsStepBtn}
                                onPress={() => onAdjustFamily(-1)}
                                accessibilityRole="button"
                                accessibilityLabel="Decrease family size"
                            >
                                <BotanicalIcon name="minus" size={15} color={Colors.textInverse} />
                            </TouchableOpacity>
                            <TextInput
                                style={styles.settingsStepInput} accessibilityLabel="Family size"
                                value={familyDraft}
                                onChangeText={txt => setFamilyDraft(txt.replace(/[^0-9]/g, ''))}
                                onSubmitEditing={() => onSetFamily(parseInt(familyDraft, 10) || 1)}
                                onBlur={() => onSetFamily(parseInt(familyDraft, 10) || 1)}
                                keyboardType="number-pad"
                                inputMode="numeric"
                                returnKeyType="done"
                                selectTextOnFocus
                                textAlign="center"
                            />
                            <TouchableOpacity
                                style={styles.settingsStepBtn}
                                onPress={() => onAdjustFamily(+1)}
                                accessibilityRole="button"
                                accessibilityLabel="Increase family size"
                            >
                                <BotanicalIcon name="plus" size={15} color={Colors.textInverse} />
                            </TouchableOpacity>
                        </View>

                        {!isCompact && <View style={styles.settingsDivider} />}

                        <Text style={styles.settingsCropCount}>
                            {Number.isFinite(limits.maxCropsSelected)
                                ? `${selectedCount}/${limits.maxCropsSelected} crops`
                                : `${selectedCount} selected`}
                        </Text>
                    </View>

                    {/* ── Row 2: Growing Goal segmented control ── */}
                    <View style={styles.coverageBar}>
                        <Text style={styles.coverageLabel}>Growing Goal:</Text>
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.coverageSteps}
                            style={{ flex: 1 }}
                        >
                            {(coverageSteps ?? [10,20,30,40,50,60,70,80,90,100]).map(step => {
                                const isActive = step === (coveragePct ?? 100);
                                return (
                                    <TouchableOpacity
                                        key={step}
                                        style={[styles.coverageStep, isActive && styles.coverageStepActive]}
                                        onPress={() => onCoverageChange && onCoverageChange(step)}
                                        activeOpacity={0.75}
                                    >
                                        <Text style={[styles.coverageStepText, isActive && styles.coverageStepTextActive]}>
                                            {step}%
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>
                </>
            )}

            {/* ── Location Modal ── */}
            {modalVisible && (
                <View style={styles.locationModalScrim}>
                    <SurfaceCard variant="plan" style={styles.locationModal}>
                        <View style={styles.locationModalTitleRow}>
                            <BotanicalIcon name="map-pin" size={18} color={Colors.primaryGreen} />
                            <Text style={styles.locationModalTitle}>Where is your garden?</Text>
                        </View>
                        <Text style={styles.locationModalHint}>Enter zip or address for exact planting dates</Text>
                        <View style={styles.locationInputRow}>
                            <TextInput
                                style={styles.locationInput}
                                value={address}
                                onChangeText={setAddress}
                                placeholder="e.g. 97201 or Portland, OR"
                                placeholderTextColor={Colors.textSecondary}
                                onSubmitEditing={handleAnalyze}
                                returnKeyType="search"
                                autoCapitalize="words"
                                autoFocus
                            />
                            <TouchableOpacity
                                style={[styles.locationBtn, (address.length < 3 || loading) && styles.locationBtnDisabled]}
                                onPress={handleAnalyze}
                                disabled={address.length < 3 || loading}
                            >
                                {loading ? (
                                    <ActivityIndicator size="small" color={Colors.disabledText} />
                                ) : (
                                    <View style={styles.locationBtnInner}>
                                        <Text style={[styles.locationBtnText, address.length < 3 && { color: Colors.disabledText }]}>Look up</Text>
                                        <BotanicalIcon name="arrow-right" size={14} color={address.length < 3 ? Colors.disabledText : Colors.textInverse} />
                                    </View>
                                )}
                            </TouchableOpacity>
                        </View>
                        {error ? <Text style={styles.locationError}>{error}</Text> : null}
                        <TouchableOpacity
                            style={styles.locationModalCancel}
                            onPress={() => { setModalVisible(false); setError(null); }}
                        >
                            <Text style={styles.locationModalCancelText}>Cancel</Text>
                        </TouchableOpacity>
                    </SurfaceCard>
                </View>
            )}
        </>
    );
}

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function FamilyPlannerScreen({ navigation, route }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const { width } = useWindowDimensions();
    const isDesktop = width >= 1024;
    const isCompactSettings = width < 600;
    // ── Persistence keys ───────────────────────────────────────────────────
    const STORAGE_KEY_FAMILY   = 'acrelogic_family_planner_familySize';
    const STORAGE_KEY_CROPS    = 'acrelogic_family_planner_selectedIds';
    const STORAGE_KEY_PLAN     = 'acrelogic_family_planner_planResult';
    const STORAGE_KEY_EXCLUDED = 'acrelogic_family_planner_excludedIds';
    const STORAGE_KEY_GARDEN   = 'acrelogic_family_planner_gardenProfile';
    const STORAGE_KEY_COVERAGE = 'acrelogic_family_planner_coveragePct';
    const COVERAGE_STEPS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

    // ── State ──────────────────────────────────────────────────────────────
    // Smart re-entry: only start on step 2 if saved plan parses cleanly with supported array
    const initialPlanResult = (() => {
        try {
            if (typeof localStorage === 'undefined') return null;
            const saved = localStorage.getItem(STORAGE_KEY_PLAN);
            if (!saved) return null;
            const parsed = JSON.parse(saved);
            return parsed && Array.isArray(parsed.supported) ? parsed : null;
        } catch { return null; }
    })();
    const skipLocParam = Boolean(route?.params?.skipLocationStep);
    const initialProfileParam = route?.params?.initialProfile ?? null;
    const [step, setStep] = useState(
        initialPlanResult && !route?.params?.freshStart
            ? 2
            : (skipLocParam || initialProfileParam ? 1 : 0)
    );
    const [familySize, setFamilySize] = useState(() => {
        try {
            const saved = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_FAMILY);
            const n = saved ? parseInt(saved, 10) : 2;
            return Number.isFinite(n) && n >= 1 ? n : 2;
        } catch { return 2; }
    });
    const [selectedIds, setSelectedIds] = useState(() => {
        try {
            const saved = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_CROPS);
            return saved ? new Set(JSON.parse(saved)) : new Set();
        } catch { return new Set(); }
    });
    // IMPORTANT: filterFn is stored as { fn: Function } — NOT as a raw function to prevent React functional updater issues.
    const [filterObj, setFilterObj] = useState({ fn: () => true });
    const [activeFilterLabel, setActiveFilterLabel] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [upgradeModalVisible, setUpgradeModalVisible] = useState(false);
    const [upgradeBlockedBy, setUpgradeBlockedBy] = useState(null);
    const [newPlanModalVisible, setNewPlanModalVisible] = useState(false);
    const [gardenProfile, setGardenProfile] = useState(() => {
        if (initialProfileParam) return toFamilyGardenProfile(initialProfileParam);
        try {
            const saved = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_GARDEN);
            if (saved) return JSON.parse(saved);
        } catch {}
        const shared = loadSharedLocation();
        return shared ? toFamilyGardenProfile(shared) : null;
    });
    const [planResult, setPlanResult] = useState(() => initialPlanResult);
    const [viewMode, setViewMode] = useState('calendar');
    const [coveragePct, setCoveragePct] = useState(() => {
        try {
            const saved = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_COVERAGE);
            const n = saved ? parseInt(saved, 10) : 100;
            return [10,20,30,40,50,60,70,80,90,100].includes(n) ? n : 100;
        } catch { return 100; }
    });
    const [excludedCropIds, setExcludedCropIds] = useState(() => {
        try {
            const saved = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_EXCLUDED);
            return saved ? new Set(JSON.parse(saved)) : new Set();
        } catch { return new Set(); }
    });
    const [undoItem, setUndoItem] = useState(null);
    const undoTimerRef = useRef(null);
    const [pdfRemaining, setPdfRemaining] = useState(() => {
        if (Platform.OS !== 'web') return FULL_PDF_MONTHLY_LIMIT;
        const u = getPdfUsage();
        return u ? u.remaining : FULL_PDF_MONTHLY_LIMIT;
    });

    const slideAnim = useRef(new Animated.Value(0)).current;

    // Reset React state when ModeSelector or Quick-Start explicitly launches a fresh plan
    const freshStartToken = route?.params?.freshStart;
    useEffect(() => {
        if (!freshStartToken) return;
        const nextProfile = route?.params?.initialProfile ?? loadSharedLocation() ?? null;
        setStep(route?.params?.skipLocationStep ? 1 : 0);
        setPlanResult(null);
        setSelectedIds(new Set());
        setExcludedCropIds(new Set());
        setFamilySize(2);
        setGardenProfile(route?.params?.skipLocationStep && nextProfile ? toFamilyGardenProfile(nextProfile) : null);
        setCoveragePct(100);
        setFilterObj({ fn: () => true });
        setActiveFilterLabel('All');
        setSearchQuery('');
        navigation?.setParams?.({ freshStart: undefined });
    }, [freshStartToken]);

    // Sync updated location passed from the unified Quick-Start hub
    useEffect(() => {
        if (initialProfileParam) {
            setGardenProfile(toFamilyGardenProfile(initialProfileParam));
        }
    }, [initialProfileParam]);

    // ── Persist selections on every change ────────────────────────────────
    useEffect(() => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY_FAMILY, String(familySize));
            }
        } catch {}
    }, [familySize]);

    useEffect(() => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY_COVERAGE, String(coveragePct));
            }
        } catch {}
    }, [coveragePct]);

    useEffect(() => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY_CROPS, JSON.stringify([...selectedIds]));
            }
        } catch {}
    }, [selectedIds]);

    useEffect(() => {
        try {
            if (typeof localStorage !== 'undefined') {
                if (planResult) {
                    localStorage.setItem(STORAGE_KEY_PLAN, JSON.stringify(planResult));
                } else {
                    localStorage.removeItem(STORAGE_KEY_PLAN);
                }
            }
        } catch {}
    }, [planResult]);

    useEffect(() => {
        try {
            if (typeof localStorage !== 'undefined') {
                if (excludedCropIds.size > 0) {
                    localStorage.setItem(STORAGE_KEY_EXCLUDED, JSON.stringify([...excludedCropIds]));
                } else {
                    localStorage.removeItem(STORAGE_KEY_EXCLUDED);
                }
            }
        } catch {}
    }, [excludedCropIds]);

    useEffect(() => {
        try {
            if (typeof localStorage !== 'undefined') {
                if (gardenProfile) {
                    localStorage.setItem(STORAGE_KEY_GARDEN, JSON.stringify(gardenProfile));
                } else {
                    localStorage.removeItem(STORAGE_KEY_GARDEN);
                }
            }
        } catch {}
    }, [gardenProfile]);

    // ── Post-payment tier refresh ──────────────────────────────────────────
    const [activeTier, setActiveTierLocal] = useState(() => getActiveTier());
    useEffect(() => {
        setActiveTierLocal(getActiveTier());
    }, []);

    const limits = LIMITS[activeTier] ?? LIMITS[TIER.FREE];

    const isFlowerFilterActive = FLOWER_FILTER_LABELS.has(activeFilterLabel);
    const filteredCrops = PLANTABLE_CROPS
        .filter(filterObj.fn)
        .filter(c => isFlowerFilterActive || c.category !== 'Flower' || selectedIds.has(c.id))
        .filter(c => !searchQuery.trim() || c.name.toLowerCase().includes(searchQuery.toLowerCase()) || (c.variety ?? '').toLowerCase().includes(searchQuery.toLowerCase()))
        .sort((a, b) => {
            try {
                const offsetA = getCropEarliestActionOffset(a);
                const offsetB = getCropEarliestActionOffset(b);
                if (offsetA !== offsetB) return offsetA - offsetB;
            } catch { /* defensive */ }
            return a.name.localeCompare(b.name);
        });

    // ── Family size stepper ────────────────────────────────────────────────
    const adjustFamily = (delta) => {
        const next = Math.max(1, familySize + delta);
        const gate = checkFamilyGate({ familySize: next, cropCount: selectedIds.size });
        if (!gate.allowed) {
            if (gate.blockedBy === 'csaSize') {
                setUpgradeBlockedBy('csaSize');
                setUpgradeModalVisible(true);
            } else if (gate.blockedBy === 'familySize') {
                setUpgradeBlockedBy('familySize');
                setUpgradeModalVisible(true);
            }
            return;
        }
        setFamilySize(next);
    };

    const setFamily = (n) => {
        const next = Math.max(1, n);
        const gate = checkFamilyGate({ familySize: next, cropCount: selectedIds.size });
        if (!gate.allowed) {
            if (gate.blockedBy === 'csaSize') {
                setUpgradeBlockedBy('csaSize');
                setUpgradeModalVisible(true);
            } else if (gate.blockedBy === 'familySize') {
                setUpgradeBlockedBy('familySize');
                setUpgradeModalVisible(true);
            }
            return;
        }
        setFamilySize(next);
    };

    // ── Crop toggle with gate ──────────────────────────────────────────────
    const toggleCrop = (id) => {
        const next = new Set(selectedIds);
        if (next.has(id)) {
            next.delete(id);
            setSelectedIds(next);
            return;
        }
        const gate = checkFamilyGate({ familySize, cropCount: next.size + 1 });
        if (!gate.allowed && gate.blockedBy === 'cropCount') {
            setUpgradeBlockedBy('cropCount');
            setUpgradeModalVisible(true);
            return;
        }
        next.add(id);
        setSelectedIds(next);
    };

    // ── Generate plan and advance to Step 2 ───────────────────────────────
    const generatePlan = () => {
        const selectedCrops = CROPS.filter(c => selectedIds.has(c.id));
        const result = calculateGardenPlan(selectedCrops, familySize, gardenProfile?._raw ?? null, coveragePct);
        setPlanResult(result);
        setStep(2);
        if (!reducedMotion) {
            slideAnim.setValue(24);
            animateTiming(slideAnim, { toValue: 0, duration: DURATION.screen }, reducedMotion);
        } else {
            slideAnim.setValue(0);
        }
    };

    // ── Delete crop from plan + undo ──────────────────────────────────
    const deleteCropFromPlan = (cropId, cropName) => {
        setExcludedCropIds(prev => new Set([...prev, cropId]));
        setUndoItem({ id: cropId, name: cropName });
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        undoTimerRef.current = setTimeout(() => setUndoItem(null), 4000);
    };
    const undoDelete = () => {
        if (undoItem) {
            setExcludedCropIds(prev => {
                const next = new Set(prev);
                next.delete(undoItem.id);
                return next;
            });
            setUndoItem(null);
            if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        }
    };

    // ── Reset — wipe everything and start from scratch ────────────────────
    const handleReset = () => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem(STORAGE_KEY_FAMILY);
                localStorage.removeItem(STORAGE_KEY_CROPS);
                localStorage.removeItem(STORAGE_KEY_PLAN);
                localStorage.removeItem(STORAGE_KEY_EXCLUDED);
                localStorage.removeItem(STORAGE_KEY_GARDEN);
                localStorage.removeItem(STORAGE_KEY_COVERAGE);
            }
        } catch {}
        setSelectedIds(new Set());
        setFamilySize(2);
        setCoveragePct(100);
        setPlanResult(null);
        setGardenProfile(null);
        setViewMode('calendar');
        setExcludedCropIds(new Set());
        setUndoItem(null);
        setStep(0);
    };

    // ── Return to previous step ───────────────────────────────────────────
    const goBack = () => {
        if (step === 2) {
            setStep(1);
            if (!reducedMotion) {
                slideAnim.setValue(-18);
                animateTiming(slideAnim, { toValue: 0, duration: DURATION.screen }, reducedMotion);
            } else {
                slideAnim.setValue(0);
            }
        } else if (step === 1) {
            setStep(0);
        } else {
            navigation.goBack();
        }
    };

    // ── PDF export — free compact version ────────────────────────────────
    const handleExport = () => {
        if (!planResult) return;
        exportFamilyPlan(planResult, familySize).catch(err =>
            Alert.alert('Export failed', String(err?.message ?? err))
        );
    };

    // ── Full PDF — subscriber benefit with 10/month cap ───────────────────
    const handleFullExport = () => {
        if (!BETA_MODE && activeTier === TIER.FREE) {
            setUpgradeBlockedBy('fullPdf');
            setUpgradeModalVisible(true);
            return;
        }
        const usage = Platform.OS === 'web' ? getPdfUsage() : null;
        if (usage && usage.remaining <= 0) {
            Alert.alert(
                'Monthly limit reached',
                `You've generated ${FULL_PDF_MONTHLY_LIMIT} Full PDFs this month. Your limit resets on the 1st.`,
                [{ text: 'OK' }]
            );
            return;
        }
        if (usage) {
            incrementPdfUsage(usage.monthKey, usage.count);
            setPdfRemaining(r => Math.max(0, r - 1));
        }
        exportFamilyPlan(planResult, familySize).catch(err =>
            Alert.alert('Export failed', String(err?.message ?? err))
        );
    };

    // Shared search bar + ResponsiveGrid for Step 1
    const renderCropPicker = () => (
        <>
            <View dataSet={{ inputFrame: true }} style={[styles.searchRow, isDesktop && { marginHorizontal: Spacing.md, marginTop: Spacing.sm }]}>
                <BotanicalIcon name="search" size={16} color={Colors.textSecondary} style={{ marginLeft: 12 }} />
                <TextInput
                    style={styles.searchInput}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search crops..."
                    placeholderTextColor={Colors.textSecondary}
                    clearButtonMode="while-editing"
                />
                {searchQuery.length > 0 && (
                    <TouchableOpacity
                        onPress={() => setSearchQuery('')}
                        style={styles.headerTool}
                        accessibilityLabel="Clear search"
                    >
                        <BotanicalIcon name="x" size={16} color={Colors.textSecondary} />
                    </TouchableOpacity>
                )}
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                style={Platform.OS === 'web' ? { overflowY: 'auto', flex: 1 } : { flex: 1 }}
                contentContainerStyle={styles.grid}
                keyboardShouldPersistTaps="handled"
            >
                <ResponsiveGrid
                    items={filteredCrops}
                    keyExtractor={(item) => item.id}
                    minItemWidth={isDesktop ? 156 : 140}
                    minColumns={1}
                    maxColumns={isDesktop ? 8 : 4}
                    gap={Spacing.sm}
                    renderItem={(item, itemWidth) => (
                        <SharedCropCard
                            crop={item}
                            cardWidth={itemWidth}
                            selected={selectedIds.has(item.id)}
                            onPress={toggleCrop}
                            friendlyMode={true}
                        />
                    )}
                />
            </ScrollView>
        </>
    );

    const visibleReportCrops = planResult
        ? planResult.supported.filter(c => !excludedCropIds.has(c.cropId))
        : [];
    const { calendarCrops, calendarProfile } = prepareCalendarProps(visibleReportCrops, gardenProfile);

    // ─── Render ────────────────────────────────────────────────────────────
    return (
        <View style={styles.container}>
            {step === 2 && planResult ? (
                <PlantingPlan crops={visibleReportCrops} plan={planResult} calendarCrops={calendarCrops}
                    calendarProfile={calendarProfile} priceProfile={gardenProfile}
                    view={viewMode} onView={setViewMode} onBack={goBack} onHome={() => navigation.popToTop()}
                    onLocation={() => setStep(0)} onReset={() => setNewPlanModalVisible(true)}
                    onRemove={deleteCropFromPlan} undo={undoItem} onUndo={undoDelete}
                    exports={[
                        { label: 'Quick PDF · Free', icon: 'file-text', action: handleExport },
                        {
                            label: 'Full planting plan PDF',
                            icon: activeTier === TIER.FREE ? 'lock' : 'download',
                            detail: activeTier === TIER.FREE ? 'Subscribers only · Upgrade to unlock'
                                : pdfRemaining <= 0 ? 'Limit reached · Resets on the 1st'
                                : 'Printable · Exact dates · All crops · ' + pdfRemaining + ' of ' + FULL_PDF_MONTHLY_LIMIT + ' left this month',
                            disabled: activeTier !== TIER.FREE && pdfRemaining <= 0,
                            action: activeTier === TIER.FREE ? () => {
                                setUpgradeBlockedBy('fullPdf');
                                setUpgradeModalVisible(true);
                            } : handleFullExport,
                        },
                    ]} />
            ) : (
                <>
                    <ScreenHeader compact title={step === 0 ? 'Your location' : 'Feed my family'}
                        onBack={goBack} style={{ paddingTop: insets.top, paddingHorizontal: width < 520 ? 8 : 24 }}
                        rightAction={
                            <View style={styles.setupActions}>
                                {!(skipLocParam && step === 1) &&
                                    <StepProgressRail compact steps={['Location', 'Crops']} currentStep={step} />}
                                <TouchableOpacity accessibilityLabel="Home" accessibilityRole="button"
                                    onPress={() => navigation.popToTop()} style={styles.headerTool}>
                                    <BotanicalIcon name="home" color={Colors.primaryGreen} />
                                </TouchableOpacity>
                                <TouchableOpacity accessibilityLabel="Beta feedback" accessibilityRole="button"
                                    onPress={() => Linking.openURL('https://tally.so/r/68WBDA')} style={styles.headerTool}>
                                    <BotanicalIcon name="message-square" color={Colors.primaryGreen} />
                                </TouchableOpacity>
                            </View>
                        } />

                    {/* ── Animated body ── */}
                    <Animated.View style={[styles.body, { transform: [{ translateX: slideAnim }] }]}>

                        {/* ════════ STEP 0: LOCATION ════════ */}
                        {step === 0 && (
                            <LocationStep
                                title="Where is your garden?"
                                subtitle="We'll pull your local frost dates to calculate exact planting, seeding, and harvest dates."
                                onDone={(profile) => {
                                    if (profile) {
                                        saveSharedLocation(profile);
                                        setGardenProfile(toFamilyGardenProfile(profile));
                                    }
                                    setStep(1);
                                }}
                                onBack={() => navigation.goBack()}
                            />
                        )}

                        {/* ════════ STEP 1 ════════ */}
                        {step === 1 && (
                            <View style={{ flex: 1 }}>
                                <SettingsBar
                                    gardenProfile={gardenProfile}
                                    onProfileFetched={setGardenProfile}
                                    familySize={familySize}
                                    onAdjustFamily={adjustFamily}
                                    onSetFamily={setFamily}
                                    limits={limits}
                                    selectedCount={selectedIds.size}
                                    coveragePct={coveragePct}
                                    onCoverageChange={setCoveragePct}
                                    coverageSteps={COVERAGE_STEPS}
                                    isCompact={isCompactSettings}
                                />

                                {isDesktop ? (
                                    <View style={styles.desktopRow}>
                                        <CategorySidebar
                                            isMobile={false}
                                            activeLabel={activeFilterLabel}
                                            onFilterChange={({ label, filterFn }) => {
                                                setActiveFilterLabel(label);
                                                setFilterObj({ fn: filterFn });
                                            }}
                                        />
                                        <View style={styles.desktopMainContent}>
                                            {renderCropPicker()}
                                        </View>
                                    </View>
                                ) : (
                                    <View style={{ flex: 1 }}>
                                        <CategorySidebar
                                            isMobile={true}
                                            activeLabel={activeFilterLabel}
                                            onFilterChange={({ label, filterFn }) => {
                                                setActiveFilterLabel(label);
                                                setFilterObj({ fn: filterFn });
                                            }}
                                        />
                                        {renderCropPicker()}
                                    </View>
                                )}

                                {/* Sticky footer */}
                                <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
                                    <View style={styles.continueAction}>
                                        <ActionButton
                                            label={
                                                selectedIds.size === 0
                                                    ? 'Select at least 1 crop'
                                                    : width < 360 ? 'See my plan' : `See My Plan for ${selectedIds.size} Crop${selectedIds.size !== 1 ? 's' : ''}`
                                            }
                                            iconRight={selectedIds.size > 0 ? 'arrow-right' : undefined}
                                            variant="plan"
                                            onPress={generatePlan}
                                            disabled={selectedIds.size === 0}
                                            fullWidth
                                        />
                                    </View>
                                    {selectedIds.size > 0 && (
                                        <TouchableOpacity
                                            accessibilityRole="button"
                                            accessibilityLabel="Clear all crop selections"
                                            style={styles.clearAllBtn}
                                            onPress={() => {
                                                setSelectedIds(new Set());
                                                try {
                                                    if (typeof localStorage !== 'undefined')
                                                        localStorage.removeItem(STORAGE_KEY_CROPS);
                                                } catch {}
                                            }}
                                            activeOpacity={0.7}
                                        >
                                            <Text style={styles.clearAllText}>Clear all</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </View>
                        )}

                    </Animated.View>
                </>
            )}

            {/* ── Upgrade Modal ── */}
            <UpgradeModal
                visible={upgradeModalVisible}
                blockedBy={upgradeBlockedBy}
                onDismiss={() => setUpgradeModalVisible(false)}
                onUpgrade={() => {
                    setUpgradeModalVisible(false);
                    if (upgradeBlockedBy === 'csaSize') {
                        navigation.navigate('ModeSelector');
                    } else {
                        navigation.navigate('Pricing');
                    }
                }}
            />

            {newPlanModalVisible && (
                <ActionMenu title="Start a new plan?" close={() => setNewPlanModalVisible(false)}
                    items={[
                        { label: 'Market farmer', icon: 'compass', detail: 'Manage multiple plots or grow commercially.',
                            action: () => navigation.navigate('RoleSelector') },
                        { label: 'Multi-family plans', icon: 'users', detail: 'Save and share up to 5 garden plans with Pro.',
                            action: () => navigation.navigate('Pricing') },
                        { label: 'Replace current plan', icon: 'rotate-ccw', danger: true,
                            detail: 'Clear this plan and start fresh. Free accounts include one family plan.',
                            action: handleReset },
                    ]} />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...Platform.select({ web: { maxHeight: '100dvh' } }),
    },

    setupActions: { flexDirection: 'row', alignItems: 'center' },
    headerTool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    body: { flex: 1 },

    // ── Compact Settings Bar ──────────────────────────────────────────────────
    compactSettingsToggle: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 44,
        paddingHorizontal: Spacing.md,
        paddingVertical: 8,
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: Spacing.sm,
    },
    compactSettingsLeft: {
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
    settingsBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        paddingHorizontal: Spacing.lg,
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: 10,
    },
    settingsBarCompact: {
        flexWrap: 'wrap',
        paddingHorizontal: Spacing.md,
        justifyContent: 'space-between',
        rowGap: 8,
    },
    settingsLocationPill: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minWidth: 0,
        minHeight: 44,
    },
    settingsLocationPillCompact: {
        flexBasis: '100%',
        flexGrow: 0,
    },
    settingsLocationText: {
        flex: 1,
        fontFamily: FontFamily.sansMedium,
        fontSize: 13,
        color: Colors.primaryGreen,
    },
    settingsDivider: {
        width: 1,
        height: 20,
        backgroundColor: Colors.borderDecorative,
    },
    settingsFamilyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    settingsStepBtn: {
        width: 44,
        height: 44,
        borderRadius: Radius.control,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center',
        justifyContent: 'center',
    },
    settingsStepInput: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.textPrimary,
        minWidth: 44,
        maxWidth: 48,
        minHeight: 44,
        textAlign: 'center',
        borderBottomWidth: 1.5,
        borderBottomColor: Colors.borderControl,
        paddingHorizontal: 2,
        paddingVertical: 4,
        fontVariant: ['tabular-nums'],
        ...Platform.select({ web: { outline: 'none' } }),
    },
    settingsCropCount: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },

    // ── Growing Goal bar ──────────────────────────────────────────────────────
    coverageBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.canvas,
        paddingHorizontal: Spacing.md,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: 8,
    },
    coverageLabel: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.primaryGreen,
        flexShrink: 0,
    },
    coverageSteps: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingRight: Spacing.sm,
    },
    coverageStep: {
        minHeight: 44,
        minWidth: 48,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: Radius.control,
        borderWidth: 1,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    coverageStepActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    coverageStepText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    coverageStepTextActive: {
        color: Colors.textInverse,
        fontFamily: FontFamily.sansBold,
    },

    // ── Location Modal ────────────────────────────────────────────────────────
    locationModalScrim: {
        position: 'absolute',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: Colors.scrim,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        padding: Spacing.lg,
    },
    locationModal: {
        width: '100%',
        maxWidth: 460,
        gap: Spacing.sm + 2,
        ...Elevation.modal,
    },
    locationModalTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    locationModalTitle: {
        fontFamily: FontFamily.display,
        fontSize: 20,
        color: Colors.textPrimary,
    },
    locationModalHint: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
    },
    locationInputRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
        alignItems: 'center',
    },
    locationInput: {
        flex: 1,
        backgroundColor: Colors.canvas,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        borderRadius: Radius.sm,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
    },
    locationBtn: {
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.sm,
        paddingHorizontal: 14,
        paddingVertical: 11,
        minHeight: 44,
        justifyContent: 'center',
    },
    locationBtnDisabled: {
        backgroundColor: Colors.disabledBg,
    },
    locationBtnInner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    locationBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.textInverse,
    },
    locationError: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.dangerText,
    },
    locationModalCancel: {
        minHeight: 44,
        alignItems: 'center',
        paddingVertical: 8,
    },
    locationModalCancelText: {
        fontFamily: FontFamily.sansMedium,
        color: Colors.textSecondary,
        fontSize: 13,
    },

    // ── Search ────────────────────────────────────────────────────────────────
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
    searchInput: { minHeight:44,
        flex: 1,
        paddingHorizontal: Spacing.sm,
        paddingVertical: 10,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
    },

    // ── Crop grid ─────────────────────────────────────────────────────────────
    grid: {
        paddingBottom: 16,
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.xs,
    },

    // ── Footer ────────────────────────────────────────────────────────────────
    continueAction: { flex: 1, maxWidth: 440 },
    footer: {
        flexDirection: 'row-reverse',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 12,
        paddingTop: 8,
        backgroundColor: Colors.surface,
        borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    clearAllBtn: {
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
    },
    clearAllText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textSecondary,
        textDecorationLine: 'underline',
    },

    // ── Layout Modifiers ──────────────────────────────────────────────────────
    desktopRow: {
        flex: 1,
        flexDirection: 'row',
    },
    desktopMainContent: {
        flex: 1,
    },
});
