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
    ScrollView, TextInput, Image as RNImage,
    Animated, Platform, useWindowDimensions, Alert,
    ActivityIndicator, Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import {
    BotanicalIcon, ActionButton, SurfaceCard, ResponsiveGrid, StepProgressRail,
} from '../components/ui';
import { checkFamilyGate, LIMITS, TIER, getActiveTier, BETA_MODE } from '../services/tierLimits';
import { calculateGardenPlan, getCropEarliestActionOffset } from '../services/homeGardenCalculator';
import { fetchFarmProfile } from '../services/climateService';
import UpgradeModal from '../components/UpgradeModal';
import CROP_IMAGES from '../data/cropImages';
import CategorySidebar from '../components/CategorySidebar';
import { MEGA_CATEGORIES } from '../components/MegaMenuBar';
import { exportFamilyPlan } from '../services/planExporter';
import SharedCropCard from '../components/SharedCropCard';
import ActionCalendar from '../components/ActionCalendar';
import SeedShoppingList from '../components/SeedShoppingList';
import YieldForecast from '../components/YieldForecast';
import { formatVarietyLabel } from '../utils/cropDisplay';
import LocationStep from '../components/LocationStep';
import HomeLogoButton from '../components/HomeLogoButton';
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
                                <BotanicalIcon name="minus" size={15} color={Colors.cream} />
                            </TouchableOpacity>
                            <TextInput
                                style={styles.settingsStepInput}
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
                                <BotanicalIcon name="plus" size={15} color={Colors.cream} />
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
                    <SurfaceCard style={styles.locationModal}>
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
                                    <ActivityIndicator size="small" color={Colors.cream} />
                                ) : (
                                    <View style={styles.locationBtnInner}>
                                        <Text style={styles.locationBtnText}>Look up</Text>
                                        <BotanicalIcon name="arrow-right" size={14} color={Colors.cream} />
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

// ─── Report Card (one per crop in Step 2) ────────────────────────────────────
function ReportCard({ item, onDelete }) {
    const isFlower = item.isFlower;
    return (
        <View style={styles.reportCard}>
            {/* Header row */}
            <View style={styles.reportCardHeader}>
                {CROP_IMAGES[item.cropId] ? (
                    <RNImage
                        source={CROP_IMAGES[item.cropId]}
                        style={styles.reportCropImg}
                        resizeMode="cover"
                    />
                ) : (
                    <Text style={styles.reportEmoji}>{item.emoji}</Text>
                )}
                <View style={{ flex: 1 }}>
                    <Text style={styles.reportCropName} numberOfLines={1}>{item.cropName}</Text>
                    {formatVarietyLabel(item.variety) ? (
                        <Text style={styles.reportVariety} numberOfLines={1}>{formatVarietyLabel(item.variety)}</Text>
                    ) : null}
                </View>
                {onDelete ? (
                    <TouchableOpacity
                        onPress={() => onDelete(item.cropId, item.cropName)}
                        style={styles.reportDeleteBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityLabel={`Remove ${item.cropName} from plan`}
                    >
                        <BotanicalIcon name="x" size={14} color={Colors.cream} />
                    </TouchableOpacity>
                ) : null}
            </View>

            {/* Key metrics */}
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
                        <MetricPill icon="layers" label={item.seedType === 'TP' ? 'Transplants' : 'Plants'} value={`${item.seedsToStart}`} />
                    </>
                )}
            </View>

            <View style={styles.reportDivider} />

            {/* Growing facts */}
            <View style={styles.reportFacts}>
                {item.dtm ? (
                    <FactRow icon="clock" label="Days to maturity" value={`${item.dtm} days`} />
                ) : null}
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
                                item.recommendBuyStarts
                                    ? `${item.indoorSeedDate} · (Buy Starts)`
                                    : (item.todayIndoorDate && item.todayIndoorDate !== item.indoorSeedDate
                                        ? `${item.indoorSeedDate} · (${item.todayIndoorDate})`
                                        : item.indoorSeedDate)
                            }
                            highlight
                        />
                        {item.transplantDate ? (
                            <FactRow
                                icon="sun"
                                label="Transplant date"
                                value={
                                    item.recommendBuyStarts
                                        ? `${item.transplantDate} · (Buy Starts)`
                                        : (item.todayTransplantDate && item.todayTransplantDate !== item.transplantDate
                                            ? `${item.transplantDate} · (${item.todayTransplantDate})`
                                            : item.transplantDate)
                                }
                                highlight={!item.isLateStart}
                            />
                        ) : null}
                        {item.lateStartCaveat ? (
                            <FactRow icon="clock" label="Note" value={item.lateStartCaveat} />
                        ) : null}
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
                {item.harvestWindowDisplay ? (
                    <FactRow
                        icon="package"
                        label="Harvest window"
                        value={
                            item.todayHarvestWindowDisplay && item.todayHarvestWindowDisplay !== item.harvestWindowDisplay
                                ? `${item.harvestWindowDisplay} · (${item.todayHarvestWindowDisplay})`
                                : item.harvestWindowDisplay
                        }
                        highlight={!item.isLateStart}
                    />
                ) : null}
                {item.inRowSpacingIn ? (
                    <FactRow icon="maximize-2" label="In-row spacing" value={`${item.inRowSpacingIn}"`} />
                ) : null}
                {item.rowSpacingIn ? (
                    <FactRow icon="minimize-2" label="Row spacing" value={`${item.rowSpacingIn}"`} />
                ) : null}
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
                {item.season ? (
                    <FactRow icon="calendar" label="Season" value={item.season} />
                ) : null}
            </View>

            {item.needsSuccession ? (
                <View style={styles.successionCallout}>
                    <BotanicalIcon name="zap" size={13} color={Colors.accentText} style={{ marginTop: 2 }} />
                    <View style={{ flex: 1 }}>
                        <Text style={styles.successionTitle}>Succession Schedule</Text>
                        {item.successionDates?.length > 0 ? (
                            <>
                                <Text style={styles.successionRound}>
                                    Round 1: {item.todayDirectSowDate && item.todayDirectSowDate !== item.directSowDate
                                        ? `${item.directSowDate} · (${item.todayDirectSowDate})`
                                        : (item.directSowDate ?? 'See sow date above')}
                                </Text>
                                {item.successionDates.map(d => {
                                    let displayVal = d.dateDisplay;
                                    if (item.isLateStart && item.todaySuccessionDates) {
                                        const todayFallback = item.todaySuccessionDates.find(td => td.round === d.round);
                                        displayVal = todayFallback && todayFallback.dateDisplay !== d.dateDisplay
                                            ? `${d.dateDisplay} · (${todayFallback.dateDisplay})`
                                            : `${d.dateDisplay} · (Too close to frost)`;
                                    }
                                    return (
                                        <Text key={d.round} style={styles.successionRound}>
                                            Round {d.round}: {displayVal}
                                        </Text>
                                    );
                                })}
                            </>
                        ) : (
                            <Text style={styles.successionText}>{item.successionNote}</Text>
                        )}
                    </View>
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
            <BotanicalIcon name={icon} size={13} color={Colors.primaryGreen} />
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

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function FamilyPlannerScreen({ navigation, route }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const { width, height } = useWindowDimensions();
    const isDesktop = width >= 1024;
    const isCompactSettings = width < 600;
    const isShortScreen = height < 720;
    const [step2FooterHeight, setStep2FooterHeight] = useState(isShortScreen ? 132 : 164);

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
            <View style={[styles.searchRow, isDesktop && { marginHorizontal: Spacing.md, marginTop: Spacing.sm }]}>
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
                        style={{ paddingHorizontal: 10, paddingVertical: 6 }}
                        accessibilityLabel="Clear search"
                    >
                        <BotanicalIcon name="x" size={16} color={Colors.textSecondary} />
                    </TouchableOpacity>
                )}
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                style={Platform.OS === 'web' ? { overflowY: 'auto', flex: 1 } : { flex: 1 }}
                contentContainerStyle={[styles.grid, { paddingBottom: 140 + insets.bottom }]}
                keyboardShouldPersistTaps="handled"
            >
                <ResponsiveGrid
                    items={filteredCrops}
                    keyExtractor={(item) => item.id}
                    minItemWidth={isDesktop ? 150 : 128}
                    minColumns={2}
                    maxColumns={isDesktop ? 9 : 4}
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
            {/* ── Header ── */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) + Spacing.sm, flexWrap: 'wrap' }]}>
                <TouchableOpacity
                    style={styles.backBtn}
                    onPress={goBack}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                >
                    <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                </TouchableOpacity>
                <HomeLogoButton navigation={navigation} />
                {width < 520 ? (
                    <>
                        <View style={{ flex: 1 }} />
                        {selectedIds.size > 0 && step === 1 && (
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
                            <Text style={styles.stepLabel}>
                                {step === 0 ? 'FEED MY FAMILY' : step === 1 ? 'STEP 1 OF 2' : 'STEP 2 OF 2'}
                            </Text>
                            <Text style={styles.heading}>
                                {step === 0 ? 'Your Location' : step === 1 ? 'Feed My Family' : 'Your Planting Plan'}
                            </Text>
                        </View>
                    </>
                ) : (
                    <View style={styles.headerRight}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.stepLabel}>
                                {step === 0 ? 'FEED MY FAMILY' : step === 1 ? 'STEP 1 OF 2' : 'STEP 2 OF 2'}
                            </Text>
                            <Text style={styles.heading}>
                                {step === 0 ? 'Your Location' : step === 1 ? 'Feed My Family' : 'Your Planting Plan'}
                            </Text>
                        </View>
                        {selectedIds.size > 0 && step === 1 && (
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
                    </View>
                )}
            </View>

            {/* ── Progress rail ── */}
            <View style={styles.progressWrap}>
                <StepProgressRail steps={['Location', 'Crops', 'Plan']} currentStep={step} />
            </View>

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
                            {selectedIds.size > 0 && (
                                <TouchableOpacity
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
                                    <Text style={styles.clearAllText}>Clear all {selectedIds.size} selections</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                )}

                {/* ════════ STEP 2 — REPORT ════════ */}
                {step === 2 && planResult && (
                    <View style={{ flex: 1 }}>
                        <View style={styles.summaryBar}>
                            <SumStat label="Crops" value={visibleReportCrops.length} />
                            <View style={styles.summaryDivider} />
                            <SumStat label="Family of" value={planResult.familySize} />
                            {planResult.coveragePct != null && planResult.coveragePct !== 100 && (
                                <>
                                    <View style={styles.summaryDivider} />
                                    <SumStat label="Growing Goal" value={`${planResult.coveragePct}%`} />
                                </>
                            )}
                            <View style={{ flex: 1 }} />
                            <TouchableOpacity
                                style={styles.resetBtn}
                                onPress={() => setNewPlanModalVisible(true)}
                                activeOpacity={0.75}
                            >
                                <BotanicalIcon name="rotate-ccw" size={12} color={Colors.cream} />
                                <Text style={styles.resetBtnText}>Start Over</Text>
                            </TouchableOpacity>
                        </View>

                        {!gardenProfile && (
                            <View style={styles.dateTipBar}>
                                <BotanicalIcon name="map-pin" size={13} color={Colors.primaryGreen} />
                                <Text style={styles.dateTipText}>
                                    Go back and add your location to see exact planting dates for each crop.
                                </Text>
                            </View>
                        )}

                        {/* ── View mode tab bar ── */}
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

                        {planResult.unsupportedCrops.length > 0 && (
                            <View style={styles.warnBar}>
                                <BotanicalIcon name="alert-triangle" size={13} color={Colors.accentText} />
                                <Text style={styles.warnText}>
                                    No quantity data for: {planResult.unsupportedCrops.join(', ')}
                                </Text>
                            </View>
                        )}

                        {viewMode === 'calendar' ? (
                            <View style={{ flex: 1, paddingBottom: Math.max(step2FooterHeight, isShortScreen ? 132 : 164) }}>
                                <ActionCalendar
                                    crops={calendarCrops}
                                    gardenProfile={calendarProfile}
                                />
                            </View>
                        ) : viewMode === 'seeds' ? (
                            <View style={{ flex: 1, paddingBottom: Math.max(step2FooterHeight, isShortScreen ? 132 : 164) }}>
                                <SeedShoppingList crops={visibleReportCrops} />
                            </View>
                        ) : viewMode === 'yield' ? (
                            <View style={{ flex: 1, paddingBottom: Math.max(step2FooterHeight, isShortScreen ? 132 : 164) }}>
                                <YieldForecast crops={visibleReportCrops} gardenProfile={gardenProfile} />
                            </View>
                        ) : (
                            <ScrollView
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Math.max(190, step2FooterHeight + 24) + insets.bottom }}
                                style={{ flex: 1 }}
                            >
                                <ResponsiveGrid
                                    items={visibleReportCrops}
                                    keyExtractor={(item) => item.cropId}
                                    minItemWidth={270}
                                    minColumns={1}
                                    maxColumns={4}
                                    gap={Spacing.md}
                                    renderItem={(item) => (
                                        <ReportCard item={item} onDelete={deleteCropFromPlan} />
                                    )}
                                />

                                <View style={styles.disclaimer}>
                                    <BotanicalIcon name="info" size={15} color={Colors.primaryGreen} style={{ marginTop: 2 }} />
                                    <Text style={styles.disclaimerText}>
                                        <Text style={{ fontFamily: FontFamily.sansBold, color: Colors.textPrimary }}>Estimates, not guarantees.</Text> Quantities are based on average household consumption and typical backyard yields. Your results will vary based on sun exposure, soil quality, seed age, climate, and how your family eats. Some crops marked [est.] use values from similar varieties.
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

                        {/* ── Undo toast ── */}
                        {undoItem && (
                            <View style={[styles.undoToast, { bottom: Math.max(148, step2FooterHeight + 8) }]}>
                                <Text style={styles.undoToastText}>
                                    Removed <Text style={{ fontFamily: FontFamily.sansBold }}>{undoItem.name}</Text>
                                </Text>
                                <TouchableOpacity onPress={undoDelete} style={styles.undoBtn}>
                                    <Text style={styles.undoBtnText}>Undo</Text>
                                </TouchableOpacity>
                            </View>
                        )}

                        {/* Report footer — edit + dual export */}
                        <View
                            onLayout={(e) => {
                                const h = Math.ceil(e?.nativeEvent?.layout?.height ?? 0);
                                if (h > 0 && h !== step2FooterHeight) setStep2FooterHeight(h);
                            }}
                            style={[
                                styles.footer,
                                isShortScreen && styles.footerCompact,
                                { paddingBottom: Math.max(insets.bottom, isShortScreen ? Spacing.sm : Spacing.md) },
                            ]}
                        >
                            <View style={{ flexDirection: 'row', gap: Spacing.sm, marginBottom: isShortScreen ? Spacing.xs : Spacing.sm }}>
                                <View style={{ flex: 1 }}>
                                    <ActionButton
                                        label="Edit"
                                        icon="edit-2"
                                        variant="secondary"
                                        onPress={goBack}
                                        fullWidth
                                    />
                                </View>
                                <View style={{ flex: 2 }}>
                                    <ActionButton
                                        label="Quick PDF (free)"
                                        icon="file-text"
                                        variant="primary"
                                        onPress={handleExport}
                                        fullWidth
                                    />
                                </View>
                            </View>
                            {activeTier === TIER.FREE ? (
                                <TouchableOpacity
                                    style={[styles.paidExportBtn, isShortScreen && styles.paidExportBtnCompact]}
                                    onPress={() => {
                                        setUpgradeBlockedBy('fullPdf');
                                        setUpgradeModalVisible(true);
                                    }}
                                    activeOpacity={0.88}
                                >
                                    <View style={styles.paidExportTitleRow}>
                                        <BotanicalIcon name="lock" size={14} color={Colors.textInverse} />
                                        <Text style={styles.paidExportBtnText} numberOfLines={1}>Full Planting Plan PDF — Subscribers Only</Text>
                                    </View>
                                    {!isShortScreen && (
                                        <Text style={styles.paidExportBtnSub}>Included with any subscription · Upgrade to unlock</Text>
                                    )}
                                </TouchableOpacity>
                            ) : pdfRemaining <= 0 ? (
                                <View style={[styles.paidExportBtn, isShortScreen && styles.paidExportBtnCompact, { opacity: 0.55 }]}>
                                    <View style={styles.paidExportTitleRow}>
                                        <BotanicalIcon name="file-text" size={14} color={Colors.textInverse} />
                                        <Text style={styles.paidExportBtnText} numberOfLines={1}>Full Planting Plan PDF — Limit Reached</Text>
                                    </View>
                                    {!isShortScreen && (
                                        <Text style={styles.paidExportBtnSub}>You've used all {FULL_PDF_MONTHLY_LIMIT} Full PDFs this month · Resets on the 1st</Text>
                                    )}
                                </View>
                            ) : (
                                <TouchableOpacity
                                    style={[styles.paidExportBtn, isShortScreen && styles.paidExportBtnCompact]}
                                    onPress={handleFullExport}
                                    activeOpacity={0.88}
                                >
                                    <View style={styles.paidExportTitleRow}>
                                        <BotanicalIcon name="download" size={14} color={Colors.textInverse} />
                                        <Text style={styles.paidExportBtnText} numberOfLines={1}>Full Planting Plan PDF</Text>
                                    </View>
                                    {!isShortScreen && (
                                        <Text style={styles.paidExportBtnSub}>
                                            Printable · exact dates · all crops · {pdfRemaining} of {FULL_PDF_MONTHLY_LIMIT} remaining this month
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                )}
            </Animated.View>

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

            {/* ── New Plan / Upsell Modal ── */}
            {newPlanModalVisible && (
                <View style={styles.newPlanScrim}>
                    <SurfaceCard style={styles.newPlanSheet}>
                        <Text style={styles.newPlanTitle}>Want a New Plan?</Text>
                        <Text style={styles.newPlanSub}>
                            Free accounts include one family garden plan. Here's what you can do:
                        </Text>

                        <TouchableOpacity
                            style={styles.newPlanOption}
                            onPress={() => { setNewPlanModalVisible(false); handleReset(); }}
                            activeOpacity={0.8}
                        >
                            <View style={styles.newPlanOptionIconWrap}>
                                <BotanicalIcon name="refresh-cw" size={18} color={Colors.primaryGreen} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.newPlanOptionTitle}>Replace Current Plan</Text>
                                <Text style={styles.newPlanOptionSub}>Start fresh — your existing plan will be cleared.</Text>
                            </View>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.newPlanOption}
                            onPress={() => { setNewPlanModalVisible(false); navigation.navigate('RoleSelector'); }}
                            activeOpacity={0.8}
                        >
                            <View style={styles.newPlanOptionIconWrap}>
                                <BotanicalIcon name="compass" size={18} color={Colors.primaryGreen} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.newPlanOptionTitle}>Go to Market Farmer</Text>
                                <Text style={styles.newPlanOptionSub}>Managing multiple plots or growing commercially? Built for you.</Text>
                            </View>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.newPlanOption, styles.newPlanOptionPro]}
                            onPress={() => { setNewPlanModalVisible(false); navigation.navigate('Pricing'); }}
                            activeOpacity={0.8}
                        >
                            <View style={[styles.newPlanOptionIconWrap, { backgroundColor: Colors.surface }]}>
                                <BotanicalIcon name="users" size={18} color={Colors.primaryGreen} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                                    <Text style={[styles.newPlanOptionTitle, { color: Colors.primaryGreen, marginBottom: 0 }]}>
                                        Multi-Family Plans
                                    </Text>
                                    <View style={styles.proBadge}>
                                        <Text style={styles.proBadgeText}>PRO</Text>
                                    </View>
                                </View>
                                <Text style={styles.newPlanOptionSub}>
                                    Save and share up to 5 garden plans — perfect for family, friends, or a neighborhood group.
                                </Text>
                            </View>
                        </TouchableOpacity>

                        <ActionButton
                            label="Cancel"
                            variant="ghost"
                            onPress={() => setNewPlanModalVisible(false)}
                            fullWidth
                        />
                    </SurfaceCard>
                </View>
            )}
        </View>
    );
}

// ─── Summary stat component ────────────────────────────────────────────────
function SumStat({ label, value }) {
    return (
        <View style={styles.sumStat}>
            <Text style={styles.sumStatValue}>{value}</Text>
            <Text style={styles.sumStatLabel}>{label}</Text>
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
    headerRight: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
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

    // ── Progress rail ─────────────────────────────────────────────────────────
    progressWrap: {
        backgroundColor: Colors.surface,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },

    body: { flex: 1 },

    // ── Compact Settings Bar ──────────────────────────────────────────────────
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
        minHeight: 40,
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
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center',
        justifyContent: 'center',
    },
    settingsStepInput: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.textPrimary,
        minWidth: 36,
        maxWidth: 48,
        minHeight: 40,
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
        minHeight: 40,
        minWidth: 48,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: Radius.full,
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
        fontSize: 11,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    coverageStepTextActive: {
        color: Colors.cream,
        fontFamily: FontFamily.sansBold,
    },

    // ── Location Modal ────────────────────────────────────────────────────────
    locationModalScrim: {
        position: 'absolute',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'rgba(26,46,15,0.52)',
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
        minHeight: 42,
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
        color: Colors.cream,
    },
    locationError: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.dangerText,
    },
    locationModalCancel: {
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
    searchInput: {
        flex: 1,
        paddingHorizontal: Spacing.sm,
        paddingVertical: 10,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
    },

    // ── Crop grid ─────────────────────────────────────────────────────────────
    grid: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.xs,
    },

    // ── Footer ────────────────────────────────────────────────────────────────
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
    footerCompact: {
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.sm,
    },
    clearAllBtn: {
        alignItems: 'center',
        paddingTop: 8,
    },
    clearAllText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textSecondary,
        textDecorationLine: 'underline',
    },

    paidExportBtn: {
        backgroundColor: Colors.accentBg,
        paddingVertical: 13,
        paddingHorizontal: Spacing.md,
        borderRadius: Radius.md,
        alignItems: 'center',
        gap: 3,
    },
    paidExportBtnCompact: {
        paddingVertical: 10,
        minHeight: 42,
        justifyContent: 'center',
    },
    paidExportTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    paidExportBtnText: {
        color: Colors.textInverse,
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
    },
    paidExportBtnSub: {
        color: 'rgba(255,255,255,0.88)',
        fontFamily: FontFamily.sansRegular,
        fontSize: 11,
    },

    // ── Step 2 Summary Bar ────────────────────────────────────────────────────
    summaryBar: {
        flexDirection: 'row',
        backgroundColor: Colors.deepForest,
        paddingVertical: Spacing.sm + 2,
        paddingHorizontal: Spacing.md,
        alignItems: 'center',
    },
    resetBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: Radius.full,
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.3)',
        backgroundColor: 'rgba(245,245,220,0.12)',
        marginLeft: 8,
    },
    resetBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 11,
        color: Colors.cream,
    },
    sumStat: { alignItems: 'center', flex: 1 },
    sumStatValue: {
        fontFamily: FontFamily.sansBold,
        fontSize: 18,
        color: Colors.cream,
        fontVariant: ['tabular-nums'],
    },
    sumStatLabel: {
        ...TypeScale.eyebrow,
        fontSize: 9,
        color: Colors.warmTan,
        letterSpacing: 0.8,
    },
    summaryDivider: { width: 1, height: 28, backgroundColor: 'rgba(245,245,220,0.2)' },

    // ── Banners ───────────────────────────────────────────────────────────────
    dateTipBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: Colors.selectedBg,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.xs + 2,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    dateTipText: {
        flex: 1,
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    warnBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: Colors.accentSoft,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.xs + 2,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(153,64,0,0.18)',
    },
    warnText: {
        flex: 1,
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.accentText,
    },

    // ── View mode tab bar ─────────────────────────────────────────────────────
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
    viewTabTextActive: {
        color: Colors.cream,
    },

    // ── Report cards ──────────────────────────────────────────────────────────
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
    reportDeleteBtn: {
        marginLeft: 4,
        backgroundColor: 'rgba(245,245,220,0.16)',
        borderRadius: 14,
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
    },

    reportMetrics: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        paddingVertical: 10,
        paddingHorizontal: Spacing.sm,
        backgroundColor: Colors.inset,
    },
    metricPill: {
        alignItems: 'center',
        flex: 1,
        gap: 2,
    },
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
    reportDivider: {
        height: 1,
        backgroundColor: Colors.borderDecorative,
    },
    reportFacts: {
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm + 2,
        gap: 5,
    },
    factRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 6,
    },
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
    successionTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 11,
        color: Colors.accentText,
        marginBottom: 2,
    },
    successionText: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 11,
        color: Colors.accentText,
        lineHeight: 16,
    },
    successionRound: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.accentText,
        lineHeight: 17,
        fontVariant: ['tabular-nums'],
    },

    // ── New Plan / Upsell Modal ───────────────────────────────────────────────
    newPlanScrim: {
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'rgba(26,46,15,0.52)',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999,
        padding: Spacing.lg,
    },
    newPlanSheet: {
        width: '100%',
        maxWidth: 440,
        ...Elevation.modal,
    },
    newPlanTitle: {
        fontFamily: FontFamily.display,
        fontSize: 22,
        color: Colors.textPrimary,
        marginBottom: 6,
        textAlign: 'center',
    },
    newPlanSub: {
        ...TypeScale.body,
        fontSize: 14,
        color: Colors.textSecondary,
        textAlign: 'center',
        marginBottom: Spacing.md,
    },
    newPlanOption: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
        padding: 14,
        borderRadius: Radius.md,
        backgroundColor: Colors.canvas,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    newPlanOptionPro: {
        borderColor: Colors.primaryGreen,
        backgroundColor: Colors.selectedBg,
    },
    newPlanOptionIconWrap: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: Colors.inset,
        alignItems: 'center',
        justifyContent: 'center',
    },
    newPlanOptionTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
        color: Colors.textPrimary,
        marginBottom: 3,
    },
    newPlanOptionSub: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        lineHeight: 17,
    },
    proBadge: {
        backgroundColor: Colors.primaryGreen,
        borderRadius: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    proBadgeText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 9,
        color: Colors.cream,
        letterSpacing: 0.6,
    },

    // ── Undo toast ────────────────────────────────────────────────────────────
    undoToast: {
        position: 'absolute',
        left: Spacing.lg,
        right: Spacing.lg,
        bottom: 148,
        zIndex: 20,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.hudSurface,
        borderRadius: Radius.md,
        paddingVertical: 10,
        paddingHorizontal: 16,
        gap: 12,
        ...Elevation.modal,
    },
    undoToastText: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.cream,
    },
    undoBtn: {
        paddingVertical: 5,
        paddingHorizontal: 12,
        borderRadius: Radius.sm,
        backgroundColor: Colors.primaryGreen,
    },
    undoBtnText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.cream,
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

    // ── Layout Modifiers ──────────────────────────────────────────────────────
    desktopRow: {
        flex: 1,
        flexDirection: 'row',
    },
    desktopMainContent: {
        flex: 1,
    },
});
