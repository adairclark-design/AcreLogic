/**
 * HarvestForecastScreen
 * ══════════════════════
 * Month-by-month harvest timeline showing:
 *   • Total lbs and revenue per month
 *   • Crop-by-crop breakdown with cut counts
 *   • Active weeks within each month
 *   • Revenue bar chart for quick visual comparison
 */
import React, { useState, useRef, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet, TouchableOpacity,
    Animated, ActivityIndicator, Platform, useWindowDimensions,
} from 'react-native';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, ActionButton } from '../components/ui';
import { calculateFarmYield, buildMonthlyForecast } from '../services/yieldCalculator';
import GlobalNavBar from '../components/GlobalNavBar';

const MONTH_COLORS = [
    '#C9D9C3', '#D4C5AE', '#E5D5AE', '#E2C4B4',
    '#CBC7BE', '#BED0C2', '#D8DEC1', '#E7D1A4', '#C0D4D8', '#D1C7D6', '#E4C2B3', '#C4D7BF',
];

function fmtNum(n) {
    return n?.toLocaleString?.() ?? String(n ?? 0);
}

export default function HarvestForecastScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const { width } = useWindowDimensions();
    const isNarrow = width < 400;
    const { farmProfile = {}, bedSuccessions = {} } = route?.params ?? {};

    const [months, setMonths] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expanded, setExpanded] = useState({});

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(18)).current;

    const buildForecast = useCallback(async () => {
        setLoading(true);
        try {
            const allBeds = Object.entries(bedSuccessions).map(([num, succs]) => ({
                bed_number: parseInt(num),
                successions: succs,
            }));
            const yieldData = await calculateFarmYield(allBeds, farmProfile);
            const allEstimates = Object.values(yieldData.byBed ?? {}).flat();
            const monthData = buildMonthlyForecast(allEstimates);
            setMonths(monthData);
            if (monthData.length > 0) {
                setExpanded(prev => (Object.keys(prev).length > 0 ? prev : { [monthData[0].month_key]: true }));
            }
            animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
            animateTiming(slideAnim, { toValue: 0, duration: DURATION.hero }, reducedMotion);
        } catch (e) {
            console.error('[HarvestForecast]', e);
        } finally {
            setLoading(false);
        }
    }, [bedSuccessions, farmProfile, fadeAnim, slideAnim, reducedMotion]);

    useFocusEffect(useCallback(() => {
        buildForecast();
    }, [buildForecast]));

    const maxRevenue = Math.max(...months.map(m => m.total_revenue), 1);
    const totalSeasonLbs = months.reduce((s, m) => s + m.total_lbs, 0);
    const totalSeasonRevenue = months.reduce((s, m) => s + m.total_revenue, 0);

    const toggle = (key) => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));

    const zipLabel = farmProfile?.zip ?? farmProfile?.zipCode ?? null;
    const todayLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    return (
        <View style={styles.container}>
            <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={route?.params?.planId ?? farmProfile?.planId ?? null} activeRoute="YieldSummary" />
            {/* Clean light editorial page header */}
            <View style={[styles.pageHeader, isNarrow && styles.pageHeaderNarrow]}>
                <View style={styles.pageMetaRow}>
                    <Text style={styles.stepLabel}>PLAN SUMMARY · {todayLabel.toUpperCase()}</Text>
                    {zipLabel ? (
                        <View style={styles.zipChip}>
                            <BotanicalIcon name="map-pin" size={11} color={Colors.primaryGreen} />
                            <Text style={styles.zipChipText}>ZIP {zipLabel}</Text>
                        </View>
                    ) : null}
                </View>
                <Text style={[styles.heading, isNarrow && styles.headingNarrow]}>Harvest Forecast</Text>
            </View>

            {loading ? (
                <View style={styles.centerView}>
                    <ActivityIndicator color={Colors.primaryGreen} size="large" />
                    <Text style={styles.loadingText}>Building your forecast…</Text>
                </View>
            ) : months.length === 0 ? (
                <View style={styles.centerView}>
                    <View style={styles.emptyIconWrap}>
                        <BotanicalIcon name="sun" size={28} color={Colors.primaryGreen} />
                    </View>
                    <Text style={styles.emptyTitle}>No harvest data yet</Text>
                    <Text style={styles.emptySubtitle}>Assign crops to beds to see your season forecast</Text>
                    <ActionButton
                        label="Back to Workspace"
                        icon="arrow-left"
                        variant="secondary"
                        onPress={() => navigation.goBack()}
                        style={styles.backLink}
                    />
                </View>
            ) : (
                <Animated.ScrollView
                    style={[
                        { flex: 1, opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
                        Platform.OS === 'web' && { overflowY: 'scroll' },
                    ]}
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                >
                    {/* Season summary card */}
                    <View style={styles.seasonCard}>
                        <Text style={styles.seasonCardLabel}>FULL SEASON TOTAL</Text>
                        <Text style={styles.seasonRevenue}>${fmtNum(totalSeasonRevenue)}</Text>
                        <View style={styles.seasonPills}>
                            <View style={styles.pill}>
                                <BotanicalIcon name="package" size={13} color={Colors.warmTan} />
                                <Text style={styles.pillText}>{fmtNum(totalSeasonLbs)} lbs</Text>
                            </View>
                            <View style={styles.pill}>
                                <BotanicalIcon name="calendar" size={13} color={Colors.warmTan} />
                                <Text style={styles.pillText}>{months.length} active months</Text>
                            </View>
                            <View style={styles.pill}>
                                <BotanicalIcon name="scissors" size={13} color={Colors.warmTan} />
                                <Text style={styles.pillText}>{months.reduce((s, m) => s + m.harvest_count, 0)} harvests</Text>
                            </View>
                        </View>
                    </View>

                    {/* Revenue bar chart */}
                    <Text style={styles.sectionTitle}>Revenue Timeline</Text>
                    <View style={styles.chartCard}>
                        {months.map((m, i) => {
                            const barPct = (m.total_revenue / maxRevenue) * 100;
                            return (
                                <View key={m.month_key} style={[styles.chartRow, isNarrow && styles.chartRowNarrow]}>
                                    <View style={[styles.chartLabelRow, !isNarrow && styles.chartLabelRowWide]}>
                                        <Text style={styles.chartLabel}>{m.month_label.split(' ')[0]}</Text>
                                        {isNarrow ? (
                                            <Text style={styles.chartLbsInline}>
                                                ${fmtNum(m.total_revenue)} · {fmtNum(m.total_lbs)} lbs
                                            </Text>
                                        ) : null}
                                    </View>
                                    <View style={styles.chartTrack}>
                                        <View style={[styles.chartBar, { width: `${barPct}%`, backgroundColor: MONTH_COLORS[i % MONTH_COLORS.length] }]} />
                                        {!isNarrow ? <Text style={styles.chartValue}>${fmtNum(m.total_revenue)}</Text> : null}
                                    </View>
                                    {!isNarrow ? <Text style={styles.chartLbs}>{fmtNum(m.total_lbs)} lbs</Text> : null}
                                </View>
                            );
                        })}
                    </View>

                    {/* Month-by-month breakdown */}
                    <Text style={styles.sectionTitle}>Month by Month</Text>
                    {months.map((m, i) => (
                        <View key={m.month_key} style={styles.monthCard}>
                            <TouchableOpacity
                                style={styles.monthHeader}
                                onPress={() => toggle(m.month_key)}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                            >
                                <View style={[styles.monthBadge, { backgroundColor: MONTH_COLORS[i % MONTH_COLORS.length] }]}>
                                    <Text style={styles.monthBadgeText}>{m.month_label.split(' ')[0]}</Text>
                                </View>
                                <View style={styles.monthHeaderMid}>
                                    <Text style={styles.monthLabel}>{m.month_label}</Text>
                                    <Text style={styles.monthStat}>{fmtNum(m.total_lbs)} lbs · {m.harvest_count} harvests</Text>
                                </View>
                                <View style={styles.monthRevenue}>
                                    <Text style={styles.monthRevenueAmount}>${fmtNum(m.total_revenue)}</Text>
                                </View>
                                <BotanicalIcon
                                    name={expanded[m.month_key] ? 'chevron-up' : 'chevron-down'}
                                    size={16}
                                    color={Colors.textSecondary}
                                />
                            </TouchableOpacity>

                            {expanded[m.month_key] && (
                                <View style={styles.monthBody}>
                                    {m.crop_breakdown.map((crop, ci) => (
                                        <View key={ci} style={styles.cropBreakdownRow}>
                                            <Text style={styles.cropBreakdownName}>{crop.name}</Text>
                                            <Text style={styles.cropBreakdownLbs}>{fmtNum(crop.lbs)} lbs</Text>
                                            <Text style={styles.cropBreakdownCuts}>
                                                {crop.cuts} {crop.cuts === 1 ? 'harvest' : 'harvests'}
                                            </Text>
                                        </View>
                                    ))}

                                    <View style={styles.weeksRow}>
                                        {m.weeks.map((w, wi) => (
                                            <View key={wi} style={[
                                                styles.weekPill,
                                                w.box_rating === 'Full' && styles.weekPillFull,
                                                w.box_rating === 'Good' && styles.weekPillGood,
                                            ]}>
                                                <Text style={styles.weekPillLabel}>{w.week_label}</Text>
                                                <Text style={styles.weekPillCrops}>{w.items.length} crops</Text>
                                            </View>
                                        ))}
                                    </View>
                                </View>
                            )}
                        </View>
                    ))}

                    <View style={{ height: 48 }} />
                </Animated.ScrollView>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.canvas },

    pageHeader: {
        backgroundColor: Colors.canvas,
        paddingTop: Spacing.md,
        paddingBottom: Spacing.md,
        paddingHorizontal: Spacing.lg,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: 3,
    },
    pageHeaderNarrow: {
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.sm + 4,
        paddingBottom: Spacing.sm + 4,
    },
    pageMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
    },
    stepLabel: { ...TypeScale.eyebrow, fontSize: 11, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
    zipChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: Colors.selectedBg,
        borderWidth: 1,
        borderColor: Colors.selectedBorder,
        borderRadius: Radius.full,
        paddingHorizontal: 8,
        paddingVertical: 2,
    },
    zipChipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 11,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    heading: { fontFamily: FontFamily.display, fontSize: 28, lineHeight: 34, color: Colors.primaryGreen },
    headingNarrow: { fontSize: 23, lineHeight: 28 },

    centerView: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
    loadingText: { fontFamily: FontFamily.sansMedium, color: Colors.textSecondary, fontSize: 14 },
    emptyIconWrap: {
        width: 58, height: 58, borderRadius: 29,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: Colors.borderDecorative,
    },
    emptyTitle: { fontFamily: FontFamily.display, fontSize: 24, color: Colors.primaryGreen },
    emptySubtitle: { fontFamily: FontFamily.sansRegular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center' },
    backLink: { marginTop: 8 },

    scrollContent: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: 40 },
    sectionTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 17,
        color: Colors.textPrimary,
        marginBottom: -4,
    },

    // Season summary
    seasonCard: {
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.lg,
        padding: Spacing.lg,
        gap: 8,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: Colors.deepForest,
        ...Elevation.card,
    },
    seasonCardLabel: { ...TypeScale.eyebrow, color: Colors.warmTan },
    seasonRevenue: {
        fontFamily: FontFamily.display,
        fontSize: 40,
        lineHeight: 46,
        color: Colors.cream,
        fontVariant: ['tabular-nums'],
    },
    seasonPills: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', justifyContent: 'center' },
    pill: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: 'rgba(245,245,220,0.14)',
        paddingVertical: 6, paddingHorizontal: 12,
        borderRadius: Radius.full,
    },
    pillText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.cream,
        fontVariant: ['tabular-nums'],
    },

    // Revenue bar chart
    chartCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        padding: Spacing.md,
        gap: 8,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    chartRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    chartRowNarrow: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
    chartLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    chartLabelRowWide: { width: 42 },
    chartLabel: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.textSecondary,
    },
    chartLbsInline: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    chartTrack: {
        flex: 1, flexDirection: 'row', alignItems: 'center',
        backgroundColor: Colors.inset,
        borderRadius: 4, overflow: 'hidden', height: 22, minHeight: 22,
    },
    chartBar: { height: '100%', borderRadius: 4, minWidth: 4 },
    chartValue: {
        position: 'absolute', right: 6,
        fontFamily: FontFamily.sansBold,
        fontSize: 11.5,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    chartLbs: {
        width: 62,
        fontFamily: FontFamily.sansMedium,
        fontSize: 11.5,
        color: Colors.textSecondary,
        textAlign: 'right',
        fontVariant: ['tabular-nums'],
    },

    // Month cards
    monthCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    monthHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.sm },
    monthBadge: { width: 44, height: 44, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
    monthBadgeText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.textPrimary },
    monthHeaderMid: { flex: 1, gap: 2 },
    monthLabel: { fontFamily: FontFamily.sansBold, fontSize: 15, color: Colors.primaryGreen },
    monthStat: { fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
    monthRevenue: { alignItems: 'flex-end', marginRight: 4 },
    monthRevenueAmount: { fontFamily: FontFamily.sansBold, fontSize: 17, color: Colors.accentText, fontVariant: ['tabular-nums'] },

    monthBody: {
        paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, gap: Spacing.sm,
        borderTopWidth: 1, borderTopColor: Colors.borderDecorative,
        backgroundColor: Colors.inset,
    },
    cropBreakdownRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 6 },
    cropBreakdownName: { flex: 1, fontFamily: FontFamily.sansSemiBold, fontSize: 13, color: Colors.primaryGreen },
    cropBreakdownLbs: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.accentText,
        width: 68,
        textAlign: 'right',
        fontVariant: ['tabular-nums'],
    },
    cropBreakdownCuts: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textSecondary,
        width: 72,
        textAlign: 'right',
        fontVariant: ['tabular-nums'],
    },

    weeksRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
    weekPill: {
        paddingVertical: 5, paddingHorizontal: 10, borderRadius: Radius.full,
        backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.borderDecorative, alignItems: 'center',
    },
    weekPillFull: { backgroundColor: Colors.successBg, borderColor: Colors.successText },
    weekPillGood: { backgroundColor: Colors.warningBg, borderColor: Colors.warningText },
    weekPillLabel: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
    weekPillCrops: { fontFamily: FontFamily.sansMedium, fontSize: 11.5, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
});
