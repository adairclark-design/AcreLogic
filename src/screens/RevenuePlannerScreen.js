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
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, TextInput,
    ScrollView, Image as RNImage, useWindowDimensions, Platform,
} from 'react-native';
import { Colors, Typography, Spacing, Radius, Shadows } from '../theme';
import GlobalNavBar from '../components/GlobalNavBar';
import CategorySidebar from '../components/CategorySidebar';
import SharedCropCard from '../components/SharedCropCard';
import CROP_IMAGES from '../data/cropImages';
import { getRevenueEligibleCrops } from '../services/cropCatalog';
import { computeReverseRevenuePlan } from '../services/reverseRevenueEngine';
import { exportRevenuePlan } from '../services/planExporter';
import {
    loadRevenuePlanDraft,
    saveRevenuePlanDraft,
    loadSavedPlan,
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
    if (source === 'user_override') return { label: 'Custom', bg: '#E8F5E9', color: '#2E7D32' };
    if (source === 'crop_verified') return { label: 'Verified', bg: '#E3F2FD', color: '#1565C0' };
    if (source === 'category_estimate') return { label: 'Category Est.', bg: '#FFF8E1', color: '#8D6E00' };
    return { label: 'Unavailable', bg: '#FFEBEE', color: '#C62828' };
}

export default function RevenuePlannerScreen({ navigation, route }) {
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const savedPlan = useMemo(() => {
        try { return loadSavedPlan(); } catch { return null; }
    }, []);
    const farmProfile = route?.params?.farmProfile ?? savedPlan?.farmProfile ?? null;
    const planId = route?.params?.planId ?? savedPlan?.planId ?? null;

    const eligibleCrops = useMemo(() => getRevenueEligibleCrops({ includeFlowers: false }), []);
    const cropMap = useMemo(() => {
        const m = new Map();
        eligibleCrops.forEach(c => m.set(c.id, c));
        return m;
    }, [eligibleCrops]);

    // Load initial draft once
    const initialDraft = useMemo(() => loadRevenuePlanDraft() || {}, []);
    const farmHasFrost = hasFarmFrostDates(farmProfile);

    const [step, setStep] = useState(
        Array.isArray(initialDraft.selectedCropIds) && initialDraft.selectedCropIds.length >= MIN_CROPS && initialDraft.targetRevenueDollars > 0
            ? 'plan'
            : 'select'
    );
    const [targetInput, setTargetInput] = useState(
        initialDraft.targetRevenueDollars ? String(initialDraft.targetRevenueDollars) : '30000'
    );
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

    // Crop browser state
    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState({ label: 'All', filterFn: () => true });

    // Optional accordions (collapsed by default — creator guardrail!)
    const [showFineTune, setShowFineTune] = useState(false);
    const [showOptionalTools, setShowOptionalTools] = useState(false);
    const [statusBanner, setStatusBanner] = useState(null);

    // Build climate object cleanly (NEVER invent Jan 15 - Dec 15!)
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

    // Debounced autosave draft
    const saveTimerRef = useRef(null);
    useEffect(() => {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            saveRevenuePlanDraft({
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
            });
        }, 250);
        return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
    }, [
        targetRevenueDollars, selectedCropIds, strategy, channel, isOrganic,
        conservativeMode, windowMode, customStart, customEnd,
        priceOverrides, lockedWeights, startMethodOverrides,
    ]);

    // Filter eligible crops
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

    // Compute Reverse Revenue Plan whenever on Step 2 (or inputs valid)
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
            return { status: 'error', error: err.message, warnings: [err.message], primaryPlan: [], detailsByCrop: {}, excludedCrops: [] };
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

    const handleSendToFarmDesigner = () => {
        if (selectedCropIds.length === 0) return;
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

    const canGenerate = targetRevenueDollars > 0 && selectedCropIds.length >= MIN_CROPS && selectedCropIds.length <= MAX_CROPS;
    const gridCols = isMobile ? 2 : width >= 1200 ? 5 : width >= 920 ? 4 : 3;
    const browseWidth = isMobile ? width - 24 : width - 260;
    const cardWidth = Math.max(132, Math.floor((browseWidth - (gridCols - 1) * 12) / gridCols));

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
                            <Text style={styles.navExportBtnText}>📄 Export PDF</Text>
                        </TouchableOpacity>
                    ) : <View />
                }
            />

            {statusBanner && (
                <View style={[styles.banner, statusBanner.type === 'warn' ? styles.bannerWarn : styles.bannerSuccess]}>
                    <Text style={styles.bannerText}>{statusBanner.text}</Text>
                    <TouchableOpacity onPress={() => setStatusBanner(null)}>
                        <Text style={styles.bannerClose}>✕</Text>
                    </TouchableOpacity>
                </View>
            )}

            {step === 'select' ? (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 110 }}>
                    {/* Compact Settings Bar */}
                    <View style={styles.settingsBar}>
                        <View style={styles.settingsTopRow}>
                            <View style={{ flex: 1, minWidth: 220 }}>
                                <Text style={styles.eyebrow}>REVERSE-ENGINEER REVENUE GOAL</Text>
                                <Text style={styles.heading}>What do you want to earn this season?</Text>
                                <Text style={styles.subtext}>
                                    Pick ~7 focus crops (3–12 allowed). We output only plant counts, spacing, and planting dates — the rest is up to you.
                                </Text>
                            </View>
                            <View style={styles.targetBox}>
                                <Text style={styles.fieldLabel}>Gross Target ($)</Text>
                                <TextInput
                                    style={styles.targetInput}
                                    value={targetInput}
                                    onChangeText={setTargetInput}
                                    keyboardType="numeric"
                                    placeholder="30000"
                                    placeholderTextColor="rgba(45,79,30,0.35)"
                                />
                                <View style={styles.presetRow}>
                                    {TARGET_PRESETS.map(val => {
                                        const active = Math.round(targetRevenueDollars) === val;
                                        return (
                                            <TouchableOpacity
                                                key={val}
                                                style={[styles.presetChip, active && styles.presetChipActive]}
                                                onPress={() => setTargetInput(String(val))}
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

                        {/* Channel, Toggles & Optional Window */}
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
                                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                                    <TouchableOpacity
                                        style={[styles.togglePill, isOrganic && styles.togglePillActive]}
                                        onPress={() => setIsOrganic(v => !v)}
                                    >
                                        <Text style={[styles.togglePillText, isOrganic && styles.togglePillTextActive]}>
                                            🌿 Organic
                                        </Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.togglePill, conservativeMode && styles.togglePillWarn]}
                                        onPress={() => setConservativeMode(v => !v)}
                                    >
                                        <Text style={[styles.togglePillText, conservativeMode && styles.togglePillTextActive]}>
                                            🛡️ Conservative (-20% yield)
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            <View style={styles.optionGroup}>
                                <Text style={styles.fieldLabel}>Growing Window</Text>
                                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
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
                                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                                        <TextInput
                                            style={styles.dateInput}
                                            value={customStart}
                                            onChangeText={setCustomStart}
                                            placeholder="YYYY-MM-DD start"
                                            placeholderTextColor="rgba(45,79,30,0.35)"
                                        />
                                        <TextInput
                                            style={styles.dateInput}
                                            value={customEnd}
                                            onChangeText={setCustomEnd}
                                            placeholder="YYYY-MM-DD end"
                                            placeholderTextColor="rgba(45,79,30,0.35)"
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
                                            <Text style={styles.selectedChipText}>{c.name} ×</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>
                    </View>

                    {/* Search & MVP Scope Note */}
                    <View style={styles.searchRow}>
                        <TextInput
                            style={styles.searchInput}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            placeholder="Search validated crops (e.g. carrot, tomato, basil, lettuce)…"
                            placeholderTextColor="rgba(45,79,30,0.4)"
                        />
                        <Text style={styles.scopeNote}>
                            Showing revenue-validated food &amp; herb crops; cut flowers coming once stem economics are verified.
                        </Text>
                    </View>

                    {/* Browser Body: CategorySidebar + SharedCropCard Grid */}
                    <View style={[styles.browserBody, isMobile && { flexDirection: 'column' }]}>
                        <CategorySidebar
                            activeLabel={activeFilter.label}
                            onFilterChange={setActiveFilter}
                            isMobile={isMobile}
                        />
                        <View style={styles.gridWrap}>
                            {filteredCrops.map(crop => (
                                <SharedCropCard
                                    key={crop.id}
                                    crop={crop}
                                    selected={selectedCropIds.includes(crop.id)}
                                    onPress={() => toggleCrop(crop.id)}
                                    cardWidth={cardWidth}
                                    friendlyMode={false}
                                />
                            ))}
                        </View>
                    </View>
                </ScrollView>
            ) : (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.planScroll}>
                    {/* Step 2 Header & Strategy Toggle */}
                    <View style={styles.planHeaderRow}>
                        <TouchableOpacity style={styles.editBtn} onPress={() => setStep('select')}>
                            <Text style={styles.editBtnText}>← Edit Crops</Text>
                        </TouchableOpacity>
                        <View style={styles.strategyRow}>
                            {[
                                { id: 'balanced', title: 'Balanced Mix', desc: 'Diversified target weighting' },
                                { id: 'space_efficient', title: 'Space-Efficient', desc: 'Favors higher revenue per sq ft' },
                            ].map(s => (
                                <TouchableOpacity
                                    key={s.id}
                                    style={[styles.strategyCard, strategy === s.id && styles.strategyCardActive]}
                                    onPress={() => setStrategy(s.id)}
                                >
                                    <Text style={[styles.strategyTitle, strategy === s.id && styles.strategyTitleActive]}>
                                        {s.title}
                                    </Text>
                                    <Text style={[styles.strategyDesc, strategy === s.id && { color: 'rgba(245,245,220,0.85)' }]}>
                                        {s.desc}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>

                    {/* Estimate Summary Pill */}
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
                                <Text key={i} style={styles.warningText}>⚠️ {w}</Text>
                            ))}
                            {planResult.excludedCrops?.map(ex => (
                                <Text key={ex.cropId} style={styles.warningSub}>
                                    • {ex.cropName || ex.cropId}: {ex.reason}
                                </Text>
                            ))}
                        </View>
                    )}

                    {/* PRIMARY OUTPUT TABLE — STRICTLY plant counts, spacing, planting dates */}
                    <View style={styles.tableCard}>
                        <Text style={styles.tableTitle}>Your Planting &amp; Spacing Plan</Text>
                        <Text style={styles.tableSubtitle}>
                            {planResult?.isRelativeSchedule
                                ? 'Relative planting weeks — set frost dates or custom dates in Edit Crops for exact calendar dates.'
                                : 'Local calendar planting dates based on your selected season window.'}
                        </Text>

                        {!planResult?.primaryPlan?.length ? (
                            <Text style={{ color: Colors.mutedText, paddingVertical: 16 }}>
                                No feasible crops in the selected window. Adjust your growing window or crop selection.
                            </Text>
                        ) : isMobile ? (
                            <View style={{ gap: 10, marginTop: 10 }}>
                                {planResult.primaryPlan.map(item => (
                                    <View key={item.cropId} style={styles.mobilePlanCard}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                                            {CROP_IMAGES[item.cropId] && (
                                                <RNImage source={CROP_IMAGES[item.cropId]} style={styles.cropThumb} />
                                            )}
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
                                            {CROP_IMAGES[item.cropId] && (
                                                <RNImage source={CROP_IMAGES[item.cropId]} style={styles.cropThumb} />
                                            )}
                                            <View style={{ flex: 1 }}>
                                                <Text style={styles.cropName}>{item.cropName}</Text>
                                                {item.variety ? <Text style={styles.cropVariety}>{item.variety}</Text> : null}
                                            </View>
                                        </View>
                                        <Text style={[styles.td, styles.plantCountCell, { flex: 1, textAlign: 'right' }]}>
                                            {item.totalPlants.toLocaleString()}
                                        </Text>
                                        <Text style={[styles.td, { flex: 0.9, textAlign: 'center' }]}>
                                            {item.inRowSpacingIn}″
                                        </Text>
                                        <Text style={[styles.td, { flex: 0.9, textAlign: 'center' }]}>
                                            {item.rowSpacingIn}″
                                        </Text>
                                        <View style={{ flex: 2.6, gap: 2 }}>
                                            {item.plantingDates.map(w => (
                                                <Text key={w.waveNumber} style={styles.waveText}>
                                                    <Text style={{ fontWeight: '700' }}>W{w.waveNumber}:</Text> {w.plantDate || w.label}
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
                            <Text style={styles.accordionChevron}>{showFineTune ? '▾' : '▸'}</Text>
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
                                                >
                                                    <Text style={{ fontSize: 12 }}>{isLocked ? '🔒' : '🔓'}</Text>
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
                                                    placeholderTextColor="rgba(45,79,30,0.35)"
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
                            <Text style={styles.accordionChevron}>{showOptionalTools ? '▾' : '▸'}</Text>
                        </TouchableOpacity>
                        {showOptionalTools && planResult?.primaryPlan && (
                            <View style={styles.accordionBody}>
                                <Text style={[styles.microLabel, { marginBottom: 8 }]}>
                                    Peak concurrent space reflects overlapping planting waves. Layout and procurement remain completely optional.
                                </Text>
                                {planResult.primaryPlan.map(item => {
                                    const d = planResult.detailsByCrop[item.cropId];
                                    return (
                                        <View key={item.cropId} style={styles.optRow}>
                                            <Text style={[styles.cropName, { flex: 1.5 }]}>{item.cropName}</Text>
                                            <Text style={[styles.optStat, { flex: 1.4 }]}>
                                                {d.seedsToSow !== null
                                                    ? `${d.seedsToSow.toLocaleString()} seeds`
                                                    : `${(d.startsOrPropagulesNeeded || 0).toLocaleString()} starts/cloves`}
                                            </Text>
                                            <Text style={[styles.optStat, { flex: 1.3 }]}>
                                                ~{d.peakConcurrentRowFt.toLocaleString()} row ft ({d.peakConcurrentSqFt.toLocaleString()} sq ft)
                                            </Text>
                                            <Text style={[styles.optStat, { flex: 1.3, textAlign: 'right' }]}>
                                                Alloc ${Math.round(d.allocatedRevenueCents / 100).toLocaleString()} / Est ${Math.round(d.projectedRevenueCents / 100).toLocaleString()}
                                            </Text>
                                        </View>
                                    );
                                })}
                                <TouchableOpacity style={styles.handoffBtn} onPress={handleSendToFarmDesigner}>
                                    <Text style={styles.handoffBtnText}>Send Selected Crops to Farm Designer →</Text>
                                </TouchableOpacity>
                            </View>
                        )}
                    </View>

                    {/* Primary Export Action */}
                    <TouchableOpacity style={styles.exportPrimaryBtn} onPress={handleExportPdf}>
                        <Text style={styles.exportPrimaryBtnText}>📄 Export Planting &amp; Spacing PDF</Text>
                    </TouchableOpacity>
                </ScrollView>
            )}

            {/* Sticky Bottom CTA on Step 1 */}
            {step === 'select' && (
                <View style={styles.bottomBar}>
                    <Text style={styles.bottomMeta}>
                        {selectedCropIds.length < MIN_CROPS
                            ? `Select at least ${MIN_CROPS} focus crops (${selectedCropIds.length}/${MIN_CROPS})`
                            : `${selectedCropIds.length} crops selected · Target $${Math.round(targetRevenueDollars).toLocaleString()}`}
                    </Text>
                    <TouchableOpacity
                        style={[styles.generateBtn, !canGenerate && styles.generateBtnDisabled]}
                        disabled={!canGenerate}
                        onPress={() => setStep('plan')}
                    >
                        <Text style={styles.generateBtnText}>Generate Planting Plan →</Text>
                    </TouchableOpacity>
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F2EB' },
    navExportBtn: {
        backgroundColor: 'rgba(255,255,255,0.2)',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: Radius.md,
    },
    navExportBtnText: { color: Colors.cream, fontWeight: '800', fontSize: 12 },
    banner: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 16, paddingVertical: 8,
    },
    bannerWarn: { backgroundColor: '#FFF3E0' },
    bannerSuccess: { backgroundColor: '#E8F5E9' },
    bannerText: { fontSize: 12, fontWeight: '700', color: '#263238', flex: 1 },
    bannerClose: { fontSize: 14, fontWeight: '800', color: '#5D5A52', paddingLeft: 10 },

    settingsBar: {
        backgroundColor: '#FAF8F4',
        borderBottomWidth: 1,
        borderBottomColor: '#E4DFD2',
        padding: Spacing.md,
        gap: 12,
    },
    settingsTopRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
    eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.8, color: Colors.burntOrange ?? '#BF360C', marginBottom: 4 },
    heading: { fontSize: 22, fontWeight: '900', color: Colors.primaryGreen, marginBottom: 4 },
    subtext: { fontSize: 12, color: Colors.mutedText, lineHeight: 17, maxWidth: 520 },
    targetBox: {
        backgroundColor: '#FFFFFF',
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: '#DCD6C6',
        padding: 10,
        minWidth: 260,
    },
    fieldLabel: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.7, color: '#5D6B57', marginBottom: 4 },
    targetInput: {
        fontSize: 22, fontWeight: '900', color: Colors.primaryGreen,
        borderBottomWidth: 2, borderBottomColor: Colors.primaryGreen,
        paddingVertical: 4, marginBottom: 8,
    },
    presetRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
    presetChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#EFECE4' },
    presetChipActive: { backgroundColor: Colors.primaryGreen },
    presetChipText: { fontSize: 11, fontWeight: '700', color: '#3E4D37' },
    presetChipTextActive: { color: Colors.cream },

    optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
    optionGroup: { gap: 4 },
    segmented: { flexDirection: 'row', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#CFC8B6' },
    segBtn: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#FFFFFF' },
    segBtnActive: { backgroundColor: Colors.primaryGreen },
    segBtnText: { fontSize: 12, fontWeight: '700', color: '#3E4D37' },
    segBtnTextActive: { color: Colors.cream },
    togglePill: {
        paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16,
        borderWidth: 1, borderColor: '#CFC8B6', backgroundColor: '#FFFFFF',
    },
    togglePillActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    togglePillWarn: { backgroundColor: '#6D4C41', borderColor: '#6D4C41' },
    togglePillText: { fontSize: 11, fontWeight: '700', color: '#3E4D37' },
    togglePillTextActive: { color: Colors.cream },
    dateInput: {
        width: 140, borderWidth: 1, borderColor: '#CFC8B6', borderRadius: 6,
        backgroundColor: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 5, fontSize: 12,
    },

    selectedStrip: { gap: 6 },
    selectedCount: { fontSize: 12, fontWeight: '800', color: Colors.primaryGreen },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    selectedChip: { backgroundColor: '#E8F0E4', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
    selectedChipText: { fontSize: 11, fontWeight: '700', color: Colors.primaryGreen },

    searchRow: { paddingHorizontal: Spacing.md, paddingTop: 12, paddingBottom: 8, gap: 6 },
    searchInput: {
        backgroundColor: '#FFFFFF', borderRadius: Radius.md, borderWidth: 1, borderColor: '#DCD6C6',
        paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, color: Colors.darkText,
    },
    scopeNote: { fontSize: 11, color: '#6E7568', fontStyle: 'italic' },

    browserBody: { flexDirection: 'row', paddingHorizontal: 12, gap: 12, alignItems: 'flex-start' },
    gridWrap: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingBottom: 24 },

    bottomBar: {
        position: 'absolute', left: 0, right: 0, bottom: 0,
        backgroundColor: '#1B3410', paddingHorizontal: Spacing.lg, paddingVertical: 14,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10,
    },
    bottomMeta: { color: 'rgba(245,245,220,0.88)', fontSize: 13, fontWeight: '700' },
    generateBtn: { backgroundColor: Colors.burntOrange ?? '#BF360C', paddingHorizontal: 20, paddingVertical: 11, borderRadius: Radius.md },
    generateBtnDisabled: { opacity: 0.45 },
    generateBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },

    // Step 2
    planScroll: { padding: Spacing.md, maxWidth: 1080, width: '100%', alignSelf: 'center', gap: 14, paddingBottom: 60 },
    planHeaderRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, justifyContent: 'space-between' },
    editBtn: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CFC8B6', paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.md },
    editBtnText: { fontWeight: '800', fontSize: 13, color: Colors.primaryGreen },
    strategyRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    strategyCard: {
        backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CFC8B6',
        borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 8,
    },
    strategyCardActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    strategyTitle: { fontSize: 13, fontWeight: '800', color: Colors.primaryGreen },
    strategyTitleActive: { color: Colors.cream },
    strategyDesc: { fontSize: 11, color: Colors.mutedText },

    summaryPill: {
        backgroundColor: '#E8F0E4', borderRadius: Radius.md, padding: 12,
        borderLeftWidth: 4, borderLeftColor: Colors.primaryGreen,
    },
    summaryMain: { fontSize: 13, fontWeight: '800', color: '#1B3410' },
    summaryDisclaimer: { fontSize: 11, fontStyle: 'italic', color: '#4E5D47', marginTop: 3 },

    warningBox: {
        backgroundColor: '#FFF8E1', borderWidth: 1, borderColor: '#F0D483',
        borderRadius: Radius.md, padding: 10, gap: 3,
    },
    warningText: { fontSize: 12, fontWeight: '700', color: '#6E5200' },
    warningSub: { fontSize: 11, color: '#7A6218', paddingLeft: 8 },

    tableCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E4DFD2', ...Shadows.card },
    tableTitle: { fontSize: 19, fontWeight: '900', color: Colors.primaryGreen },
    tableSubtitle: { fontSize: 12, color: Colors.mutedText, marginTop: 2 },
    tableWrap: { marginTop: 12, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#E4DFD2' },
    tableHead: { flexDirection: 'row', backgroundColor: Colors.primaryGreen, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center' },
    th: { color: Colors.cream, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
    tr: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center', borderTopWidth: 1, borderTopColor: '#ECE7DC' },
    trAlt: { backgroundColor: '#FAF8F3' },
    td: { fontSize: 13, color: '#263238' },
    plantCountCell: { fontSize: 15, fontWeight: '900', color: Colors.primaryGreen },
    cropThumb: { width: 38, height: 38, borderRadius: 8, backgroundColor: '#EFECE4' },
    cropName: { fontSize: 13, fontWeight: '800', color: '#1B3410' },
    cropVariety: { fontSize: 11, color: '#6E7568' },
    waveText: { fontSize: 11, color: '#2E3A2A', lineHeight: 16 },
    microLabel: { fontSize: 11, color: '#6E7568' },

    mobilePlanCard: {
        borderWidth: 1, borderColor: '#E4DFD2', borderRadius: 10,
        padding: 12, backgroundColor: '#FAF8F3',
    },
    plantCountLg: { fontSize: 20, fontWeight: '900', color: Colors.primaryGreen },
    spacingMeta: { fontSize: 12, fontWeight: '700', color: '#3E4D37' },

    accordion: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E4DFD2', overflow: 'hidden' },
    accordionHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingHorizontal: 16, paddingVertical: 13, backgroundColor: '#FAF8F4',
    },
    accordionTitle: { fontSize: 14, fontWeight: '800', color: Colors.primaryGreen },
    accordionChevron: { fontSize: 15, color: Colors.primaryGreen, fontWeight: '800' },
    accordionBody: { padding: 14, gap: 10, borderTopWidth: 1, borderTopColor: '#ECE7DC' },

    tuneRow: {
        flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10,
        paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F0ECE2',
    },
    srcBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    srcBadgeText: { fontSize: 9, fontWeight: '800' },
    stepBtn: { backgroundColor: '#EFECE4', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
    stepBtnText: { fontSize: 11, fontWeight: '800', color: '#2E3A2A' },
    pctText: { width: 38, textAlign: 'center', fontSize: 12, fontWeight: '800', color: Colors.primaryGreen },
    lockBtn: { padding: 5, borderRadius: 6, backgroundColor: '#EFECE4' },
    lockBtnActive: { backgroundColor: '#FFE082' },
    overrideInput: {
        width: 72, borderWidth: 1, borderColor: '#CFC8B6', borderRadius: 6,
        paddingHorizontal: 7, paddingVertical: 4, fontSize: 12, backgroundColor: '#FFFFFF',
    },
    smallOutlineBtn: { borderWidth: 1, borderColor: '#CFC8B6', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
    smallOutlineBtnText: { fontSize: 11, fontWeight: '700', color: Colors.primaryGreen },

    optRow: {
        flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8,
        paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F0ECE2',
    },
    optStat: { fontSize: 11, color: '#3E4D37' },
    handoffBtn: {
        marginTop: 10, backgroundColor: Colors.primaryGreen,
        paddingVertical: 11, paddingHorizontal: 18, borderRadius: Radius.md, alignSelf: 'flex-start',
    },
    handoffBtnText: { color: Colors.cream, fontWeight: '800', fontSize: 13 },

    exportPrimaryBtn: {
        backgroundColor: Colors.burntOrange ?? '#BF360C',
        paddingVertical: 14, borderRadius: Radius.md, alignItems: 'center', marginTop: 4,
    },
    exportPrimaryBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
});
