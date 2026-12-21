/**
 * AcreLogic Yield Summary Screen
 * ================================
 * Farm revenue breakdown aggregating all blocks and beds:
 *   - Season revenue card (low / mid / high)
 *   - Revenue by block (stacked bar)
 *   - Per-bed succession breakdown automatically sorted by block assignment
 */
import React, { useCallback, useState, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet,
    TouchableOpacity, Animated, ActivityIndicator, Alert, Platform, useWindowDimensions
} from 'react-native';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon } from '../components/ui';
import { calculateFarmYield, buildWeeklyBoxSchedule, harvestTerm } from '../services/yieldCalculator';
import { generateFullCalendar } from '../services/calendarGenerator';
import { exportPDF, exportCalendarCSV, exportYieldCSV, exportExcel } from '../services/exportService';
import { fetchOrganicPrice } from '../services/climateService';
import { loadBlocksForPlan, loadBlockBeds, loadActualHarvests } from '../services/persistence';
import GlobalNavBar from '../components/GlobalNavBar';
import AIAdvisorWidget from '../components/AIAdvisorWidget';

export default function YieldSummaryScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const { farmProfile = {}, planId, bedSuccessions: routeSuccs = null } = route?.params ?? {};

    const [yieldData, setYieldData] = useState(null);
    const [calendarEntries, setCalendarEntries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [csaMemberCount] = useState(20);
    const [csaStartDate] = useState('');
    const [livePrices, setLivePrices] = useState({});
    const [, setActualHarvests] = useState([]);

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(20)).current;

    useFocusEffect(useCallback(() => {
        setLoading(true);
        computeYield();
    }, [planId]));

    const computeYield = async () => {
        try {
            // MULTI-BLOCK AGGREGATION — strictly scoped to this plan (empty plans stay empty)
            const baseBlocks = planId ? loadBlocksForPlan(planId) : [];

            let allBeds = [];
            if (routeSuccs && Object.keys(routeSuccs).length > 0) {
                allBeds = Object.entries(routeSuccs).map(([num, succs]) => ({
                    bed_number: parseInt(num),
                    block_id: 'legacy_workspace',
                    block_name: 'Workspace',
                    global_id: `Workspace - Bed ${num}`,
                    bed_label: `Bed ${num}`,
                    successions: succs,
                }));
            } else {
                baseBlocks.forEach(block => {
                    const blockBeds = loadBlockBeds(block.id);
                    Object.entries(blockBeds).forEach(([bedNum, bData]) => {
                        const succs = Array.isArray(bData) ? bData : (bData.successions ?? []);
                        if (succs.length > 0) {
                            const bedIdx = parseInt(bedNum) - 1;
                            const bed_length_ft = Array.isArray(block.customBedLengths) && block.customBedLengths.length > 0
                                ? (block.customBedLengths[bedIdx] ?? block.bedLengthFt ?? 100)
                                : (block.bedLengthFt ?? 100);

                            allBeds.push({
                                bed_number: parseInt(bedNum),
                                block_id: block.id,
                                block_name: block.name,
                                global_id: `${block.name} - Bed ${bedNum}`,
                                bed_label: `Bed ${bedNum}`,
                                bed_length_ft,
                                bedLengthFt: bed_length_ft,
                                successions: succs,
                            });
                        }
                    });
                });
            }

            const [yields, calendar] = await Promise.all([
                calculateFarmYield(allBeds, farmProfile),
                generateFullCalendar(allBeds, farmProfile),
            ]);

            setYieldData(yields);
            setCalendarEntries(calendar);
            setActualHarvests(loadActualHarvests());

            const cropNames = Object.values(yields.byCrop ?? {}).map(c => c.crop_name).filter(Boolean);
            fetchPricesInBackground(cropNames);

            animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
            animateTiming(slideAnim, { toValue: 0, duration: DURATION.hero }, reducedMotion);
        } catch (err) {
            console.error('[YieldSummary] Error:', err);
        } finally {
            setLoading(false);
        }
    };

    const fetchPricesInBackground = async (cropNames) => {
        const results = {};
        await Promise.allSettled(
            cropNames.map(async name => {
                try {
                    const data = await fetchOrganicPrice(name);
                    if (data?.price_per_lb) results[name] = data;
                } catch { /* ignore network error */ }
            })
        );
        if (Object.keys(results).length > 0) setLivePrices(results);
    };

    const handleExportPDF = async () => { if (!yieldData) return; setExporting(true); try { await exportPDF(farmProfile, calendarEntries, yieldData, routeSuccs || {}); } catch (e) { Alert.alert('Export Failed', e.message); } finally { setExporting(false); } };
    const handleExportCalendarCSV = async () => { setExporting(true); try { await exportCalendarCSV(calendarEntries); } catch (e) { Alert.alert('Export Failed', e.message); } finally { setExporting(false); } };
    const handleExportYieldCSV = async () => { if (!yieldData) return; setExporting(true); try { await exportYieldCSV(yieldData); } catch (e) { Alert.alert('Export Failed', e.message); } finally { setExporting(false); } };
    const handleExportExcel = async () => { if (!yieldData) return; setExporting(true); try { await exportExcel(farmProfile, calendarEntries, yieldData, routeSuccs || {}); } catch (e) { Alert.alert('Export Failed', e.message); } finally { setExporting(false); } };

    const totals = yieldData?.totals ?? {};
    const topCrops = totals.top_crops_by_revenue ?? [];
    const byBed = yieldData?.byBed ?? {};
    const byCrop = yieldData?.byCrop ?? {};

    const blockRevenues = {};
    if (yieldData?.byBed) {
        Object.values(yieldData.byBed).forEach(bedEstimates => {
            if (!bedEstimates.length) return;
            const bName = bedEstimates[0].block_name || 'My Farm';
            const bRev = bedEstimates.reduce((s, e) => s + (e.gross_revenue_mid ?? 0), 0);
            blockRevenues[bName] = (blockRevenues[bName] || 0) + bRev;
        });
    }
    const sortedBlocks = Object.entries(blockRevenues).sort((a, b) => b[1] - a[1]);
    const maxBlockRevenue = Math.max(...sortedBlocks.map(b => b[1]), 1);

    const allEstimates = Object.values(byBed).flat();
    buildWeeklyBoxSchedule(allEstimates, csaMemberCount, csaStartDate || null);

    const { width } = useWindowDimensions();
    const isLargeScreen = width >= 768;
    const isNarrow = width < 640;

    return (
        <View style={styles.container}>
            <GlobalNavBar
                navigation={navigation}
                farmProfile={farmProfile}
                planId={planId}
                activeRoute="YieldSummary"
                rightAction={
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                        {isLargeScreen && (
                            <>
                                <TouchableOpacity
                                    style={styles.headerActionBtn}
                                    onPress={() => {
                                        const forecastBeds = {};
                                        Object.entries(byBed).forEach(([bedKey, ests]) => {
                                            if (Array.isArray(ests) && ests.length > 0) {
                                                const bn = ests[0].bed_number ?? bedKey;
                                                if (!forecastBeds[bn]) forecastBeds[bn] = [];
                                                ests.forEach(e => {
                                                    forecastBeds[bn].push({
                                                        crop_id: e.crop_id,
                                                        start_date: e.start_date,
                                                        end_date: e.end_date,
                                                    });
                                                });
                                            }
                                        });
                                        const fallbackBeds = Object.keys(forecastBeds).length > 0 ? forecastBeds : (routeSuccs || {});
                                        navigation.navigate('HarvestForecast', { farmProfile, planId, bedSuccessions: fallbackBeds });
                                    }}
                                    accessibilityRole="button"
                                    accessibilityLabel="Open Harvest Forecast"
                                >
                                    <BotanicalIcon name="calendar" size={17} color={Colors.cream} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.headerActionBtn}
                                    onPress={() => navigation.navigate('FieldJournal', { farmProfile, planId })}
                                    accessibilityRole="button"
                                    accessibilityLabel="Open Field Journal"
                                >
                                    <BotanicalIcon name="book-open" size={17} color={Colors.cream} />
                                </TouchableOpacity>
                            </>
                        )}
                        <TouchableOpacity
                            style={styles.headerActionBtn}
                            onPress={() => navigation.navigate('RevenuePlanner', { farmProfile, planId })}
                            accessibilityRole="button"
                            accessibilityLabel="Reverse-Engineer Revenue Goal"
                        >
                            <BotanicalIcon name="target" size={17} color={Colors.cream} />
                        </TouchableOpacity>
                    </View>
                }
            />

            {loading ? (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator color={Colors.primaryGreen} size="large" />
                    <Text style={styles.loadingText}>Calculating full farm yields…</Text>
                </View>
            ) : (
                <Animated.ScrollView
                    style={[{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }, Platform.OS === 'web' && { overflowY: 'scroll' }]}
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                >
                    {/* ── Top Level Stats ─────────────────────────────────────── */}
                    <View style={isLargeScreen ? styles.rowWrapHero : undefined}>
                        <View style={[styles.revenueHeroCard, isLargeScreen && styles.flexHalf]}>
                            <Text style={styles.revenueHeroLabel}>ESTIMATED SEASON REVENUE</Text>
                            <Text style={styles.revenueHeroRange}>${fmtNum(totals.total_revenue_low)} – ${fmtNum(totals.total_revenue_high)}</Text>
                            <Text style={styles.revenueHeroMid}>~${fmtNum(totals.total_revenue_mid)} organic wholesale</Text>
                            <View style={styles.revenueHeroStats}>
                                <StatPill iconName="package" label={`${fmtNum(totals.total_yield_lbs)} lbs est.`} />
                                <StatPill iconName="calendar" label={`${calendarEntries.length} actions`} />
                                <StatPill iconName="home" label={`est. ${fmtNum(totals.total_households_served ?? 0)} families/harvest`} />
                            </View>
                        </View>

                        <View style={isLargeScreen && styles.flexHalf}>
                            <SectionHeader title="Revenue by Block" subtitle="Comparing profitability across your fields" style={isLargeScreen ? { marginTop: 0 } : undefined} />
                            <View style={styles.barChartCard}>
                                {sortedBlocks.map(([blockName, bTotal]) => {
                                    const barWidth = maxBlockRevenue > 0 ? (bTotal / maxBlockRevenue) * 100 : 0;
                                    return (
                                        <View key={blockName} style={styles.barRow}>
                                            <Text style={styles.barLabel} numberOfLines={1}>{blockName}</Text>
                                            <View style={styles.barTrack}>
                                                <View style={[styles.barFill, { width: `${barWidth}%` }]} />
                                            </View>
                                            <Text style={styles.barValue}>{bTotal > 0 ? `$${fmtNum(bTotal)}` : '—'}</Text>
                                        </View>
                                    );
                                })}
                                {sortedBlocks.length === 0 && <Text style={styles.emptyText}>No crops assigned yet</Text>}
                            </View>
                        </View>
                    </View>

                    {/* ── Top Crops ────────────────────────────────────────────────────── */}
                    <SectionHeader title="Top Crops on the Farm" subtitle="Most profitable varieties farm-wide" />
                    <View style={isLargeScreen ? styles.gridWrapRow : undefined}>
                        {topCrops.length === 0 ? (
                            <View style={[styles.topCropsCard, styles.flexFull]}>
                                <Text style={styles.emptyText}>No yield data yet. Plant crops first.</Text>
                            </View>
                        ) : (
                            topCrops.map((crop, i) => (
                                <View key={crop.crop_id} style={[styles.topCropsCard, isLargeScreen && styles.gridItemHalf, styles.topCropRowMinimal]}>
                                    <View style={styles.topCropRank}><Text style={styles.topCropRankText}>#{i + 1}</Text></View>
                                    <View style={styles.topCropInfo}>
                                        <Text style={styles.topCropName}>{crop.crop_name}</Text>
                                        <Text style={styles.topCropVariety}>{crop.crop_variety}</Text>
                                        <Text style={styles.topCropDetail}>
                                            {(() => {
                                                const bedEsts = Object.values(byBed ?? {}).flat().filter(e => e.crop_id === crop.crop_id);
                                                const sumLow = bedEsts.reduce((s, e) => s + (e.yield_lbs_low ?? e.estimated_yield_lbs ?? 0), 0);
                                                const sumHigh = bedEsts.reduce((s, e) => s + (e.yield_lbs_high ?? e.estimated_yield_lbs ?? 0), 0);
                                                const yieldStr = sumLow === sumHigh ? `${fmtNum(sumHigh)} lbs` : `${fmtNum(sumLow)}–${fmtNum(sumHigh)} lbs`;

                                                const bunchLow = bedEsts.reduce((s, e) => s + (e.yield_bunches_low ?? e.estimated_yield_bunches ?? 0), 0);
                                                const bunchHigh = bedEsts.reduce((s, e) => s + (e.yield_bunches_high ?? e.estimated_yield_bunches ?? 0), 0);
                                                const bunchStr = bunchHigh > 0 ? (bunchLow === bunchHigh ? ` / ${fmtNum(bunchHigh)} bunches` : ` / ${fmtNum(bunchLow)}–${fmtNum(bunchHigh)} bunches`) : '';

                                                const priceStr = livePrices[crop.crop_name]
                                                    ? `$${livePrices[crop.crop_name].price_per_lb.toFixed(2)}/lb live`
                                                    : `$${(crop.price_per_lb ?? 0).toFixed(2)}/lb est.`;
                                                return `${yieldStr}${bunchStr} · ${crop.bed_slots} beds · ${priceStr}`;
                                            })()}
                                        </Text>
                                    </View>
                                    <View style={styles.topCropRevenue}>
                                        <Text style={styles.topCropRevenueAmount}>${fmtNum(Math.round(crop.total_revenue_mid ?? 0))}</Text>
                                        <Text style={styles.topCropRevenueRange}>${fmtNum(Math.round(crop.total_revenue_low ?? 0))}–${fmtNum(Math.round(crop.total_revenue_high ?? 0))}</Text>
                                    </View>
                                </View>
                            ))
                        )}
                    </View>

                    {/* ── Per-Bed Breakdown ────────────────────────────────────────────── */}
                    {Object.entries(yieldData?.byBed ?? {}).some(([, list]) => list.length > 0) && (
                        <>
                    <SectionHeader title="Harvest Plan by Bed" subtitle="All succession yields calculated" />
                    <View style={isLargeScreen ? styles.gridWrapRow : undefined}>
                        {Object.entries(yieldData?.byBed ?? {})
                            .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
                            .map(([globalId, bedEstimates]) => {
                                if (bedEstimates.length === 0) return null;
                                const bedTotal = bedEstimates.reduce((s, e) => s + (e.gross_revenue_mid ?? 0), 0);
                                return (
                                    <View key={globalId} style={[styles.bedBreakdownCard, isLargeScreen && styles.gridItemHalf, isNarrow && styles.bedBreakdownCardFull]}>
                                        <View style={styles.bedBreakdownHeader}>
                                            <Text style={styles.bedBreakdownTitle}>{globalId}</Text>
                                            <Text style={styles.bedBreakdownTotal}>${fmtNum(Math.round(bedTotal))}</Text>
                                        </View>
                                        {bedEstimates.map((est, i) => (
                                            <View key={i} style={[styles.bedEstRow, !isLargeScreen && styles.bedEstRowMobile, i < bedEstimates.length - 1 && styles.bedEstBorder]}>
                                                <View style={[styles.bedEstCropContainer, !isLargeScreen && styles.bedEstCropContainerMobile]}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                        <Text style={styles.bedEstCrop}>{est.crop_name}</Text>
                                                        {est.coverage_fraction !== undefined && (
                                                            <View style={styles.fractionBadge}>
                                                                <Text style={styles.fractionBadgeText}>{fractionLabel(est.coverage_fraction)}</Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                    <Text style={styles.bedEstVariety}>{est.crop_variety}</Text>
                                                </View>
                                                <Text style={[styles.bedEstRevenue, !isLargeScreen && styles.bedEstRevenueMobile]}>${fmtNum(Math.round(est.gross_revenue_mid ?? 0))}</Text>
                                                <Text style={[styles.bedEstDetail, !isLargeScreen && styles.bedEstDetailMobile]}>
                                                    {est.yield_lbs_low != null && est.yield_lbs_high != null
                                                        ? est.yield_lbs_low === est.yield_lbs_high ? `${fmtNum(est.yield_lbs_high)} lbs` : `${fmtNum(est.yield_lbs_low)}–${fmtNum(est.yield_lbs_high)} lbs`
                                                        : est.estimated_yield_lbs ? `${fmtNum(est.estimated_yield_lbs)} lbs` : ''
                                                    }
                                                    {est.yield_bunches_low != null && est.yield_bunches_high != null
                                                        ? est.yield_bunches_low === est.yield_bunches_high ? ` / ${fmtNum(est.yield_bunches_high)} bunches` : ` / ${fmtNum(est.yield_bunches_low)}–${fmtNum(est.yield_bunches_high)} bunches`
                                                        : est.estimated_yield_bunches ? ` / ${fmtNum(est.estimated_yield_bunches)} bunches` : ''
                                                    }
                                                    {` total`}
                                                    {(est.harvest_count ?? 1) > 1 ? ` · ${est.harvest_count} ${harvestTerm(est.category, est.harvest_count)}` : ''}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                );
                            })}
                    </View>
                        </>
                    )}

                    {/* ── Export ───────────────────────────────────────────────── */}
                    <SectionHeader title="Export Farm Documentation" subtitle="Generate files directly to device" />
                    <View style={isLargeScreen ? styles.exportRowWrap : styles.exportSection}>
                        <ExportButton iconName="file-text" label="Export as PDF" subtitle="Cover page & summary" onPress={handleExportPDF} disabled={exporting} primary isLargeScreen={isLargeScreen} />
                        <ExportButton iconName="bar-chart-2" label="Export to Excel" subtitle="Aggregated fields" onPress={handleExportExcel} disabled={exporting} isLargeScreen={isLargeScreen} />
                        <ExportButton iconName="clipboard" label="Export Tasks (CSV)" subtitle="Seeding actions" onPress={handleExportCalendarCSV} disabled={exporting} isLargeScreen={isLargeScreen} />
                    </View>

                    {exporting && (
                        <View style={styles.exportingRow}>
                            <ActivityIndicator color={Colors.primaryGreen} size="small" />
                            <Text style={styles.exportingText}>Preparing export…</Text>
                        </View>
                    )}
                </Animated.ScrollView>
            )}

            <AIAdvisorWidget farmProfile={farmProfile} selectedCrops={Object.keys(byCrop ?? {}).map(id => byCrop[id]?.crop_name).filter(Boolean)} bedSuccessions={routeSuccs} />
        </View>
    );
}

const SectionHeader = ({ title, subtitle, style }) => (
    <View style={[styles.sectionHeader, style]}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle && <Text style={styles.sectionSubtitle}>{subtitle}</Text>}
    </View>
);

const StatPill = ({ iconName, label }) => (
    <View style={styles.statPill}>
        <BotanicalIcon name={iconName} size={13} color={Colors.warmTan} />
        <Text style={styles.statPillText}>{label}</Text>
    </View>
);

const ExportButton = ({ iconName, label, subtitle, onPress, disabled, primary, isLargeScreen }) => (
    <TouchableOpacity
        style={[styles.exportBtn, primary && styles.exportBtnPrimary, isLargeScreen && styles.exportBtnLarge]}
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.82}
        accessibilityRole="button"
    >
        <View style={[styles.exportIconWrap, primary && styles.exportIconWrapPrimary]}>
            <BotanicalIcon name={iconName} size={18} color={primary ? Colors.cream : Colors.primaryGreen} />
        </View>
        <View style={styles.exportBtnText}>
            <Text style={[styles.exportBtnLabel, primary && styles.exportBtnLabelPrimary]}>{label}</Text>
            <Text style={[styles.exportBtnSubtitle, primary && styles.exportBtnSubtitlePrimary]}>{subtitle}</Text>
        </View>
        {!isLargeScreen && (
            <BotanicalIcon
                name="chevron-right"
                size={18}
                color={primary ? 'rgba(245,245,220,0.75)' : Colors.textSecondary}
            />
        )}
    </TouchableOpacity>
);

function fractionLabel(f) {
    if (f <= 0.26) return '¼ bed';
    if (f <= 0.51) return '½ bed';
    if (f <= 0.76) return '¾ bed';
    return 'full bed';
}

function fmtNum(n) { return Math.round(n ?? 0).toLocaleString(); }

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.canvas, ...Platform.select({ web: { maxHeight: '100dvh', overflow: 'hidden' } }) },
    headerActionBtn: {
        width: 40, height: 40, borderRadius: 20,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1, borderColor: 'rgba(245,245,220,0.22)',
        alignItems: 'center', justifyContent: 'center',
    },
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
    loadingText: { fontFamily: FontFamily.sansMedium, fontSize: 14, color: Colors.textSecondary },
    scrollContent: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: 96 },

    flexFull: { flex: 1, width: '100%' },
    gridWrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, paddingBottom: Spacing.md },
    gridItemHalf: { flex: 1, minWidth: 320, marginBottom: 0 },
    rowWrapHero: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
    flexHalf: { flex: 1, minWidth: 300 },

    revenueHeroCard: {
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.lg,
        padding: Spacing.lg,
        gap: Spacing.sm,
        borderWidth: 1,
        borderColor: Colors.deepForest,
        ...Elevation.card,
    },
    revenueHeroLabel: { ...TypeScale.eyebrow, color: Colors.warmTan },
    revenueHeroRange: {
        fontFamily: FontFamily.display,
        fontSize: 34,
        lineHeight: 40,
        color: Colors.cream,
        fontVariant: ['tabular-nums'],
    },
    revenueHeroMid: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 14,
        color: Colors.warmTan,
        fontVariant: ['tabular-nums'],
    },
    revenueHeroStats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
    statPill: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderRadius: Radius.full,
        paddingVertical: 6, paddingHorizontal: 12,
    },
    statPillText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.cream,
        fontVariant: ['tabular-nums'],
    },

    sectionHeader: { marginTop: Spacing.md, marginBottom: Spacing.sm, gap: 2 },
    sectionTitle: { fontFamily: FontFamily.sansBold, fontSize: 18, color: Colors.textPrimary },
    sectionSubtitle: { fontFamily: FontFamily.sansRegular, fontSize: 13, color: Colors.textSecondary },

    barChartCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        padding: Spacing.md,
        gap: Spacing.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    barRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    barLabel: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.accentText,
        width: 88,
    },
    barTrack: { flex: 1, height: 20, backgroundColor: Colors.inset, borderRadius: 4, overflow: 'hidden' },
    barFill: { height: '100%', backgroundColor: Colors.primaryGreen, borderRadius: 4 },
    barValue: {
        fontFamily: FontFamily.sansBold,
        fontSize: 11,
        color: Colors.accentText,
        width: 56,
        textAlign: 'right',
        fontVariant: ['tabular-nums'],
    },
    emptyText: { padding: Spacing.md, fontFamily: FontFamily.sansRegular, fontSize: 13, color: Colors.textSecondary, fontStyle: 'italic' },

    topCropsCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        overflow: 'hidden',
        marginBottom: Spacing.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    topCropRowMinimal: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.sm, marginBottom: 0 },
    topCropRank: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.primaryGreen, alignItems: 'center', justifyContent: 'center' },
    topCropRankText: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.cream, fontVariant: ['tabular-nums'] },
    topCropInfo: { flex: 1, gap: 2 },
    topCropName: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.primaryGreen },
    topCropVariety: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary },
    topCropDetail: { fontFamily: FontFamily.sansMedium, fontSize: 11, color: Colors.textSecondary, lineHeight: 16, fontVariant: ['tabular-nums'] },
    topCropRevenue: { alignItems: 'flex-end', gap: 2 },
    topCropRevenueAmount: { fontFamily: FontFamily.sansBold, fontSize: 17, color: Colors.accentText, fontVariant: ['tabular-nums'] },
    topCropRevenueRange: { fontFamily: FontFamily.sansMedium, fontSize: 11, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },

    bedBreakdownCard: {
        flex: 1, maxWidth: 500,
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        overflow: 'hidden',
        marginBottom: Spacing.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    bedBreakdownCardFull: {
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
    },
    bedBreakdownHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        padding: Spacing.md,
        backgroundColor: Colors.inset,
        borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
    },
    bedBreakdownTitle: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.primaryGreen },
    bedBreakdownTotal: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.accentText, fontVariant: ['tabular-nums'] },
    bedEstRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md, paddingVertical: 10, gap: Spacing.sm },
    bedEstRowMobile: { flexWrap: 'wrap', alignItems: 'flex-start', rowGap: 4 },
    bedEstBorder: { borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative },
    bedEstCropContainer: { flex: 1, minWidth: 120, gap: 2 },
    bedEstCropContainerMobile: { flexBasis: '68%', minWidth: 0 },
    bedEstCrop: { fontFamily: FontFamily.sansSemiBold, fontSize: 13, color: Colors.primaryGreen },
    bedEstVariety: { fontFamily: FontFamily.sansRegular, fontSize: 11, color: Colors.textSecondary },
    fractionBadge: { backgroundColor: Colors.selectedBg, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
    fractionBadgeText: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.primaryGreen },
    bedEstDetail: { fontFamily: FontFamily.sansMedium, fontSize: 11, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
    bedEstDetailMobile: { width: '100%' },
    bedEstRevenue: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    bedEstRevenueMobile: { marginLeft: 'auto', textAlign: 'right' },

    exportSection: { gap: Spacing.sm },
    exportRowWrap: { flexDirection: 'row', gap: Spacing.md },
    exportBtn: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: Colors.surface,
        padding: Spacing.md,
        borderRadius: Radius.md,
        gap: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    exportBtnLarge: { flex: 1, paddingVertical: Spacing.lg },
    exportBtnPrimary: { backgroundColor: Colors.primaryGreen, borderColor: Colors.deepForest },
    exportIconWrap: {
        width: 38, height: 38, borderRadius: 19,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center', justifyContent: 'center',
    },
    exportIconWrapPrimary: { backgroundColor: 'rgba(245,245,220,0.16)' },
    exportBtnText: { flex: 1, gap: 2 },
    exportBtnLabel: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.primaryGreen },
    exportBtnLabelPrimary: { color: Colors.cream },
    exportBtnSubtitle: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary },
    exportBtnSubtitlePrimary: { color: Colors.textInverseMuted },
    exportingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.md },
    exportingText: { fontFamily: FontFamily.sansSemiBold, fontSize: 13, color: Colors.primaryGreen, fontStyle: 'italic' },
});
