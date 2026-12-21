/**
 * DashboardScreen.js
 * ══════════════════
 * "Current Season" dashboard — shows the farmer exactly what to do
 * this week based on their planted beds, today's date, and real
 * growing-stage milestones.
 *
 * Three sections:
 *   1. 📅 This Week    — seeding/transplant/harvest calendar events
 *   2. 🌿 Growing Now  — crops in-ground with progress bar + stage tip
 *   3. 📆 Coming Up    — next 14 days calendar events
 *
 * Entry points:
 *   • HeroScreen  → "View Dashboard" (when saved plan exists)
 *   • BedWorkspaceScreen → 📊 nav button
 */
import React, {
    useState, useCallback, useRef,
} from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    Image as RNImage, Animated, Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
    DURATION, NATIVE_DRIVER, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, ActionButton } from '../components/ui';
import { loadSavedPlan, loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import { generateFullCalendar } from '../services/calendarGenerator';
import { getActiveCrops } from '../services/growthStageService';
import CROP_IMAGES from '../data/cropImages';
import HomeLogoButton from '../components/HomeLogoButton';
import GlobalNavBar from '../components/GlobalNavBar';

// ─── Constants ────────────────────────────────────────────────────────────────
const ACTION_META = {
    direct_seed:  { iconName: 'droplet',     color: Colors.successBg, textColor: Colors.successText, label: 'Seed' },
    seed_start:   { iconName: 'sun',         color: Colors.selectedBg, textColor: Colors.primaryGreen, label: 'Seed Indoors' },
    transplant:   { iconName: 'move',        color: Colors.warningBg, textColor: Colors.warningText, label: 'Transplant' },
    harvest:      { iconName: 'scissors',    color: Colors.accentSoft, textColor: Colors.accentText, label: 'Harvest' },
    cover_crop:   { iconName: 'layers',      color: Colors.inset, textColor: Colors.textPrimary, label: 'Cover Crop' },
    scout:        { iconName: 'search',      color: '#E6F0F7', textColor: '#1B4965', label: 'Scout' },
    DEFAULT:      { iconName: 'clipboard',   color: Colors.inset, textColor: Colors.textSecondary, label: 'Task' },
};

function today() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}

function formatDayLabel(iso) {
    const d = new Date(iso);
    const diff = Math.round((d - today()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatShortDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ─── Stage Progress Bar ────────────────────────────────────────────────────────
function StageBar({ pct, urgent }) {
    const clamped = Math.min(pct, 100);
    const color = urgent
        ? Colors.dangerText
        : pct > 85
            ? Colors.warningText
            : pct > 60
                ? Colors.successText
                : Colors.primaryGreen;
    return (
        <View style={bar.track}>
            <View style={[bar.fill, { width: `${clamped}%`, backgroundColor: color }]} />
        </View>
    );
}

const bar = StyleSheet.create({
    track: { height: 6, backgroundColor: Colors.inset, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
    fill: { height: 6, borderRadius: 3 },
});

// ─── Section Header ───────────────────────────────────────────────────────────
function SectionHeader({ iconName, title, count }) {
    return (
        <View style={s.sectionHeader}>
            <BotanicalIcon name={iconName} size={17} color={Colors.primaryGreen} />
            <Text style={s.sectionTitle}>{title}</Text>
            {count != null && (
                <View style={s.countBadge}>
                    <Text style={s.countText}>{count}</Text>
                </View>
            )}
        </View>
    );
}

// ─── Growing Now Card ─────────────────────────────────────────────────────────
function GrowingNowCard({ item }) {
    const { bedNum, succession, stage } = item;
    const img = CROP_IMAGES[succession.crop_id];
    return (
        <View style={[s.growCard, stage.urgent && s.growCardUrgent]}>
            {img
                ? <RNImage source={img} style={s.growImg} resizeMode="cover" />
                : (
                    <View style={s.growImgPlaceholder}>
                        {succession.emoji
                            ? <Text style={s.growImgEmoji}>{succession.emoji}</Text>
                            : <BotanicalIcon name="sun" size={24} color={Colors.primaryGreen} />
                        }
                    </View>
                )
            }
            <View style={s.growBody}>
                <View style={s.growTopRow}>
                    <Text style={s.growName} numberOfLines={1}>{succession.crop_name ?? succession.crop_id}</Text>
                    <View style={[s.stageBadge, stage.urgent && s.stageBadgeUrgent]}>
                        <Text style={[s.stageBadgeText, stage.urgent && s.stageBadgeTextUrgent]}>
                            {stage.badge}
                        </Text>
                    </View>
                </View>
                <Text style={s.growBed}>Bed {bedNum} · Day {stage.daysInGround} of {succession.dtm}d</Text>
                <StageBar pct={stage.pct} urgent={stage.urgent} />
                <Text style={s.growTip} numberOfLines={3}>{stage.tip}</Text>
            </View>
        </View>
    );
}

// ─── Week Task Pill ───────────────────────────────────────────────────────────
function WeekTaskPill({ entry }) {
    const meta = ACTION_META[entry.action] ?? ACTION_META[entry.plan_entry_type] ?? ACTION_META.DEFAULT;
    return (
        <View style={[s.weekPill, { backgroundColor: meta.color, borderColor: Colors.borderDecorative }]}>
            <View style={s.weekPillIconWrap}>
                <BotanicalIcon name={meta.iconName} size={16} color={meta.textColor} />
            </View>
            <View style={s.weekPillBody}>
                <Text style={[s.weekPillLabel, { color: meta.textColor }]}>{meta.label}</Text>
                <Text style={s.weekPillCrop} numberOfLines={1}>{entry.scout_title ? entry.scout_title : entry.crop_name}</Text>
                <Text style={s.weekPillDate}>{formatDayLabel(entry.entry_date)} · Bed {entry.bed_number}</Text>
            </View>
        </View>
    );
}

// ─── Coming Up Row ────────────────────────────────────────────────────────────
function ComingUpRow({ entry }) {
    const meta = ACTION_META[entry.action] ?? ACTION_META[entry.plan_entry_type] ?? ACTION_META.DEFAULT;
    return (
        <View style={s.upRow}>
            <View style={[s.upIconBadge, { backgroundColor: meta.color }]}>
                <BotanicalIcon name={meta.iconName} size={14} color={meta.textColor} />
            </View>
            <View style={s.upBody}>
                <Text style={s.upCrop} numberOfLines={1}>{entry.scout_title ? entry.scout_title : entry.crop_name}</Text>
                <Text style={s.upSub}>{meta.label} · Bed {entry.bed_number}</Text>
            </View>
            <Text style={s.upDate}>{formatShortDate(entry.entry_date)}</Text>
        </View>
    );
}

// ─── Empty state ──────────────────────────────────────────────────────────────
function EmptySection({ iconName, message }) {
    return (
        <View style={s.emptySection}>
            <BotanicalIcon name={iconName} size={24} color={Colors.textSecondary} />
            <Text style={s.emptyMsg}>{message}</Text>
        </View>
    );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function DashboardScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const [farmProfile, setFarmProfile] = useState(route?.params?.farmProfile ?? null);
    const [bedSuccessions, setBedSuccessions] = useState(route?.params?.bedSuccessions ?? null);
    const [calendarEntries, setCalendarEntries] = useState([]);
    const [activeCrops, setActiveCrops] = useState([]);
    const [loading, setLoading] = useState(true);
    const fadeAnim = useRef(new Animated.Value(0)).current;

    const activePlanId = route?.params?.planId ?? loadSavedPlan()?.planId ?? null;

    useFocusEffect(useCallback(() => {
        // ── Step 1: Get farm profile ─────────────────────────────────────────
        let fp = route?.params?.farmProfile ?? null;
        if (!fp) {
            const saved = loadSavedPlan();
            fp = saved?.farmProfile ?? null;
        }
        setFarmProfile(fp);

        // ── Step 2: Aggregate successions strictly for the active plan ───────
        const merged = {};
        let virtualBedCounter = 1;

        try {
            const paramSuccessions = route?.params?.bedSuccessions ?? null;
            if (paramSuccessions && Object.keys(paramSuccessions).length > 0) {
                for (const [, succs] of Object.entries(paramSuccessions)) {
                    if (Array.isArray(succs) && succs.length > 0) {
                        merged[String(virtualBedCounter++)] = succs;
                    }
                }
            } else if (activePlanId) {
                const planBlocks = loadBlocksForPlan(activePlanId);
                for (const block of planBlocks) {
                    const blockData = loadBlockBeds(block.id);
                    for (const [, value] of Object.entries(blockData || {})) {
                        const succs = Array.isArray(value)
                            ? value
                            : (value?.successions ?? []);
                        if (succs.length > 0) {
                            merged[String(virtualBedCounter++)] = succs;
                        }
                    }
                }
            }
        } catch (e) {
            console.warn('[Dashboard] Error reading successions:', e);
        }

        setBedSuccessions(merged);

        // ── Step 3: Nothing to show? ─────────────────────────────────────────
        if (Object.keys(merged).length === 0) {
            setLoading(false);
            setCalendarEntries([]);
            setActiveCrops([]);
            if (reducedMotion) {
                fadeAnim.setValue(1);
            } else {
                Animated.timing(fadeAnim, { toValue: 1, duration: 250, useNativeDriver: NATIVE_DRIVER }).start();
            }
            return;
        }

        // ── Step 4: Build calendar + active crops from merged data ────────────
        (async () => {
            try {
                const allBeds = Object.entries(merged).map(([num, succs]) => ({
                    bed_number: parseInt(num),
                    successions: succs ?? [],
                }));
                const entries = await generateFullCalendar(allBeds, fp);
                setCalendarEntries(entries);
                setActiveCrops(getActiveCrops(merged, today()));
            } catch (e) {
                console.warn('[Dashboard] Calendar generation failed:', e);
            } finally {
                setLoading(false);
                animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
            }
        })();
    }, [activePlanId, reducedMotion]));

    // ── Derived data ──────────────────────────────────────────────────────────
    const now = today();
    const weekEnd = new Date(now); weekEnd.setDate(now.getDate() + 7);
    const twoWeekEnd = new Date(now); twoWeekEnd.setDate(now.getDate() + 14);

    const thisWeekEntries = calendarEntries.filter(e => {
        if (!e.entry_date) return false;
        const d = new Date(e.entry_date);
        return d >= now && d <= weekEnd;
    }).slice(0, 8);

    const comingUpEntries = calendarEntries.filter(e => {
        if (!e.entry_date) return false;
        const d = new Date(e.entry_date);
        return d > weekEnd && d <= twoWeekEnd;
    }).slice(0, 10);

    const farmName = farmProfile?.farmName ?? farmProfile?.address ?? 'Your Farm';
    const todayLabel = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const hasAnyCrops = Object.keys(bedSuccessions ?? {}).length > 0;

    return (
        <View style={s.container}>
            <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={activePlanId} activeRoute="FarmDesigner" />
            {/* Header */}
            <View style={s.header}>
                <TouchableOpacity
                    style={s.backBtn}
                    onPress={() => navigation.goBack()}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                >
                    <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                </TouchableOpacity>
                <HomeLogoButton navigation={navigation} />
                <View style={s.headerText}>
                    <Text style={s.headerSub}>{todayLabel.toUpperCase()}</Text>
                    <Text style={s.headerTitle} numberOfLines={1}>{farmName}</Text>
                </View>
                <TouchableOpacity
                    style={s.settingsBtn}
                    onPress={() => navigation.navigate('EditFarmProfile', { farmProfile })}
                    accessibilityLabel="Edit Farm Profile"
                    accessibilityRole="button"
                >
                    <BotanicalIcon name="settings" size={18} color={Colors.cream} />
                </TouchableOpacity>
                <TouchableOpacity
                    style={s.workspaceBtn}
                    onPress={() => navigation.navigate('FarmDesigner', { farmProfile, planId: activePlanId })}
                    accessibilityRole="button"
                    accessibilityLabel="Open My Farm"
                >
                    <Text style={s.workspaceBtnText}>My Farm</Text>
                    <BotanicalIcon name="arrow-right" size={14} color={Colors.cream} />
                </TouchableOpacity>
            </View>

            <Animated.ScrollView
                style={[
                    { opacity: fadeAnim, flex: 1 },
                    Platform.OS === 'web' && { overflowY: 'scroll', WebkitOverflowScrolling: 'touch' },
                ]}
                contentContainerStyle={s.scroll}
                showsVerticalScrollIndicator={false}
            >
                {loading ? (
                    <View style={s.loadingWrap}>
                        <Text style={s.loadingText}>Loading your season…</Text>
                    </View>
                ) : !hasAnyCrops ? (
                    <View style={s.fullEmpty}>
                        <View style={s.fullEmptyIconWrap}>
                            <BotanicalIcon name="compass" size={32} color={Colors.primaryGreen} />
                        </View>
                        <Text style={s.fullEmptyTitle}>No crops planned yet</Text>
                        <Text style={s.fullEmptyBody}>
                            Head to Beds to start scheduling your successions.
                            Once you've added crops, your dashboard will show this week's
                            tasks, what's growing, and what's coming up.
                        </Text>
                        <ActionButton
                            label="Start Planning"
                            iconRight="arrow-right"
                            onPress={() => navigation.navigate('ModeSelector')}
                            style={s.fullEmptyBtn}
                        />
                    </View>
                ) : (
                    <>
                        {/* ── Section 1: This Week ─────────────────────────── */}
                        <SectionHeader iconName="calendar" title="This Week" count={thisWeekEntries.length} />
                        {thisWeekEntries.length > 0 ? (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.weekScroll}>
                                {thisWeekEntries.map((e, i) => <WeekTaskPill key={i} entry={e} />)}
                            </ScrollView>
                        ) : (
                            <EmptySection iconName="sun" message="No seeding or transplanting tasks this week. Keep up the great work!" />
                        )}

                        {/* ── Section 2: Growing Now ───────────────────────── */}
                        <SectionHeader iconName="activity" title="Growing Now" count={activeCrops.length} />
                        {activeCrops.length > 0 ? (
                            <View style={s.growList}>
                                {activeCrops.slice(0, 12).map((item, i) => (
                                    <GrowingNowCard key={i} item={item} />
                                ))}
                            </View>
                        ) : (
                            <EmptySection iconName="droplet" message="No crops currently in-ground. Check your succession start dates!" />
                        )}

                        {/* ── Section 3: Coming Up ─────────────────────────── */}
                        {comingUpEntries.length > 0 && (
                            <>
                                <SectionHeader iconName="clock" title="Coming Up (Next 2 Weeks)" count={comingUpEntries.length} />
                                <View style={s.upList}>
                                    {comingUpEntries.map((e, i) => <ComingUpRow key={i} entry={e} />)}
                                </View>
                            </>
                        )}

                        {/* ── Section 4: Garden Health Hub ── */}
                        <View style={s.healthCardWrap}>
                            <TouchableOpacity
                                style={s.healthCard}
                                onPress={() => navigation.navigate('GardenHealth', { farmProfile, bedSuccessions })}
                                activeOpacity={0.82}
                                accessibilityRole="button"
                                accessibilityLabel="Open Garden Health Hub"
                            >
                                <View style={s.healthCardLeft}>
                                    <View style={s.healthIconWrap}>
                                        <BotanicalIcon name="shield" size={20} color={Colors.primaryGreen} />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.healthCardTitle}>Garden Health Hub</Text>
                                        <Text style={s.healthCardSub}>Pest & disease risks for active crops</Text>
                                    </View>
                                </View>
                                <BotanicalIcon name="arrow-right" size={18} color={Colors.primaryGreen} />
                            </TouchableOpacity>
                        </View>

                        <View style={{ height: 40 }} />
                    </>
                )}
            </Animated.ScrollView>
        </View>
    );
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...(Platform.OS === 'web' ? { maxHeight: '100dvh', overflow: 'hidden' } : {}),
    },

    // Header
    header: {
        backgroundColor: Colors.deepForest,
        flexDirection: 'row', alignItems: 'center',
        paddingTop: Platform.OS === 'ios' ? 54 : 16,
        paddingBottom: 14, paddingHorizontal: Spacing.md, gap: Spacing.sm,
    },
    backBtn: {
        width: 40, height: 40, borderRadius: 20,
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderWidth: 1, borderColor: 'rgba(245,245,220,0.2)',
    },
    headerText: { flex: 1 },
    headerSub: {
        ...TypeScale.eyebrow,
        fontSize: 10,
        color: Colors.warmTan,
        fontVariant: ['tabular-nums'],
    },
    headerTitle: {
        fontFamily: FontFamily.display,
        fontSize: 22,
        lineHeight: 28,
        color: Colors.cream,
        marginTop: 1,
    },
    settingsBtn: {
        width: 40, height: 40,
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderRadius: 20,
        borderWidth: 1, borderColor: 'rgba(245,245,220,0.22)',
    },
    workspaceBtn: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        backgroundColor: 'rgba(245,245,220,0.15)',
        borderRadius: Radius.full, paddingVertical: 8, paddingHorizontal: 14,
        borderWidth: 1, borderColor: 'rgba(245,245,220,0.25)',
    },
    workspaceBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.cream,
    },

    scroll: { paddingTop: Spacing.md, paddingBottom: Spacing.xl },

    // Section header
    sectionHeader: {
        flexDirection: 'row', alignItems: 'center',
        marginHorizontal: Spacing.md, marginTop: Spacing.lg, marginBottom: Spacing.sm, gap: 8,
    },
    sectionTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.textPrimary,
        flex: 1,
    },
    countBadge: {
        backgroundColor: Colors.primaryGreen, borderRadius: Radius.full,
        paddingHorizontal: 9, paddingVertical: 2,
    },
    countText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 11,
        color: Colors.cream,
        fontVariant: ['tabular-nums'],
    },

    // Week pills (horizontal scroll)
    weekScroll: { paddingHorizontal: Spacing.md, gap: 10, paddingBottom: 4 },
    weekPill: {
        flexDirection: 'row', alignItems: 'flex-start', gap: 9,
        borderRadius: Radius.md, padding: 12, minWidth: 156, maxWidth: 200,
        borderWidth: 1,
        ...Elevation.subtle,
    },
    weekPillIconWrap: { marginTop: 2 },
    weekPillBody: { flex: 1, gap: 2 },
    weekPillLabel: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        letterSpacing: 0.7,
        textTransform: 'uppercase',
    },
    weekPillCrop: {
        fontFamily: FontFamily.sansBold,
        fontSize: 13,
        color: Colors.textPrimary,
    },
    weekPillDate: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },

    // Growing now
    growList: { marginHorizontal: Spacing.md, gap: 10 },
    growCard: {
        flexDirection: 'row', gap: 12, backgroundColor: Colors.surface,
        borderRadius: Radius.md, padding: 12,
        borderWidth: 1, borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    growCardUrgent: {
        borderColor: Colors.dangerText, backgroundColor: Colors.dangerBg,
    },
    growImg: { width: 60, height: 60, borderRadius: Radius.sm },
    growImgPlaceholder: {
        width: 60, height: 60, borderRadius: Radius.sm,
        backgroundColor: Colors.inset,
        alignItems: 'center', justifyContent: 'center',
    },
    growImgEmoji: { fontSize: 26 },
    growBody: { flex: 1, gap: 2 },
    growTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
    growName: {
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        color: Colors.primaryGreen,
        flex: 1,
    },
    stageBadge: {
        backgroundColor: Colors.selectedBg, borderRadius: Radius.full,
        paddingHorizontal: 8, paddingVertical: 2,
    },
    stageBadgeUrgent: { backgroundColor: Colors.dangerBg, borderWidth: 1, borderColor: Colors.dangerText },
    stageBadgeText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        color: Colors.primaryGreen,
    },
    stageBadgeTextUrgent: { color: Colors.dangerText },
    growBed: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },
    growTip: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12.5,
        color: Colors.textPrimary,
        lineHeight: 18,
        marginTop: 6,
    },

    // Coming up
    upList: {
        marginHorizontal: Spacing.md, backgroundColor: Colors.surface,
        borderRadius: Radius.md, overflow: 'hidden',
        borderWidth: 1, borderColor: Colors.borderDecorative,
        ...Elevation.subtle,
    },
    upRow: {
        flexDirection: 'row', alignItems: 'center', gap: 12,
        paddingVertical: 11, paddingHorizontal: 14,
        borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
    },
    upIconBadge: {
        width: 30, height: 30, borderRadius: 15,
        alignItems: 'center', justifyContent: 'center',
    },
    upBody: { flex: 1 },
    upCrop: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.textPrimary,
    },
    upSub: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textSecondary,
        marginTop: 1,
    },
    upDate: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },

    // Garden Health Hub CTA card
    healthCardWrap: { marginHorizontal: Spacing.md, marginTop: Spacing.lg },
    healthCard: {
        backgroundColor: Colors.surface,
        padding: 16,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        ...Elevation.card,
    },
    healthCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
    healthIconWrap: {
        width: 40, height: 40, borderRadius: 20,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center', justifyContent: 'center',
    },
    healthCardTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
        color: Colors.primaryGreen,
    },
    healthCardSub: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        marginTop: 2,
    },

    // Empty state
    emptySection: {
        marginHorizontal: Spacing.md, alignItems: 'center', paddingVertical: 22,
        backgroundColor: Colors.inset, borderRadius: Radius.md,
        borderWidth: 1, borderColor: Colors.borderDecorative, gap: 8,
    },
    emptyMsg: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        textAlign: 'center',
        paddingHorizontal: 20,
        lineHeight: 19,
    },

    // Loading
    loadingWrap: { marginTop: 80, alignItems: 'center' },
    loadingText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 14,
        color: Colors.textSecondary,
    },

    // Full empty state (no crops at all)
    fullEmpty: {
        flex: 1, alignItems: 'center', justifyContent: 'center',
        paddingHorizontal: Spacing.xl, paddingTop: 64, gap: Spacing.md,
    },
    fullEmptyIconWrap: {
        width: 64, height: 64, borderRadius: 32,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: Colors.borderDecorative,
    },
    fullEmptyTitle: {
        fontFamily: FontFamily.display,
        fontSize: 26,
        lineHeight: 32,
        color: Colors.primaryGreen,
        textAlign: 'center',
    },
    fullEmptyBody: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 15,
        color: Colors.textSecondary,
        textAlign: 'center',
        lineHeight: 22,
        maxWidth: 420,
    },
    fullEmptyBtn: { marginTop: Spacing.sm },
});
