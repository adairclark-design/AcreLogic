/**
 * FarmPlanListScreen.js
 * ═════════════════════
 * Market Farmer entry hub.
 *
 *  Top section — two editorial entry cards:
 *      [ Revenue Goal ]  [ New Farm Plan ]
 *
 *  Bottom section (when plans exist) — responsive plan grid:
 *      Each card: name, location, block count, last active date
 *      Long-press → delete with confirm
 */
import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert,
    Animated, Platform, StatusBar, Image as RNImage,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from '../components/LinearGradient';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
    DURATION, animateTiming, useReducedMotion, Layout,
} from '../theme';
import { BotanicalIcon, ResponsiveGrid } from '../components/ui';
import HomeLogoButton from '../components/HomeLogoButton';
import {
    loadFarmPlans, deleteFarmPlan, loadBlocksForPlan,
    exportAllDataJson, importAllDataJson,
} from '../services/persistence';

// ─── Animated entry card ──────────────────────────────────────────────────────
function ActionCard({ icon, title, subtitle, accentBg, accentText, iconBg, onPress, delay }) {
    const reducedMotion = useReducedMotion();
    const fade  = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slide = useRef(new Animated.Value(reducedMotion ? 0 : 14)).current;
    const press = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (reducedMotion) {
            fade.setValue(1);
            slide.setValue(0);
            return;
        }
        animateTiming(fade,  { toValue: 1, duration: DURATION.hero, delay }, reducedMotion);
        animateTiming(slide, { toValue: 0, duration: DURATION.hero, delay }, reducedMotion);
    }, [delay, fade, slide, reducedMotion]);

    return (
        <Animated.View style={[styles.actionCardOuter, { opacity: fade, transform: [{ translateY: slide }, { scale: press }] }]}>
            <TouchableOpacity
                style={[styles.actionCard, { borderColor: Colors.borderDecorative }]}
                onPress={onPress}
                onPressIn={() => animateTiming(press, { toValue: 0.97, duration: DURATION.press }, reducedMotion)}
                onPressOut={() => animateTiming(press, { toValue: 1, duration: DURATION.press }, reducedMotion)}
                activeOpacity={0.92}
                accessibilityRole="button"
                accessibilityLabel={title}
            >
                <View style={[styles.actionStrip, { backgroundColor: accentBg }]} />
                <View style={[styles.actionIconWrap, { backgroundColor: iconBg }]}>
                    <BotanicalIcon name={icon} size={24} color={accentText} />
                </View>
                <Text style={[styles.actionTitle, { color: accentText }]}>{title}</Text>
                <Text style={styles.actionSubtitle}>{subtitle}</Text>
                <View style={[styles.actionPill, { backgroundColor: accentBg }]}>
                    <BotanicalIcon name="chevron-right" size={16} color={Colors.textInverse} />
                </View>
            </TouchableOpacity>
        </Animated.View>
    );
}

// ─── Plan card ────────────────────────────────────────────────────────────────
function PlanCard({ plan, onPress, onDelete }) {
    const reducedMotion = useReducedMotion();
    const fade   = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slideY = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;

    useEffect(() => {
        if (reducedMotion) {
            fade.setValue(1);
            slideY.setValue(0);
            return;
        }
        animateTiming(fade,   { toValue: 1, duration: DURATION.screen }, reducedMotion);
        animateTiming(slideY, { toValue: 0, duration: DURATION.screen }, reducedMotion);
    }, [fade, slideY, reducedMotion]);

    const dateStr = plan.lastActivity
        ? new Date(plan.lastActivity).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—';

    const loc = plan.farmProfile?.address ?? plan.farmProfile?.city ?? plan.farmProfile?._userInput ?? null;

    return (
        <Animated.View style={{ opacity: fade, transform: [{ translateY: slideY }] }}>
            <TouchableOpacity
                style={styles.planCard}
                onPress={() => onPress(plan)}
                onLongPress={() => onDelete(plan)}
                delayLongPress={600}
                activeOpacity={0.86}
                accessibilityRole="button"
                accessibilityLabel={`${plan.name}, ${plan.blockCount > 0 ? `${plan.blockCount} blocks` : 'No blocks'}`}
                accessibilityHint="Tap to open or long-press to delete"
            >
                <View style={styles.planCardTop}>
                    <View style={styles.planCardTitleRow}>
                        <Text style={styles.planCardName} numberOfLines={1}>{plan.name}</Text>
                        <TouchableOpacity
                            style={styles.planDeleteBtn}
                            onPress={(e) => {
                                e?.stopPropagation?.();
                                onDelete(plan);
                            }}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel={`Delete ${plan.name}`}
                            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                        >
                            <BotanicalIcon name="trash-2" size={16} color={Colors.dangerText} />
                        </TouchableOpacity>
                        <BotanicalIcon name="chevron-right" size={15} color={Colors.textSecondary} />
                    </View>
                    {plan.isDefault && (
                        <View style={styles.planDefaultBadge}>
                            <Text style={styles.planDefaultBadgeText}>DEFAULT</Text>
                        </View>
                    )}
                </View>
                <View style={styles.planCardBottom}>
                    {loc ? (
                        <View style={styles.planLocRow}>
                            <BotanicalIcon name="map-pin" size={11} color={Colors.textSecondary} />
                            <Text style={styles.planCardLoc} numberOfLines={1}>{loc}</Text>
                        </View>
                    ) : null}
                    <View style={styles.planMetaRow}>
                        <Text style={styles.planCardMeta}>
                            {plan.blockCount > 0 ? `${plan.blockCount} block${plan.blockCount !== 1 ? 's' : ''}` : 'No blocks yet'}
                        </Text>
                        <Text style={styles.planCardDate}>{dateStr}</Text>
                    </View>
                </View>
            </TouchableOpacity>
        </Animated.View>
    );
}

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function FarmPlanListScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const [plans, setPlans] = useState([]);
    const headerFade  = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const headerSlide = useRef(new Animated.Value(reducedMotion ? 0 : -14)).current;

    useFocusEffect(useCallback(() => {
        setPlans(loadFarmPlans());
    }, []));

    useEffect(() => {
        if (reducedMotion) {
            headerFade.setValue(1);
            headerSlide.setValue(0);
            return;
        }
        animateTiming(headerFade,  { toValue: 1, duration: DURATION.hero }, reducedMotion);
        animateTiming(headerSlide, { toValue: 0, duration: DURATION.hero }, reducedMotion);
    }, [headerFade, headerSlide, reducedMotion]);

    const handleOpenPlan = (plan) => {
        loadBlocksForPlan(plan.id);
        navigation.navigate('FarmDesigner', {
            farmProfile: plan.farmProfile,
            planId: plan.id,
            planName: plan.name,
        });
    };

    const handleNewPlan = () => {
        // Navigate to Location → when Location completes, it will land in FarmDesigner
        // We pass a flag so LocationScreen knows to create a new plan after completion
        navigation.navigate('Location', { createNewPlan: true });
    };

    const handleDeletePlan = (plan) => {
        const msg = `Delete "${plan.name}"?\n\nThis will remove all ${plan.blockCount} blocks and crop plans inside it. This cannot be undone.`;
        if (Platform.OS === 'web') {
            if (!window.confirm(msg)) return;
            deleteFarmPlan(plan.id);
            setPlans(loadFarmPlans());
        } else {
            Alert.alert('Delete Farm Plan?', msg, [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => {
                        deleteFarmPlan(plan.id);
                        setPlans(loadFarmPlans());
                    },
                },
            ]);
        }
    };

    const handleExportBackup = () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const json = exportAllDataJson();
        if (!json) return;
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const dateSlug = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `acrelogic-backup-${dateSlug}.json`;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 15000);
    };

    const handleImportBackup = () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.json';
        input.onchange = async (e) => {
            const file = e.target?.files?.[0];
            if (!file) return;
            try {
                const text = await file.text();
                const res = importAllDataJson(text);
                if (!res.ok) {
                    Alert.alert('Import Failed', res.error || 'Could not import backup.');
                    return;
                }
                refresh();
                Alert.alert('Backup Restored', `Imported ${res.count} saved items.`);
            } catch (err) {
                Alert.alert('Import Failed', String(err?.message || 'Could not read file.'));
            }
        };
        input.click();
    };

    return (
        <View style={[styles.container, Platform.OS === 'web' && { height: '100dvh', overflow: 'hidden' }]}>
            <RNImage
                source={require('../../assets/greenhouse-rows.jpg')}
                style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
                resizeMode="cover"
            />
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            <LinearGradient
                colors={['rgba(26,46,15,0.52)', 'rgba(24,42,17,0.82)']}
                style={StyleSheet.absoluteFillObject}
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.xl },
                ]}
                style={{ flex: 1 }}
            >
                <View style={styles.innerShell}>
                    {/* Hero header */}
                    <View style={styles.heroBg}>
                        {/* Nav row */}
                        <View style={[styles.navRow, { paddingTop: Math.max(insets.top, 16) + Spacing.md }]}>
                            <TouchableOpacity
                                style={styles.backBtn}
                                onPress={() => navigation.goBack()}
                                activeOpacity={0.75}
                                accessibilityRole="button"
                                accessibilityLabel="Go back"
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                                <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                            </TouchableOpacity>
                            <HomeLogoButton navigation={navigation} />
                            <View style={styles.navSpacer} />
                        </View>

                        {/* Title */}
                        <Animated.View style={[styles.titleBlock, { opacity: headerFade, transform: [{ translateY: headerSlide }] }]}>
                            <Text style={styles.superLabel}>MARKET FARMER</Text>
                            <Text style={styles.title}>Farm Plans</Text>
                            <Text style={styles.subtitle}>Start a new plan or continue an existing one.</Text>
                        </Animated.View>

                        {/* Two action cards */}
                        <View style={styles.cardRow}>
                            <ActionCard
                                icon="target"
                                title="Revenue Goal"
                                subtitle="Pick ~7 crops & reverse-engineer plant counts"
                                accentBg={Colors.accentBg}
                                accentText={Colors.accentText}
                                iconBg={Colors.accentSoft}
                                delay={60}
                                onPress={() => navigation.navigate('RevenuePlanner')}
                            />
                            <ActionCard
                                icon="plus"
                                title="New Farm Plan"
                                subtitle="Set location, build blocks, plan crops"
                                accentBg={Colors.primaryGreen}
                                accentText={Colors.primaryGreen}
                                iconBg={Colors.selectedBg}
                                delay={120}
                                onPress={handleNewPlan}
                            />
                        </View>
                    </View>

                    {/* Plan list */}
                    <View style={styles.listContent}>
                        {plans.length === 0 ? (
                            <View style={styles.emptyState}>
                                <View style={styles.emptyIconCircle}>
                                    <BotanicalIcon name="layers" size={26} color={Colors.cream} />
                                </View>
                                <Text style={styles.emptyTitle}>No farm plans yet</Text>
                                <Text style={styles.emptySubtitle}>
                                    Tap "New Farm Plan" above to set your location and map your first field.
                                </Text>
                            </View>
                        ) : (
                            <>
                                <Text style={styles.listHeader}>YOUR PLANS</Text>
                                <ResponsiveGrid
                                    items={plans}
                                    keyExtractor={(plan) => plan.id}
                                    minItemWidth={210}
                                    minColumns={1}
                                    maxColumns={4}
                                    gap={Spacing.md}
                                    renderItem={(plan) => (
                                        <PlanCard
                                            plan={plan}
                                            onPress={handleOpenPlan}
                                            onDelete={handleDeletePlan}
                                        />
                                    )}
                                />
                                <Text style={styles.listHint}>Tap the trash icon or long-press a plan to delete it.</Text>
                            </>
                        )}
                        {Platform.OS === 'web' && (
                            <View style={styles.backupRow}>
                                <TouchableOpacity
                                    style={styles.backupBtn}
                                    onPress={handleExportBackup}
                                    activeOpacity={0.78}
                                    accessibilityRole="button"
                                    accessibilityLabel="Export JSON backup"
                                >
                                    <BotanicalIcon name="download" size={14} color={Colors.primaryGreen} />
                                    <Text style={styles.backupBtnText}>Export Backup</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.backupBtn}
                                    onPress={handleImportBackup}
                                    activeOpacity={0.78}
                                    accessibilityRole="button"
                                    accessibilityLabel="Import JSON backup"
                                >
                                    <BotanicalIcon name="upload" size={14} color={Colors.primaryGreen} />
                                    <Text style={styles.backupBtnText}>Import Backup</Text>
                                </TouchableOpacity>
                            </View>
                        )}
                    </View>
                </View>
            </ScrollView>
        </View>
    );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.deepForest,
    },
    scrollContent: {
        flexGrow: 1,
    },
    innerShell: {
        width: '100%',
        maxWidth: Layout.maxWidth,
        alignSelf: 'center',
    },

    // ── Hero header ──────────────────────────────────────────────────────────
    heroBg: {
        width: '100%',
        paddingBottom: Spacing.xl,
    },
    navRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: Spacing.lg,
        marginBottom: Spacing.xxl,
    },
    backBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.24)',
    },
    navSpacer: { width: 44 },

    titleBlock: {
        alignItems: 'center',
        paddingHorizontal: Spacing.lg,
        marginBottom: Spacing.xl,
    },
    superLabel: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
        marginBottom: 6,
    },
    title: {
        ...TypeScale.pageTitle,
        color: Colors.cream,
        marginBottom: Spacing.xs + 2,
        textAlign: 'center',
    },
    subtitle: {
        ...TypeScale.body,
        color: Colors.textInverseMuted,
        textAlign: 'center',
        maxWidth: 460,
    },

    // ── Action cards ─────────────────────────────────────────────────────────
    cardRow: {
        flexDirection: 'row',
        paddingHorizontal: Spacing.lg,
        gap: Spacing.md,
        justifyContent: 'center',
        alignItems: 'stretch',
    },
    actionCardOuter: {
        flex: 1,
        maxWidth: 260,
    },
    actionCard: {
        flex: 1,
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        borderWidth: 1,
        overflow: 'hidden',
        alignItems: 'center',
        paddingBottom: Spacing.md + 2,
        ...Elevation.card,
    },
    actionStrip: {
        width: '100%',
        height: 4,
    },
    actionIconWrap: {
        marginTop: Spacing.md + 2,
        marginBottom: Spacing.sm + 2,
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        lineHeight: 20,
        textAlign: 'center',
        marginBottom: 4,
        paddingHorizontal: Spacing.sm,
    },
    actionSubtitle: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        textAlign: 'center',
        paddingHorizontal: Spacing.md,
        lineHeight: 17,
        marginBottom: Spacing.md,
        flex: 1,
    },
    actionPill: {
        width: 44,
        height: 30,
        borderRadius: Radius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },

    // ── Plans list ───────────────────────────────────────────────────────────
    listContent: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.sm,
        paddingBottom: Spacing.xl,
    },
    listHeader: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
        marginBottom: Spacing.md,
    },
    planCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        padding: Spacing.md,
        justifyContent: 'space-between',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        borderLeftWidth: 4,
        borderLeftColor: Colors.primaryGreen,
        minHeight: 120,
        ...Elevation.card,
    },
    planCardTop: {
        width: '100%',
        gap: 6,
        marginBottom: Spacing.sm,
    },
    planCardTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Spacing.xs,
    },
    planCardBottom: {
        width: '100%',
        gap: 6,
    },
    planCardName: {
        flex: 1,
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        color: Colors.textPrimary,
    },
    planDeleteBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: Colors.inset,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        marginVertical: -6,
    },
    planLocRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
    },
    planCardLoc: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
    },
    planMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Spacing.xs,
        marginTop: 2,
    },
    planCardMeta: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    planCardDate: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },
    planDefaultBadge: {
        alignSelf: 'flex-start',
        backgroundColor: Colors.selectedBg,
        paddingVertical: 2,
        paddingHorizontal: 8,
        borderRadius: Radius.full,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    planDefaultBadgeText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 9,
        color: Colors.primaryGreen,
        letterSpacing: 0.9,
    },

    // ── Empty state ──────────────────────────────────────────────────────────
    emptyState: {
        alignItems: 'center',
        paddingVertical: Spacing.xxl,
        paddingHorizontal: Spacing.lg,
        gap: Spacing.sm,
        backgroundColor: 'rgba(24,42,17,0.45)',
        borderRadius: Radius.lg,
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.16)',
    },
    emptyIconCircle: {
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(245,245,220,0.14)',
        marginBottom: Spacing.xs,
    },
    emptyTitle: {
        fontFamily: FontFamily.display,
        fontSize: 22,
        color: Colors.cream,
    },
    emptySubtitle: {
        ...TypeScale.body,
        color: Colors.textInverseMuted,
        textAlign: 'center',
        maxWidth: 360,
    },
    listHint: {
        textAlign: 'center',
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textInverseMuted,
        marginTop: Spacing.md,
    },
    backupRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        justifyContent: 'center',
        marginTop: Spacing.md,
    },
    backupBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        minHeight: 42,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: Radius.full,
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.subtle,
    },
    backupBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.primaryGreen,
    },
});
