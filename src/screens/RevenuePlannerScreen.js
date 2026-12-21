import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView, useWindowDimensions } from 'react-native';
import { PlanColors as Colors, PlanType as TypeScale, FontFamily } from '../theme';
import { Catalog, Choice, Expand, Ledger, Workspace, m } from '../components/ui/Market';
import { formatCropDisplayName } from '../utils/cropDisplay';
import { Link, e } from '../components/ui/Entry';
import GlobalNavBar from '../components/GlobalNavBar';
import SharedCropCard from '../components/SharedCropCard';
import { ActionButton, ResponsiveGrid, StepProgressRail } from '../components/ui';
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
    if (source === 'crop_verified') return { label: 'Verified', bg: Colors.infoBg, color: Colors.infoText };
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
    const compact = width < 960;
    const [settings, setSettings] = useState(false);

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
        setShowFineTune(false);
        setShowOptionalTools(false);
        setNotes(false);
        setSettings(false);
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

    const [notes, setNotes] = useState(false);
    const rows = planResult?.primaryPlan ?? [];
    const selecting = step === 'select';
    const target = <View style={e.copy}>
        <Text style={e.label}>Seasonal sales target</Text>
        <View dataSet={{ inputFrame: true }} style={[styles.currency, targetFocused && styles.focus]}>
            <Text style={styles.currencyPrefix}>$</Text>
            <TextInput style={m.input} inputMode="decimal" keyboardType="numeric" placeholder="30,000"
                placeholderTextColor={Colors.textMuted} value={targetInput}
                onChangeText={txt => setTargetInput(txt.replace(/[^0-9.,]/g, ''))}
                onFocus={handleTargetFocus} onBlur={handleTargetBlur} accessibilityLabel="Gross revenue target in dollars" />
        </View>
    </View>;
    const options = <>
        <View style={m.wrap}>
            {TARGET_PRESETS.map(val => <Choice key={val} label={'$' + val / 1000 + 'k'}
                selected={Math.round(targetRevenueDollars) === val} onPress={() => {
                    setTargetInput(val.toLocaleString('en-US'));
                    flushDraftNow({ ...latestDraftRef.current, targetRevenueDollars: val });
                }} />)}
        </View>
        <Text style={e.label}>Sales channel</Text>
        <View style={m.wrap}>
            {[{ id: 'farmers_market', label: 'Farmers market' }, { id: 'wholesale', label: 'Wholesale' }].map(ch =>
                <Choice key={ch.id} label={ch.label} selected={channel === ch.id} onPress={() => setChannel(ch.id)} />)}
            <Choice label="Organic" selected={isOrganic} onPress={() => setIsOrganic(v => !v)} />
            <Choice label="Conservative (−20% yield)" selected={conservativeMode} onPress={() => setConservativeMode(v => !v)} />
        </View>
        <Text style={e.label}>Growing window</Text>
        <View style={m.wrap}>
            {farmHasFrost && <Choice label="Farm frost dates" selected={windowMode === 'frost'} onPress={() => setWindowMode('frost')} />}
            <Choice label="Custom dates" selected={windowMode === 'custom'} onPress={() => setWindowMode('custom')} />
            <Choice label="Relative weeks" selected={windowMode === 'relative'} onPress={() => setWindowMode('relative')} />
        </View>
        {windowMode === 'custom' && <>
            <TextInput style={e.field} value={customStart} onChangeText={setCustomStart} accessibilityLabel="Window start"
                placeholder="Start YYYY-MM-DD" placeholderTextColor={Colors.textMuted} />
            <TextInput style={e.field} value={customEnd} onChangeText={setCustomEnd} accessibilityLabel="Window end"
                placeholder="End YYYY-MM-DD" placeholderTextColor={Colors.textMuted} />
        </>}
        <Text style={e.caption}>Choose 3–12 food or herb crops with verified yield data. Cut flowers are excluded.</Text>
        <View style={m.wrap}>
            {selectedCropIds.map(id => <Link icon="x" key={id} label={cropMap.get(id)?.name || id} onPress={() => toggleCrop(id)} />)}
        </View>
    </>;
    return <View style={[m.page, styles.page]}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="RevenuePlanner"
            rightAction={!selecting && rows.length ? <Link label="Export PDF" icon="file-text" iconOnly={width < 480} onPress={handleExportPdf} /> : null} />
        <Workspace>
            <View style={m.toolbar}>
                <View style={e.flex}>
                    <StepProgressRail compact steps={['Goal & Focus Crops', 'Planting & Spacing Plan']} currentStep={selecting ? 0 : 1} />
                    <Text style={e.title} accessibilityRole="header">{selecting ? 'Revenue goal' : 'Planting and spacing'}</Text>
                </View>
                {!selecting && <Link label="Edit crops" icon="edit-2" onPress={handleEditCrops} />}
            </View>
            {!!statusBanner && <View style={e.row}>
                <Text accessibilityLiveRegion="polite" style={[e.body, e.flex]}>{statusBanner.text}</Text>
                <Link label="Dismiss" iconOnly icon="x" onPress={() => setStatusBanner(null)} />
            </View>}
            {selecting ? <>
                <View style={[e.flex, compact ? styles.stack : styles.split]}>
                    {compact ? <>
                        {target}
                        <Link label={settings ? 'Back to crops' : 'Presets, channel and dates'} icon={settings ? 'arrow-left' : 'sliders'}
                            onPress={() => setSettings(v => !v)} />
                        {settings && <ScrollView style={e.flex} contentContainerStyle={e.stack} keyboardShouldPersistTaps="handled">{options}</ScrollView>}
                    </> : <ScrollView style={styles.side} contentContainerStyle={e.sheet} keyboardShouldPersistTaps="handled">
                        {target}{options}
                    </ScrollView>}
                    {(!compact || !settings) && <Catalog category={activeFilter.label} onCategory={setActiveFilter}
                        count={filteredCrops.length} query={searchQuery} setQuery={setSearchQuery}>
                        <ResponsiveGrid virtualized filterKey={activeFilter.label + '/' + searchQuery} items={filteredCrops}
                            minItemWidth={width < 600 ? 140 : 156} maxColumns={6} gap={12}
                            renderItem={crop => <SharedCropCard crop={crop} selected={selectedCropIds.includes(crop.id)} onPress={toggleCrop} />} />
                    </Catalog>}
                </View>
                <View style={m.toolbar}>
                    <Text style={[e.label, e.flex]}>{selectedCropIds.length} selected · 3–12 crops</Text>
                    <ActionButton label="Generate plan" variant="plan" onPress={handleGoToPlan} disabled={!canGenerate} />
                </View>
            </> : <ScrollView contentContainerStyle={m.scroll} keyboardShouldPersistTaps="handled">
                {!rows.length ? <Text style={m.note}>No crops fit this window. Edit your crops or growing dates.</Text> :
                    <Ledger compact={[1, 2, 3]} rows={rows} rowKey={item => item.cropId}
                        labels={['Crop', 'Total Plants', 'Plant Spacing', 'Row Spacing', 'Planting Dates/Waves']}
                        widths={['26%', '14%', '16%', '16%', '28%']} alignEnd={[1, 2, 3]}
                        cells={item => [
                            <Text style={e.label}>{formatCropDisplayName(item.cropName, item.variety)}</Text>, item.totalPlants.toLocaleString(),
                            item.inRowSpacingIn + '″', item.rowSpacingIn + '″',
                            <View style={e.copy}>{item.plantingDates.map(w => <View key={w.waveNumber}>
                                <Text style={e.label}>Wave {w.waveNumber} · {w.plantDate || w.label}</Text>
                                <Text style={e.body}>{w.plantsInWave.toLocaleString()} plants{w.indoorStartDate ? ' · Start indoors ' + w.indoorStartDate : ''}</Text>
                            </View>)}</View>,
                        ]} />}
                {planResult?.isRelativeSchedule && <Text style={e.caption}>Choose frost dates or custom dates in Edit crops for calendar dates.</Text>}
                {!!(planResult?.warnings?.length || planResult?.excludedCrops?.length) &&
                    <Expand title="Planning notes" open={notes} toggle={() => setNotes(v => !v)}>
                        {planResult.warnings?.map((warning, i) => <Text key={i} style={e.body}>{warning}</Text>)}
                        {planResult.excludedCrops?.map(ex => <Text key={ex.cropId} style={e.body}>{ex.cropName || ex.cropId} · {ex.reason}</Text>)}
                    </Expand>}
                <Expand title="Fine-tune mix and prices" open={showFineTune} toggle={() => setShowFineTune(v => !v)}>
                    <View style={m.wrap}>
                        <Choice label="Balanced mix" selected={strategy === 'balanced'} onPress={() => setStrategy('balanced')} />
                        <Choice label="Space-efficient" selected={strategy === 'space_efficient'} onPress={() => setStrategy('space_efficient')} />
                        <Link label="Unlock all" icon="unlock" onPress={() => setLockedWeights({})} />
                    </View>
                    <Text style={e.caption}>Balanced mixes spread the target across crops. Space-efficient mixes favor higher sales per square foot.</Text>
                    {!!planResult && <Text style={m.note}>Target ${Math.round(planResult.targetRevenueCents / 100).toLocaleString()} · Estimated gross sales ${Math.round(planResult.projectedRevenueCents / 100).toLocaleString()} · {channel === 'wholesale' ? 'Wholesale' : 'Farmers market'}{conservativeMode ? ' · Conservative (−20%)' : ''}</Text>}
                    {rows.map(item => {
                        const id = item.cropId;
                        const d = planResult.detailsByCrop[id];
                        const locked = Object.prototype.hasOwnProperty.call(lockedWeights, id);
                        const starts = startMethodOverrides[id] === 'purchased_starts';
                        const source = getPriceSourceLabel(d.priceSource);
                        return <View key={id} style={[m.rule, styles.details]}>
                            <Text style={e.label}>{item.cropName} · ${d.effectivePrice}/{d.priceUnit} · {source.label}</Text>
                            <View style={m.wrap}>
                                <Link label="−5%" onPress={() => handleAdjustWeight(id, -0.05)} />
                                <Text style={m.value}>{Math.round(d.weight * 100)}%</Text>
                                <Link label="+5%" onPress={() => handleAdjustWeight(id, 0.05)} />
                                <Link label={locked ? 'Unlock crop weight' : 'Lock crop weight'} iconOnly icon={locked ? 'lock' : 'unlock'} onPress={() => handleToggleLock(id)} />
                                <TextInput style={[e.field, styles.price]} inputMode="decimal" keyboardType="decimal-pad"
                                    accessibilityLabel={item.cropName + ' price per ' + d.priceUnit} placeholder={String(d.effectivePrice)}
                                    placeholderTextColor={Colors.textMuted} value={priceOverrides[id] ? String(priceOverrides[id]) : ''}
                                    onChangeText={text => handlePriceOverride(id, text)} />
                                {cropMap.get(id)?.production_type !== 'vegetative' && <Choice label={starts ? 'Starts' : 'Seed'} selected={starts}
                                    onPress={() => setStartMethodOverrides(prev => ({ ...prev, [id]: starts ? 'seed' : 'purchased_starts' }))} />}
                            </View>
                        </View>;
                    })}
                </Expand>
                <Expand title="Land, seeds and Farm Designer" open={showOptionalTools} toggle={() => setShowOptionalTools(v => !v)}>
                    <Text style={e.body}>Peak space accounts for overlapping planting waves.</Text>
                    {rows.map(item => {
                        const d = planResult.detailsByCrop[item.cropId];
                        return <View key={item.cropId} style={[m.rule, styles.details]}>
                            <Text style={e.label}>{item.cropName}</Text>
                            <Text style={e.body}>{d.seedsToSow !== null ? d.seedsToSow.toLocaleString() + ' seeds' : (d.startsOrPropagulesNeeded || 0).toLocaleString() + ' starts/cloves'} · {d.peakConcurrentRowFt.toLocaleString()} row ft · {d.peakConcurrentSqFt.toLocaleString()} sq ft</Text>
                            <Text style={e.body}>Allocated ${Math.round(d.allocatedRevenueCents / 100).toLocaleString()} · Estimated ${Math.round(d.projectedRevenueCents / 100).toLocaleString()}</Text>
                        </View>;
                    })}
                    <ActionButton label="Send crops to Farm Designer" variant="plan" onPress={handleSendToFarmDesigner} />
                </Expand>
            </ScrollView>}
        </Workspace>
    </View>;
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: Colors.canvas },
    side: { width: 320, flexGrow: 0 },
    split: { flexDirection: 'row', gap: 24 },
    stack: { gap: 4 },
    currency: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, alignItems: 'center', maxWidth: 640,
        borderWidth: 1, borderColor: Colors.borderControl, borderRadius: 8, backgroundColor: Colors.surface },
    currencyPrefix: { ...TypeScale.field, fontFamily: FontFamily.sansSemiBold, color: Colors.textPrimary },
    price: { width: 96 },
    focus: { borderColor: Colors.focus },
    details: { paddingTop: 12, gap: 8 },
});
