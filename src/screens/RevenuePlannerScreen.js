/**
 * RevenuePlannerScreen.js
 * ═══════════════════════
 * Reverse-Engineer Revenue Goal Planner for AcreLogic.
 *
 * Creator's Philosophy Guardrail:
 *   Primary view outputs ONLY:
 *     - Crop
 *     - Total Plants
 *     - Plant Spacing (in-row)
 *     - Row Spacing
 *     - Planting Times / Waves
 *   Everything else (allocation/price fine-tuning, seed/land estimates,
 *   and optional Farm Designer transfer) is tucked inside collapsed opt-in accordions.
 */
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ScrollView,
    Image as RNImage,
    useWindowDimensions,
    Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors,
    Elevation,
    FontFamily,
    Radius,
    Spacing,
    TypeScale,
} from '../theme';
import GlobalNavBar from '../components/GlobalNavBar';
import CategorySidebar from '../components/CategorySidebar';
import SharedCropCard from '../components/SharedCropCard';
import { ActionButton, BotanicalIcon, ResponsiveGrid, StepProgressRail } from '../components/ui';
import CROP_IMAGES from '../data/cropImages';
import { getRevenueEligibleCrops } from '../services/cropCatalog';
import { computeReverseRevenuePlan } from '../services/reverseRevenueEngine';
import { exportRevenuePlan } from '../services/planExporter';
import {
    loadRevenuePlanDraft,
    saveRevenuePlanDraft,
    loadSavedPlan,
    loadSharedLocation,
    createFarmPlan,
    savePlanCrops,
} from '../services/persistence';

const TARGET_PRESETS = [5000, 15000, 30000, 50000, 100000];
const MIN_CROPS = 3;
const MAX_CROPS = 12;

function hasFarmFrostDates(profile) {
    return Boolean(
        profile &&
        typeof profile.last_frost_date === 'string' &&
        profile.last_frost_date.length >= 10 &&
        typeof profile.first_frost_date === 'string' &&
        profile.first_frost_date.length >= 10
    );
}

function getPriceSourceLabel(source) {
    if (source === 'user_override') return { label: 'Custom', bg: Colors.successBg, color: Colors.successText };
    if (source === 'crop_verified') return { label: 'Verified', bg: '#E3F0FA', color: '#1A5276' };
    if (source === 'category_estimate') return { label: 'Category Est.', bg: Colors.warningBg, color: Colors.warningText };
    return { label: 'Unavailable', bg: Colors.dangerBg, color: Colors.dangerText };
}

function formatCurrencyDisplay(raw) {
    const num = parseFloat(String(raw).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(num) || num <= 0) return '';
    return Math.round(num).toLocaleString('en-US');
}

function stripCurrencyToEditable(raw) {
    return String(raw || '').replace(/,/g, '').replace(/[^0-9.]/g, '');
}

export default function RevenuePlannerScreen({ navigation, route }) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isMobile = width < 768;
    const isCompactPlan = width < 900;
    const isNarrow = width < 640;
    const isTiny = width < 400;

    const savedPlan = useMemo(() => {
        try { return loadSavedPlan(); } catch { return null; }
    }, []);
    const farmProfile = route?.params?.farmProfile ?? loadSharedLocation() ?? savedPlan?.farmProfile ?? null;
    const planId = route?.params?.planId ?? savedPlan?.planId ?? null;

    const eligibleCrops = useMemo(() => getRevenueEligibleCrops({ includeFlowers: false }), []);
    const cropMap = useMemo(() => {
        const m = new Map();
        eligibleCrops.forEach(c => m.set(c.id, c));
        return m;
    }, [eligibleCrops]);

    const initialDraft = useMemo(() => loadRevenuePlanDraft() || {}, []);
    const farmHasFrost = hasFarmFrostDates(farmProfile);

    const [step, setStep] = useState(
        Array.isArray(initialDraft.selectedCropIds) &&
        initialDraft.selectedCropIds.length >= MIN_CROPS &&
        initialDraft.targetRevenueDollars > 0
            ? 'plan'
            : 'select'
    );
    const [targetInput, setTargetInput] = useState(
        initialDraft.targetRevenueDollars
            ? Math.round(initialDraft.targetRevenueDollars).toLocaleString('en-US')
            : '30,000'
    );
    const [targetFocused, setTargetFocused] = useState(false);
    const [selectedCropIds, setSelectedCropIds] = useState(
        Array.isArray(initialDraft.selectedCropIds)
            ? initialDraft.selectedCropIds.filter(id => cropMap.has(id)).slice(0, MAX_CROPS)
            : []
    );
    const [strategy, setStrategy] = useState(
        initialDraft.strategy === 'space_efficient' ? 'space_efficient' : 'balanced'
    );
    const [channel, setChannel] = useState(
        initialDraft.channel === 'wholesale' ? 'wholesale' : 'farmers_market'
    );
    const [isOrganic, setIsOrganic] = useState(Boolean(initialDraft.isOrganic));
    const [conservativeMode, setConservativeMode] = useState(Boolean(initialDraft.conservativeMode));
    const [windowMode, setWindowMode] = useState(
        initialDraft.windowMode === 'frost' && farmHasFrost
            ? 'frost'
            : initialDraft.windowMode === 'custom'
                ? 'custom'
                : (farmHasFrost ? 'frost' : 'relative')
    );
    const [customStart, setCustomStart] = useState(initialDraft.customWindowStart || '');
    const [customEnd, setCustomEnd] = useState(initialDraft.customWindowEnd || '');
    const [priceOverrides, setPriceOverrides] = useState(initialDraft.priceOverrides || {});
    const [lockedWeights, setLockedWeights] = useState(initialDraft.lockedWeights || {});
    const [startMethodOverrides, setStartMethodOverrides] = useState(initialDraft.startMethodOverrides || {});

    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState({ label: 'All', filterFn: () => true });

    // Optional accordions (collapsed by default — creator guardrail!)
    const [showFineTune, setShowFineTune] = useState(false);
    const [showOptionalTools, setShowOptionalTools] = useState(false);
    const [statusBanner, setStatusBanner] = useState(null);

    const climate = useMemo(() => {
        if (windowMode === 'frost' && farmHasFrost) {
            return {
                climateState: 'frost_defined',
                lastSpringFrost: farmProfile.last_frost_date.slice(0, 10),
                firstFallFrost: farmProfile.first_frost_date.slice(0, 10),
            };
        }
        if (windowMode === 'custom' && customStart.trim() && customEnd.trim()) {
            return {
                climateState: 'frost_defined',
                customWindowStart: customStart.trim(),
                customWindowEnd: customEnd.trim(),
            };
        }
        return { climateState: 'unknown' };
    }, [windowMode, farmHasFrost, farmProfile, customStart, customEnd]);

    const targetRevenueDollars = parseFloat(String(targetInput).replace(/[^0-9.]/g, '')) || 0;

    // Track latest draft payload so blur / step changes / unmount flush immediately
    const latestDraftRef = useRef(null);
    latestDraftRef.current = {
        targetRevenueDollars,
        selectedCropIds,
        strategy,
        channel,
        isOrganic,
        conservativeMode,
        windowMode,
        customWindowStart: customStart,
        customWindowEnd: customEnd,
        priceOverrides,
        lockedWeights,
        startMethodOverrides,
    };

    const saveTimerRef = useRef(null);
    const flushDraftNow = useCallback((override) => {
        if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
        }
        saveRevenuePlanDraft(override ?? latestDraftRef.current);
    }, []);

    useEffect(() => {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            saveRevenuePlanDraft(latestDraftRef.current);
            saveTimerRef.current = null;
        }, 250);
        return () => {
            if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        };
    }, [
        targetRevenueDollars, selectedCropIds, strategy, channel, isOrganic,
        conservativeMode, windowMode, customStart, customEnd,
        priceOverrides, lockedWeights, startMethodOverrides,
    ]);

    useEffect(() => () => {
        if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            saveRevenuePlanDraft(latestDraftRef.current);
        }
    }, []);

    const handleTargetFocus = () => {
        setTargetFocused(true);
        setTargetInput(prev => stripCurrencyToEditable(prev));
    };

    const handleTargetBlur = () => {
        setTargetFocused(false);
        const editable = stripCurrencyToEditable(targetInput);
        const parsed = parseFloat(editable) || 0;
        const formatted = parsed > 0 ? formatCurrencyDisplay(editable) : '';
        setTargetInput(formatted);
        flushDraftNow({ ...latestDraftRef.current, targetRevenueDollars: parsed });
    };

    const filteredCrops = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return eligibleCrops.filter(c => {
            if (activeFilter.filterFn && !activeFilter.filterFn(c)) return false;
            if (!q) return true;
            return (
                (c.name || '').toLowerCase().includes(q) ||
                (c.variety || '').toLowerCase().includes(q) ||
                (c.category || '').toLowerCase().includes(q) ||
                (c.subcategory || '').toLowerCase().includes(q) ||
                (c.id || '').toLowerCase().replace(/_/g, ' ').includes(q)
            );
        });
    }, [eligibleCrops, activeFilter, searchQuery]);

    const planResult = useMemo(() => {
        if (targetRevenueDollars <= 0 || selectedCropIds.length === 0) return null;
        try {
            return computeReverseRevenuePlan({
                targetRevenueDollars,
                selectedCropIds,
                crops: eligibleCrops,
                strategy,
                channel,
                isOrganic,
                zipCode: farmProfile?.zip || farmProfile?.zipCode || null,
                priceOverrides,
                lockedWeights,
                conservativeMode,
                startMethodOverrides,
                climate,
            });
        } catch (err) {
            return {
                status: 'error',
                error: err.message,
                warnings: [err.message],
                primaryPlan: [],
                detailsByCrop: {},
                excludedCrops: [],
            };
        }
    }, [
        targetRevenueDollars, selectedCropIds, eligibleCrops, strategy, channel,
        isOrganic, farmProfile, priceOverrides, lockedWeights, conservativeMode,
        startMethodOverrides, climate,
    ]);

    const toggleCrop = (cropId) => {
        setSelectedCropIds(prev => {
            if (prev.includes(cropId)) {
                setLockedWeights(lw => {
                    const next = { ...lw };
                    delete next[cropId];
                    return next;
                });
                return prev.filter(id => id !== cropId);
            }
            if (prev.length >= MAX_CROPS) {
                setStatusBanner({ type: 'warn', text: `Maximum ${MAX_CROPS} focus crops allowed. Remove one first.` });
                return prev;
            }
            setStatusBanner(null);
            return [...prev, cropId];
        });
    };

    const handleAdjustWeight = (cropId, delta) => {
        const current = planResult?.detailsByCrop?.[cropId]?.weight ?? (1 / Math.max(1, selectedCropIds.length));
        const nextVal = Math.max(0, Math.min(1, Math.round((current + delta) * 100) / 100));
        setLockedWeights(prev => ({ ...prev, [cropId]: nextVal }));
    };

    const handleToggleLock = (cropId) => {
        setLockedWeights(prev => {
            if (Object.prototype.hasOwnProperty.call(prev, cropId)) {
                const next = { ...prev };
                delete next[cropId];
                return next;
            }
            const current = planResult?.detailsByCrop?.[cropId]?.weight ?? (1 / Math.max(1, selectedCropIds.length));
            return { ...prev, [cropId]: Math.round(current * 100) / 100 };
        });
    };

    const handlePriceOverride = (cropId, rawText) => {
        const num = parseFloat(rawText);
        setPriceOverrides(prev => {
            const next = { ...prev };
            if (!rawText.trim() || !Number.isFinite(num) || num <= 0) {
                delete next[cropId];
            } else {
                next[cropId] = num;
            }
            return next;
        });
    };

    const handleGoToPlan = () => {
        flushDraftNow();
        setStep('plan');
    };

    const handleEditCrops = () => {
        flushDraftNow();
        setStep('select');
    };

    const handleSendToFarmDesigner = () => {
        if (selectedCropIds.length === 0) return;
        flushDraftNow();
        let resolvedPlanId = planId;
        if (!resolvedPlanId) {
            const created = createFarmPlan(
                `Revenue Goal ($${Math.round(targetRevenueDollars).toLocaleString()})`,
                farmProfile ?? {}
            );
            resolvedPlanId = created?.id ?? null;
        }
        if (resolvedPlanId) {
            savePlanCrops(resolvedPlanId, selectedCropIds);
        }
        navigation.navigate('FarmDesigner', { farmProfile, planId: resolvedPlanId });
    };

    const handleExportPdf = async () => {
        if (!planResult || !planResult.primaryPlan?.length) return;
        try {
            await exportRevenuePlan(planResult, {
                farmName: farmProfile?.name || farmProfile?.farmName || '',
            });
            setStatusBanner({ type: 'success', text: 'Opened clean Planting & Spacing PDF print preview.' });
        } catch (err) {
            setStatusBanner({ type: 'warn', text: `Export failed: ${err.message}` });
        }
    };

    const canGenerate =
        targetRevenueDollars > 0 &&
        selectedCropIds.length >= MIN_CROPS &&
        selectedCropIds.length <= MAX_CROPS;

    return (
        <View style={styles.container}>
            <GlobalNavBar
                navigation={navigation}
                farmProfile={farmProfile}
                planId={planId}
                activeRoute="RevenuePlanner"
                rightAction={
                    step === 'plan' && planResult?.primaryPlan?.length > 0 ? (
                        <TouchableOpacity style={styles.navExportBtn} onPress={handleExportPdf}>
                            <BotanicalIcon name="file-text" size={14} color={Colors.cream} />
                            <Text style={styles.navExportBtnText}>Export PDF</Text>
                        </TouchableOpacity>
                    ) : <View />
                }
            />

            <View style={styles.railBar}>
                <View style={styles.railInner}>
                    <StepProgressRail
                        steps={['Goal & Focus Crops', 'Planting & Spacing Plan']}
                        currentStep={step === 'select' ? 0 : 1}
                    />
                </View>
            </View>

            {statusBanner && (
                <View style={[styles.banner, statusBanner.type === 'warn' ? styles.bannerWarn : styles.bannerSuccess]}>
                    <BotanicalIcon
                        name={statusBanner.type === 'warn' ? 'alert-triangle' : 'check-circle'}
                        size={15}
                        color={statusBanner.type === 'warn' ? Colors.warningText : Colors.successText}
                    />
                    <Text style={styles.bannerText}>{statusBanner.text}</Text>
                    <TouchableOpacity onPress={() => setStatusBanner(null)} style={styles.bannerCloseBtn}>
                        <BotanicalIcon name="x" size={15} color={Colors.textSecondary} />
                    </TouchableOpacity>
                </View>
            )}

            {step === 'select' ? (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: selectedCropIds.length >= MIN_CROPS ? Math.max(112, 96 + insets.bottom) : 48 }}>
                    <View style={[styles.settingsBar, isMobile && styles.settingsBarMobile]}>
                        <View style={styles.settingsInner}>
                            <View style={styles.settingsTopRow}>
                                <View style={{ flex: 1, minWidth: isTiny ? '100%' : 240 }}>
                                    <Text style={styles.eyebrow}>REVERSE-ENGINEER REVENUE GOAL</Text>
                                    <Text style={[isMobile ? TypeScale.pageTitleMobile : TypeScale.pageTitle, styles.heading]}>
                                        What do you want to earn this season?
                                    </Text>
                                    <Text style={styles.subtext}>
                                        Pick ~7 focus crops (3–12 allowed). We output only plant counts, spacing, and planting dates — the rest is up to you.
                                    </Text>
                                </View>

                                <View style={[styles.targetBox, isMobile && styles.targetBoxMobile]}>
                                    <Text style={styles.fieldLabel}>Gross Target</Text>
                                    <View style={[styles.currencyRow, targetFocused && styles.currencyRowFocused]}>
                                        <Text style={styles.currencyPrefix}>$</Text>
                                        <TextInput
                                            style={styles.targetInput}
                                            value={targetInput}
                                            onChangeText={(txt) => setTargetInput(txt.replace(/[^0-9.,]/g, ''))}
                                            onFocus={handleTargetFocus}
                                            onBlur={handleTargetBlur}
                                            keyboardType="numeric"
                                            inputMode="decimal"
                                            placeholder="30,000"
                                            placeholderTextColor={Colors.textSecondary}
                                            accessibilityLabel="Gross revenue target in dollars"
                                        />
                                    </View>
                                    <View style={styles.presetRow}>
                                        {TARGET_PRESETS.map(val => {
                                            const active = Math.round(targetRevenueDollars) === val;
                                            return (
                                                <TouchableOpacity
                                                    key={val}
                                                    style={[styles.presetChip, active && styles.presetChipActive]}
                                                    onPress={() => {
                                                        const formatted = val.toLocaleString('en-US');
                                                        setTargetInput(formatted);
                                                        flushDraftNow({ ...latestDraftRef.current, targetRevenueDollars: val });
                                                    }}
                                                >
                                                    <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                                                        ${val / 1000}k
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                </View>
                            </View>

                            {/* Channel, Assumptions & Growing Window */}
                            <View style={styles.optionsRow}>
                                <View style={styles.optionGroup}>
                                    <Text style={styles.fieldLabel}>Channel</Text>
                                    <View style={styles.segmented}>
                                        {[
                                            { id: 'farmers_market', label: 'Farmers Market' },
                                            { id: 'wholesale', label: 'Wholesale' },
                                        ].map(ch => (
                                            <TouchableOpacity
                                                key={ch.id}
                                                style={[styles.segBtn, channel === ch.id && styles.segBtnActive]}
                                                onPress={() => setChannel(ch.id)}
                                            >
                                                <Text style={[styles.segBtnText, channel === ch.id && styles.segBtnTextActive]}>
                                                    {ch.label}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>

                                <View style={styles.optionGroup}>
                                    <Text style={styles.fieldLabel}>Assumptions</Text>
                                    <View style={styles.pillGroup}>
                                        <TouchableOpacity
                                            style={[styles.togglePill, isOrganic && styles.togglePillActive]}
                                            onPress={() => setIsOrganic(v => !v)}
                                        >
                                            <Text style={[styles.togglePillText, isOrganic && styles.togglePillTextActive]}>
                                                Organic
                                            </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[styles.togglePill, conservativeMode && styles.togglePillWarn]}
                                            onPress={() => setConservativeMode(v => !v)}
                                        >
                                            <Text style={[styles.togglePillText, conservativeMode && styles.togglePillTextActive]}>
                                                Conservative (-20% yield)
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                <View style={styles.optionGroup}>
                                    <Text style={styles.fieldLabel}>Growing Window</Text>
                                    <View style={styles.pillGroup}>
                                        {farmHasFrost && (
                                            <TouchableOpacity
                                                style={[styles.togglePill, windowMode === 'frost' && styles.togglePillActive]}
                                                onPress={() => setWindowMode('frost')}
                                            >
                                                <Text style={[styles.togglePillText, windowMode === 'frost' && styles.togglePillTextActive]}>
                                                    Farm Frost Dates
                                                </Text>
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity
                                            style={[styles.togglePill, windowMode === 'custom' && styles.togglePillActive]}
                                            onPress={() => setWindowMode('custom')}
                                        >
                                            <Text style={[styles.togglePillText, windowMode === 'custom' && styles.togglePillTextActive]}>
                                                Custom Dates
                                            </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[styles.togglePill, windowMode === 'relative' && styles.togglePillActive]}
                                            onPress={() => setWindowMode('relative')}
                                        >
                                            <Text style={[styles.togglePillText, windowMode === 'relative' && styles.togglePillTextActive]}>
                                                Relative Weeks
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                    {windowMode === 'custom' && (
                                        <View style={[styles.dateInputsRow, isTiny && styles.dateInputsRowStacked]}>
                                            <TextInput
                                                style={[styles.dateInput, isTiny && styles.dateInputFull]}
                                                value={customStart}
                                                onChangeText={setCustomStart}
                                                placeholder="YYYY-MM-DD start"
                                                placeholderTextColor={Colors.textSecondary}
                                            />
                                            <TextInput
                                                style={[styles.dateInput, isTiny && styles.dateInputFull]}
                                                value={customEnd}
                                                onChangeText={setCustomEnd}
                                                placeholder="YYYY-MM-DD end"
                                                placeholderTextColor={Colors.textSecondary}
                                            />
                                        </View>
                                    )}
                                </View>
                            </View>

                            {/* Selected focus crop chips */}
                            <View style={styles.selectedStrip}>
                                <Text style={styles.selectedCount}>
                                    {selectedCropIds.length} / 7 recommended · {MIN_CROPS}–{MAX_CROPS} allowed
                                </Text>
                                <View style={styles.chipWrap}>
                                    {selectedCropIds.map(id => {
                                        const c = cropMap.get(id);
                                        if (!c) return null;
                                        return (
                                            <TouchableOpacity key={id} style={styles.selectedChip} onPress={() => toggleCrop(id)}>
                                                <Text style={styles.selectedChipText}>{c.name}</Text>
                                                <BotanicalIcon name="x" size={12} color={Colors.primaryGreen} />
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>
                        </View>
                    </View>

                    {/* Search & MVP Scope Note */}
                    <View style={styles.searchWrap}>
                        <View style={styles.searchBox}>
                            <BotanicalIcon name="search" size={16} color={Colors.textSecondary} />
                            <TextInput
                                style={styles.searchInput}
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                                placeholder="Search validated crops (e.g. carrot, tomato, basil, lettuce)…"
                                placeholderTextColor={Colors.textSecondary}
                            />
                            {searchQuery.length > 0 && (
                                <TouchableOpacity onPress={() => setSearchQuery('')} style={{ padding: 4 }}>
                                    <BotanicalIcon name="x" size={15} color={Colors.textSecondary} />
                                </TouchableOpacity>
                            )}
                        </View>
                        <Text style={styles.scopeNote}>
                            Showing revenue-validated food &amp; herb crops; cut flowers coming once stem economics are verified.
                        </Text>
                    </View>

                    {/* Browser Body: CategorySidebar + ResponsiveGrid */}
                    <View style={[styles.browserBody, isMobile && { flexDirection: 'column' }]}>
                        <CategorySidebar
                            activeLabel={activeFilter.label}
                            onFilterChange={setActiveFilter}
                            isMobile={isMobile}
                        />
                        <View style={styles.gridColumn}>
                            <ResponsiveGrid
                                items={filteredCrops}
                                keyExtractor={(item) => item.id}
                                minItemWidth={154}
                                minColumns={2}
                                maxColumns={5}
                                gap={12}
                                renderItem={(crop, cardWidth) => (
                                    <SharedCropCard
                                        crop={crop}
                                        selected={selectedCropIds.includes(crop.id)}
                                        onPress={() => toggleCrop(crop.id)}
                                        cardWidth={cardWidth}
                                        friendlyMode={false}
                                    />
                                )}
                            />
                        </View>
                    </View>
                </ScrollView>
            ) : (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.planScroll, isMobile && styles.planScrollMobile]}>
                    {/* Step 2 Header & Strategy Toggle */}
                    <View style={styles.planHeaderRow}>
                        <ActionButton
                            label="Edit Crops"
                            variant="secondary"
                            icon="arrow-left"
                            onPress={handleEditCrops}
                        />
                        <View style={[styles.strategyRow, isMobile && styles.strategyRowMobile]}>
                            {[
                                { id: 'balanced', title: 'Balanced Mix', desc: 'Diversified target weighting' },
                                { id: 'space_efficient', title: 'Space-Efficient', desc: 'Favors higher revenue per sq ft' },
                            ].map(s => (
                                <TouchableOpacity
                                    key={s.id}
                                    style={[
                                        styles.strategyCard,
                                        isMobile && styles.strategyCardMobile,
                                        strategy === s.id && styles.strategyCardActive,
                                    ]}
                                    onPress={() => setStrategy(s.id)}
                                >
                                    <Text style={[styles.strategyTitle, strategy === s.id && styles.strategyTitleActive]}>
                                        {s.title}
                                    </Text>
                                    <Text style={[styles.strategyDesc, strategy === s.id && styles.strategyDescActive]}>
                                        {s.desc}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>

                    {/* Estimate Summary Note (single compact line — no unapproved KPI strip) */}
                    {planResult && (
                        <View style={styles.summaryPill}>
                            <Text style={styles.summaryMain}>
                                Target: ${Math.round((planResult.targetRevenueCents || 0) / 100).toLocaleString()}
                                {'  ·  '}
                                Projected Estimate: ${Math.round((planResult.projectedRevenueCents || 0) / 100).toLocaleString()}
                                {'  ·  '}
                                {planResult.channel === 'wholesale' ? 'Wholesale' : 'Farmers Market'}
                                {conservativeMode ? '  ·  Conservative (-20%)' : ''}
                            </Text>
                            <Text style={styles.summaryDisclaimer}>
                                Gross sales estimate only — not a guarantee of actual farm sales.
                            </Text>
                        </View>
                    )}

                    {/* Warnings / Excluded / Infeasible Banner */}
                    {planResult?.warnings?.length > 0 && (
                        <View style={styles.warningBox}>
                            {planResult.warnings.map((w, i) => (
                                <Text key={i} style={styles.warningText}>• {w}</Text>
                            ))}
                            {planResult.excludedCrops?.map(ex => (
                                <Text key={ex.cropId} style={styles.warningSub}>
                                    — {ex.cropName || ex.cropId}: {ex.reason}
                                </Text>
                            ))}
                        </View>
                    )}

                    {/* PRIMARY OUTPUT TABLE — STRICTLY plant counts, spacing, planting dates */}
                    <View style={[styles.tableCard, isCompactPlan && styles.tableCardCompact]}>
                        <Text style={[isCompactPlan ? TypeScale.pageTitleMobile : TypeScale.pageTitle, styles.tableTitle]}>
                            Your Planting &amp; Spacing Plan
                        </Text>
                        <Text style={styles.tableSubtitle}>
                            {planResult?.isRelativeSchedule
                                ? 'Relative planting weeks — set frost dates or custom dates in Edit Crops for exact calendar dates.'
                                : 'Local calendar planting dates based on your selected season window.'}
                        </Text>

                        {!planResult?.primaryPlan?.length ? (
                            <Text style={styles.emptyTableText}>
                                No feasible crops in the selected window. Adjust your growing window or crop selection.
                            </Text>
                        ) : isCompactPlan ? (
                            <View style={{ gap: 10, marginTop: 12 }}>
                                {planResult.primaryPlan.map(item => (
                                    <View key={item.cropId} style={styles.mobilePlanCard}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                                            <View style={styles.thumbWell}>
                                                {CROP_IMAGES[item.cropId] && (
                                                    <RNImage source={CROP_IMAGES[item.cropId]} style={styles.cropThumb} resizeMode="cover" />
                                                )}
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={styles.cropName}>{item.cropName}</Text>
                                                {item.variety ? <Text style={styles.cropVariety}>{item.variety}</Text> : null}
                                            </View>
                                            <View style={{ alignItems: 'flex-end' }}>
                                                <Text style={styles.plantCountLg}>{item.totalPlants.toLocaleString()}</Text>
                                                <Text style={styles.microLabel}>plants</Text>
                                            </View>
                                        </View>
                                        <Text style={styles.spacingMeta}>
                                            Plant Spacing: {item.inRowSpacingIn}″  ·  Row Spacing: {item.rowSpacingIn}″
                                        </Text>
                                        <View style={{ marginTop: 6, gap: 3 }}>
                                            {item.plantingDates.map(w => (
                                                <Text key={w.waveNumber} style={styles.waveText}>
                                                    Wave {w.waveNumber}: {w.plantDate || w.label}
                                                    {w.indoorStartDate ? ` (start indoors ${w.indoorStartDate})` : ''}
                                                    {` — ${w.plantsInWave.toLocaleString()} plants`}
                                                </Text>
                                            ))}
                                        </View>
                                    </View>
                                ))}
                            </View>
                        ) : (
                            <View style={styles.tableWrap}>
                                <View style={styles.tableHead}>
                                    <Text style={[styles.th, { flex: 2.2 }]}>Crop</Text>
                                    <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>Total Plants</Text>
                                    <Text style={[styles.th, { flex: 0.9, textAlign: 'center' }]}>Plant Spacing</Text>
                                    <Text style={[styles.th, { flex: 0.9, textAlign: 'center' }]}>Row Spacing</Text>
                                    <Text style={[styles.th, { flex: 2.6 }]}>Planting Dates / Waves</Text>
                                </View>
                                {planResult.primaryPlan.map((item, idx) => (
                                    <View key={item.cropId} style={[styles.tr, idx % 2 === 1 && styles.trAlt]}>
                                        <View style={{ flex: 2.2, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                            <View style={styles.thumbWell}>
                                                {CROP_IMAGES[item.cropId] && (
                                                    <RNImage source={CROP_IMAGES[item.cropId]} style={styles.cropThumb} resizeMode="cover" />
                                                )}
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={styles.cropName}>{item.cropName}</Text>
                                                {item.variety ? <Text style={styles.cropVariety}>{item.variety}</Text> : null}
                                            </View>
                                        </View>
                                        <Text style={[styles.td, styles.plantCountCell, { flex: 1, textAlign: 'right' }]}>
                                            {item.totalPlants.toLocaleString()}
                                        </Text>
                                        <Text style={[styles.td, styles.tabularCell, { flex: 0.9, textAlign: 'center' }]}>
                                            {item.inRowSpacingIn}″
                                        </Text>
                                        <Text style={[styles.td, styles.tabularCell, { flex: 0.9, textAlign: 'center' }]}>
                                            {item.rowSpacingIn}″
                                        </Text>
                                        <View style={{ flex: 2.6, gap: 2 }}>
                                            {item.plantingDates.map(w => (
                                                <Text key={w.waveNumber} style={styles.waveText}>
                                                    <Text style={{ fontFamily: FontFamily.sansBold }}>W{w.waveNumber}:</Text> {w.plantDate || w.label}
                                                    {w.indoorStartDate ? ` (indoors ${w.indoorStartDate})` : ''}
                                                    {` — ${w.plantsInWave.toLocaleString()} plants`}
                                                </Text>
                                            ))}
                                        </View>
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>

                    {/* Accordion 1: Fine-Tune Mix & Prices (collapsed by default) */}
                    <View style={styles.accordion}>
                        <TouchableOpacity style={styles.accordionHeader} onPress={() => setShowFineTune(v => !v)}>
                            <Text style={styles.accordionTitle}>Fine-Tune Mix &amp; Prices</Text>
                            <BotanicalIcon
                                name={showFineTune ? 'chevron-down' : 'chevron-right'}
                                size={18}
                                color={Colors.primaryGreen}
                            />
                        </TouchableOpacity>
                        {showFineTune && planResult?.primaryPlan && (
                            <View style={styles.accordionBody}>
                                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 8 }}>
                                    <TouchableOpacity style={styles.smallOutlineBtn} onPress={() => setLockedWeights({})}>
                                        <Text style={styles.smallOutlineBtnText}>Unlock All</Text>
                                    </TouchableOpacity>
                                </View>
                                {planResult.primaryPlan.map(item => {
                                    const d = planResult.detailsByCrop[item.cropId];
                                    const srcBadge = getPriceSourceLabel(d.priceSource);
                                    const pct = Math.round((d.weight || 0) * 100);
                                    const isLocked = Object.prototype.hasOwnProperty.call(lockedWeights, item.cropId);
                                    const isVeg = cropMap.get(item.cropId)?.production_type === 'vegetative';
                                    const curStart = startMethodOverrides[item.cropId] || (isVeg ? 'vegetative' : 'seed');
                                    return (
                                        <View key={item.cropId} style={styles.tuneRow}>
                                            <View style={{ flex: 1.4, minWidth: 130 }}>
                                                <Text style={styles.cropName}>{item.cropName}</Text>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                                    <View style={[styles.srcBadge, { backgroundColor: srcBadge.bg }]}>
                                                        <Text style={[styles.srcBadgeText, { color: srcBadge.color }]}>{srcBadge.label}</Text>
                                                    </View>
                                                    <Text style={styles.microLabel}>${d.effectivePrice}/{d.priceUnit}</Text>
                                                </View>
                                            </View>

                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                                <TouchableOpacity style={styles.stepBtn} onPress={() => handleAdjustWeight(item.cropId, -0.05)}>
                                                    <Text style={styles.stepBtnText}>−5%</Text>
                                                </TouchableOpacity>
                                                <Text style={styles.pctText}>{pct}%</Text>
                                                <TouchableOpacity style={styles.stepBtn} onPress={() => handleAdjustWeight(item.cropId, 0.05)}>
                                                    <Text style={styles.stepBtnText}>+5%</Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.lockBtn, isLocked && styles.lockBtnActive]}
                                                    onPress={() => handleToggleLock(item.cropId)}
                                                    accessibilityLabel={isLocked ? 'Unlock crop weight' : 'Lock crop weight'}
                                                >
                                                    <BotanicalIcon
                                                        name={isLocked ? 'lock' : 'unlock'}
                                                        size={13}
                                                        color={isLocked ? Colors.warningText : Colors.textSecondary}
                                                    />
                                                </TouchableOpacity>
                                            </View>

                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <Text style={styles.microLabel}>$/{d.priceUnit}</Text>
                                                <TextInput
                                                    style={styles.overrideInput}
                                                    value={priceOverrides[item.cropId] ? String(priceOverrides[item.cropId]) : ''}
                                                    onChangeText={txt => handlePriceOverride(item.cropId, txt)}
                                                    placeholder={String(d.effectivePrice)}
                                                    keyboardType="numeric"
                                                    placeholderTextColor={Colors.textSecondary}
                                                />
                                            </View>

                                            {!isVeg && (
                                                <TouchableOpacity
                                                    style={styles.smallOutlineBtn}
                                                    onPress={() => setStartMethodOverrides(prev => ({
                                                        ...prev,
                                                        [item.cropId]: curStart === 'purchased_starts' ? 'seed' : 'purchased_starts',
                                                    }))}
                                                >
                                                    <Text style={styles.smallOutlineBtnText}>
                                                        {curStart === 'purchased_starts' ? 'Starts' : 'Seed'}
                                                    </Text>
                                                </TouchableOpacity>
                                            )}
                                        </View>
                                    );
                                })}
                            </View>
                        )}
                    </View>

                    {/* Accordion 2: Optional Land, Seed & Farm Designer Tools (collapsed by default!) */}
                    <View style={styles.accordion}>
                        <TouchableOpacity style={styles.accordionHeader} onPress={() => setShowOptionalTools(v => !v)}>
                            <Text style={styles.accordionTitle}>Optional: Land, Seed &amp; Farm Designer Tools</Text>
                            <BotanicalIcon
                                name={showOptionalTools ? 'chevron-down' : 'chevron-right'}
                                size={18}
                                color={Colors.primaryGreen}
                            />
                        </TouchableOpacity>
                        {showOptionalTools && planResult?.primaryPlan && (
                            <View style={styles.accordionBody}>
                                <Text style={[styles.microLabel, { marginBottom: 8 }]}>
                                    Peak concurrent space reflects overlapping planting waves. Layout and procurement remain completely optional.
                                </Text>
                                {planResult.primaryPlan.map(item => {
                                    const d = planResult.detailsByCrop[item.cropId];
                                    return (
                                        <View key={item.cropId} style={[styles.optRow, isNarrow && styles.optRowStacked]}>
                                            <Text style={[styles.cropName, !isNarrow && { flex: 1.5 }]}>{item.cropName}</Text>
                                            <Text style={[styles.optStat, !isNarrow && { flex: 1.4 }]}>
                                                {d.seedsToSow !== null
                                                    ? `${d.seedsToSow.toLocaleString()} seeds`
                                                    : `${(d.startsOrPropagulesNeeded || 0).toLocaleString()} starts/cloves`}
                                            </Text>
                                            <Text style={[styles.optStat, !isNarrow && { flex: 1.3 }]}>
                                                ~{d.peakConcurrentRowFt.toLocaleString()} row ft ({d.peakConcurrentSqFt.toLocaleString()} sq ft)
                                            </Text>
                                            <Text style={[styles.optStat, !isNarrow && { flex: 1.3, textAlign: 'right' }]}>
                                                Alloc ${Math.round(d.allocatedRevenueCents / 100).toLocaleString()} / Est ${Math.round(d.projectedRevenueCents / 100).toLocaleString()}
                                            </Text>
                                        </View>
                                    );
                                })}
                                <ActionButton
                                    label="Send Selected Crops to Farm Designer"
                                    variant="primary"
                                    iconRight="arrow-right"
                                    onPress={handleSendToFarmDesigner}
                                    style={{ alignSelf: 'flex-start', marginTop: 8 }}
                                />
                            </View>
                        )}
                    </View>

                    <ActionButton
                        label="Export Planting & Spacing PDF"
                        variant="accent"
                        icon="file-text"
                        onPress={handleExportPdf}
                        fullWidth
                        style={{ marginTop: 4 }}
                    />
                </ScrollView>
            )}

            {/* Sticky Bottom CTA on Step 1 — appears once 3+ crops selected */}
            {step === 'select' && selectedCropIds.length >= MIN_CROPS && (
                <View
                    style={[
                        styles.bottomBar,
                        width < 768
                            ? { bottom: 58 + insets.bottom, paddingBottom: 12 }
                            : { paddingBottom: Math.max(12, insets.bottom + 8) },
                    ]}
                >
                    <TouchableOpacity
                        style={styles.bottomCtaBtn}
                        onPress={handleGoToPlan}
                        disabled={!canGenerate}
                        activeOpacity={0.86}
                        accessibilityRole="button"
                        accessibilityLabel={`${selectedCropIds.length} crops selected. Generate Planting Plan`}
                    >
                        <Text style={styles.bottomCtaText}>
                            {`${selectedCropIds.length} crops selected · Generate Planting Plan →`}
                        </Text>
                    </TouchableOpacity>
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.canvas },
    navExportBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(245,245,220,0.16)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.25)',
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: Radius.full,
    },
    navExportBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        color: Colors.cream,
        fontSize: 12,
    },
    railBar: {
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm + 2,
    },
    railInner: {
        width: '100%',
        maxWidth: 1080,
        alignSelf: 'center',
    },
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingHorizontal: Spacing.lg,
        paddingVertical: 9,
    },
    bannerWarn: { backgroundColor: Colors.warningBg },
    bannerSuccess: { backgroundColor: Colors.successBg },
    bannerText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.textPrimary,
        flex: 1,
    },
    bannerCloseBtn: { padding: 4 },

    settingsBar: {
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.lg,
    },
    settingsBarMobile: {
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.md,
    },
    settingsInner: {
        width: '100%',
        maxWidth: 1160,
        alignSelf: 'center',
        gap: Spacing.md,
    },
    settingsTopRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Spacing.lg,
        alignItems: 'flex-start',
    },
    eyebrow: {
        ...TypeScale.eyebrow,
        color: Colors.accentText,
        marginBottom: 4,
    },
    heading: {
        color: Colors.primaryGreen,
        marginBottom: 6,
    },
    subtext: {
        ...TypeScale.body,
        color: Colors.textSecondary,
        maxWidth: 540,
    },
    targetBox: {
        backgroundColor: Colors.inset,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        padding: Spacing.md,
        minWidth: 272,
    },
    targetBoxMobile: {
        width: '100%',
        minWidth: 0,
    },
    fieldLabel: {
        ...TypeScale.eyebrow,
        color: Colors.textSecondary,
        marginBottom: 6,
    },
    currencyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        borderRadius: Radius.sm,
        paddingHorizontal: 10,
        marginBottom: 10,
    },
    currencyRowFocused: {
        borderColor: Colors.primaryGreen,
        backgroundColor: '#FFFFFF',
    },
    currencyPrefix: {
        fontFamily: FontFamily.sansBold,
        fontSize: 20,
        color: Colors.textSecondary,
        marginRight: 4,
    },
    targetInput: {
        flex: 1,
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.primaryGreen,
        paddingVertical: 10,
        minHeight: 44,
        fontVariant: ['tabular-nums'],
    },
    presetRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
    presetChip: {
        paddingHorizontal: 11,
        paddingVertical: 8,
        minHeight: 40,
        minWidth: 48,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Radius.sm,
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    presetChipActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    presetChipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    presetChipTextActive: { color: Colors.cream },

    optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, alignItems: 'flex-start' },
    optionGroup: { gap: 2, maxWidth: '100%' },
    pillGroup: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', maxWidth: '100%' },
    segmented: {
        flexDirection: 'row',
        borderRadius: Radius.sm,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderControl,
    },
    segBtn: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 40, justifyContent: 'center', backgroundColor: Colors.surface },
    segBtnActive: { backgroundColor: Colors.primaryGreen },
    segBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.textPrimary,
    },
    segBtnTextActive: { color: Colors.cream },
    togglePill: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        minHeight: 40,
        justifyContent: 'center',
        borderRadius: Radius.full,
        borderWidth: 1,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.surface,
        flexShrink: 1,
    },
    togglePillActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    togglePillWarn: { backgroundColor: Colors.accentBg, borderColor: Colors.accentBg },
    togglePillText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.textPrimary,
    },
    togglePillTextActive: { color: Colors.cream },
    dateInputsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 6,
        maxWidth: '100%',
    },
    dateInputsRowStacked: {
        flexDirection: 'column',
        width: '100%',
    },
    dateInput: {
        width: 146,
        borderWidth: 1,
        borderColor: Colors.borderControl,
        borderRadius: Radius.sm,
        backgroundColor: Colors.surface,
        paddingHorizontal: 10,
        paddingVertical: 8,
        minHeight: 40,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    dateInputFull: {
        width: '100%',
    },

    selectedStrip: { gap: 6 },
    selectedCount: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12.5,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    selectedChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: Colors.selectedBg,
        borderWidth: 1,
        borderColor: Colors.selectedBorder,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: Radius.full,
    },
    selectedChipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },

    searchWrap: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.md,
        paddingBottom: Spacing.sm,
        gap: 6,
        width: '100%',
        maxWidth: 1160,
        alignSelf: 'center',
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        paddingHorizontal: 12,
        ...Elevation.subtle,
    },
    searchInput: {
        flex: 1,
        paddingVertical: 10,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
        ...Platform.select({ web: { outlineStyle: 'none' } }),
    },
    scopeNote: {
        ...TypeScale.meta,
        color: Colors.textSecondary,
        fontStyle: 'italic',
    },

    browserBody: {
        flexDirection: 'row',
        paddingHorizontal: Spacing.md,
        gap: Spacing.md,
        alignItems: 'flex-start',
        width: '100%',
        maxWidth: 1240,
        alignSelf: 'center',
    },
    gridColumn: {
        flex: 1,
        width: '100%',
        paddingBottom: 24,
    },

    bottomBar: {
        position: Platform.OS === 'web' ? 'fixed' : 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 40,
        backgroundColor: Colors.deepForest,
        borderTopWidth: 1,
        borderTopColor: 'rgba(210,180,140,0.2)',
        paddingHorizontal: Spacing.md,
        paddingTop: 12,
        alignItems: 'center',
        justifyContent: 'center',
        ...Elevation.lifted,
    },
    bottomCtaBtn: {
        width: '100%',
        maxWidth: 640,
        minHeight: 48,
        borderRadius: Radius.full,
        backgroundColor: Colors.accentBg,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: Spacing.lg,
        paddingVertical: 12,
    },
    bottomCtaText: {
        fontFamily: FontFamily.sansBold,
        color: Colors.cream,
        fontSize: 15,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    bottomMeta: {
        fontFamily: FontFamily.sansSemiBold,
        color: Colors.cream,
        fontSize: 13.5,
        fontVariant: ['tabular-nums'],
    },

    // Step 2
    planScroll: {
        padding: Spacing.lg,
        maxWidth: 1080,
        width: '100%',
        alignSelf: 'center',
        gap: Spacing.md,
        paddingBottom: 64,
    },
    planScrollMobile: {
        padding: Spacing.md,
    },
    planHeaderRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 12,
        justifyContent: 'space-between',
    },
    strategyRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', maxWidth: '100%' },
    strategyRowMobile: { flexDirection: 'column', width: '100%' },
    strategyCard: {
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.borderControl,
        borderRadius: Radius.md,
        paddingHorizontal: 14,
        paddingVertical: 9,
    },
    strategyCardMobile: {
        width: '100%',
    },
    strategyCardActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    strategyTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 13.5,
        color: Colors.primaryGreen,
    },
    strategyTitleActive: { color: Colors.cream },
    strategyDesc: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
    },
    strategyDescActive: { color: Colors.textInverseMuted },

    summaryPill: {
        backgroundColor: Colors.selectedBg,
        borderRadius: Radius.md,
        padding: Spacing.md,
        borderLeftWidth: 4,
        borderLeftColor: Colors.primaryGreen,
    },
    summaryMain: {
        fontFamily: FontFamily.sansBold,
        fontSize: 13.5,
        color: Colors.deepForest,
        fontVariant: ['tabular-nums'],
    },
    summaryDisclaimer: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textSecondary,
        fontStyle: 'italic',
        marginTop: 3,
    },

    warningBox: {
        backgroundColor: Colors.warningBg,
        borderWidth: 1,
        borderColor: '#E6C27A',
        borderRadius: Radius.md,
        padding: Spacing.md,
        gap: 4,
    },
    warningText: { fontFamily: FontFamily.sansSemiBold, fontSize: 12.5, color: Colors.warningText },
    warningSub: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.warningText, paddingLeft: 10 },

    tableCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        padding: Spacing.lg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    tableCardCompact: {
        padding: Spacing.sm + 4,
    },
    tableTitle: { color: Colors.primaryGreen },
    tableSubtitle: { ...TypeScale.meta, color: Colors.textSecondary, marginTop: 4 },
    emptyTableText: { ...TypeScale.body, color: Colors.textSecondary, paddingVertical: 16 },
    tableWrap: {
        marginTop: Spacing.md,
        borderRadius: Radius.md,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    tableHead: {
        flexDirection: 'row',
        backgroundColor: Colors.primaryGreen,
        paddingVertical: 11,
        paddingHorizontal: 14,
        alignItems: 'center',
    },
    th: {
        fontFamily: FontFamily.sansBold,
        color: Colors.cream,
        fontSize: 11,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    tr: {
        flexDirection: 'row',
        paddingVertical: 12,
        paddingHorizontal: 14,
        alignItems: 'center',
        borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative,
        backgroundColor: Colors.surface,
    },
    trAlt: { backgroundColor: Colors.canvas },
    td: { fontFamily: FontFamily.sansMedium, fontSize: 13.5, color: Colors.textPrimary },
    tabularCell: { fontVariant: ['tabular-nums'] },
    plantCountCell: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    thumbWell: {
        width: 42,
        height: 42,
        borderRadius: 8,
        backgroundColor: '#F3EFE6',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        overflow: 'hidden',
    },
    cropThumb: { width: '100%', height: '100%' },
    cropName: { fontFamily: FontFamily.sansBold, fontSize: 13.5, color: Colors.textPrimary },
    cropVariety: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary },
    waveText: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12.5,
        color: Colors.textPrimary,
        lineHeight: 18,
        fontVariant: ['tabular-nums'],
    },
    microLabel: { fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.textSecondary },

    mobilePlanCard: {
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        borderRadius: Radius.md,
        padding: 12,
        backgroundColor: Colors.canvas,
    },
    plantCountLg: {
        fontFamily: FontFamily.sansBold,
        fontSize: 21,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    spacingMeta: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },

    accordion: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        overflow: 'hidden',
    },
    accordionHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: Spacing.md,
        paddingVertical: 14,
        backgroundColor: Colors.inset,
    },
    accordionTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14.5,
        color: Colors.primaryGreen,
    },
    accordionBody: {
        padding: Spacing.md,
        gap: 10,
        borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative,
    },

    tuneRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    srcBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    srcBadgeText: { fontFamily: FontFamily.sansBold, fontSize: 10 },
    stepBtn: {
        backgroundColor: Colors.inset,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        paddingHorizontal: 10,
        paddingVertical: 8,
        minHeight: 40,
        minWidth: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
    },
    stepBtnText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.textPrimary },
    pctText: {
        width: 40,
        textAlign: 'center',
        fontFamily: FontFamily.sansBold,
        fontSize: 12.5,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    lockBtn: {
        minHeight: 40,
        minWidth: 40,
        padding: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
        backgroundColor: Colors.inset,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    lockBtnActive: { backgroundColor: Colors.warningBg, borderColor: '#E6C27A' },
    overrideInput: {
        width: 82,
        minHeight: 40,
        borderWidth: 1,
        borderColor: Colors.borderControl,
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 6,
        fontFamily: FontFamily.sansMedium,
        fontSize: 16,
        backgroundColor: Colors.surface,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    smallOutlineBtn: {
        borderWidth: 1,
        borderColor: Colors.borderControl,
        paddingHorizontal: 12,
        paddingVertical: 8,
        minHeight: 40,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 6,
        backgroundColor: Colors.surface,
    },
    smallOutlineBtnText: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.primaryGreen },

    optRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    optRowStacked: {
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 4,
    },
    optStat: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
});
