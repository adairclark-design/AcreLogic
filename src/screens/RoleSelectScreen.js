/**
 * RoleSelectScreen.js
 * Unified Adaptive Quick-Start Hub (replaces the 3-screen Role -> Mode -> Location hop).
 *   - Desktop (>=900px): compact Location bar + all 4 mode cards side-by-side
 *   - Mobile/Tablet (<900px): compact Location bar + Home/Market toggle + 2 cards
 *   - Returning users: conditional 1-tap "Continue where you left off" strip
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    Image as RNImage,
    Modal,
    Platform,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from '../components/LinearGradient';
import {
    Colors,
    DURATION,
    Elevation,
    FontFamily,
    Radius,
    Spacing,
    TypeScale,
    animateTiming,
    useReducedMotion,
} from '../theme';
import HomeLogoButton from '../components/HomeLogoButton';
import QuickLocationBar from '../components/QuickLocationBar';
import { ActionButton, BotanicalIcon } from '../components/ui';
import { createFarmPlan as createDbFarmPlan } from '../services/database';
import {
    createFarmPlan as createLocalPlan,
    loadFarmPlans,
    loadSharedLocation,
    saveFarmProfile,
    savePlanId,
} from '../services/persistence';

const FAMILY_PLANNER_KEYS = [
    'acrelogic_family_planner_selectedIds',
    'acrelogic_family_planner_planResult',
    'acrelogic_family_planner_excludedIds',
    'acrelogic_family_planner_familySize',
    'acrelogic_family_planner_gardenProfile',
    'acrelogic_family_planner_coveragePct',
];

function hasSavedFamilyDraft() {
    if (typeof localStorage === 'undefined') return false;
    try {
        if (localStorage.getItem('acrelogic_family_planner_planResult')) return true;
        if (localStorage.getItem('acrelogic_family_planner_gardenProfile')) return true;
        const selectedRaw = localStorage.getItem('acrelogic_family_planner_selectedIds');
        if (selectedRaw) {
            const parsed = JSON.parse(selectedRaw);
            if (Array.isArray(parsed) && parsed.length > 0) return true;
        }
        const excludedRaw = localStorage.getItem('acrelogic_family_planner_excludedIds');
        if (excludedRaw) {
            const parsed = JSON.parse(excludedRaw);
            if (Array.isArray(parsed) && parsed.length > 0) return true;
        }
        const familyRaw = localStorage.getItem('acrelogic_family_planner_familySize');
        if (familyRaw && parseInt(familyRaw, 10) > 2) return true;
    } catch {
        return false;
    }
    return false;
}

function clearFamilyDraftKeys() {
    if (typeof localStorage === 'undefined') return;
    FAMILY_PLANNER_KEYS.forEach((key) => {
        try { localStorage.removeItem(key); } catch {}
    });
}

function ModeCard({ icon, title, subtitle, badge, badgeBg, accent, onPress, ctaLabel = 'Start' }) {
    const reducedMotion = useReducedMotion();
    const pressScale = useRef(new Animated.Value(1)).current;

    const handlePressIn = () =>
        animateTiming(pressScale, { toValue: 0.985, duration: DURATION.press }, reducedMotion);
    const handlePressOut = () =>
        animateTiming(pressScale, { toValue: 1, duration: DURATION.press }, reducedMotion);

    return (
        <Animated.View style={[styles.cardWrap, { transform: [{ scale: pressScale }] }]}>
            <TouchableOpacity
                style={[styles.card, { borderLeftColor: accent }]}
                onPress={onPress}
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                activeOpacity={0.92}
                accessibilityRole="button"
                accessibilityLabel={title}
            >
                <View style={[styles.cardIconWrap, { backgroundColor: accent + '16' }]}>
                    <BotanicalIcon name={icon} size={22} color={accent} />
                </View>

                <View style={styles.cardBody}>
                    <View style={styles.cardTitleRow}>
                        <Text style={[styles.cardTitle, { color: accent }]} numberOfLines={1}>{title}</Text>
                        {badge ? (
                            <View style={[styles.badge, { backgroundColor: badgeBg }]}>
                                <Text style={styles.badgeText}>{badge}</Text>
                            </View>
                        ) : null}
                    </View>
                    <Text style={styles.cardSubtitle} numberOfLines={2}>{subtitle}</Text>
                </View>

                <View style={[styles.goCircle, { backgroundColor: accent }]}>
                    <BotanicalIcon name="arrow-right" size={16} color={Colors.cream} />
                </View>
            </TouchableOpacity>
        </Animated.View>
    );
}

export default function RoleSelectScreen({ navigation }) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const isDesktop = width >= 900;
    const isCompact = width < 480;

    const [activeTab, setActiveTab] = useState('home'); // 'home' | 'market'
    const [sharedProfile, setSharedProfile] = useState(() => loadSharedLocation());
    const [savedFarmPlans, setSavedFarmPlans] = useState([]);
    const [hasFamilyDraft, setHasFamilyDraft] = useState(false);
    const [familyModalVisible, setFamilyModalVisible] = useState(false);
    const [creatingFarmPlan, setCreatingFarmPlan] = useState(false);

    const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;

    useEffect(() => {
        if (reducedMotion) {
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
            return;
        }
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.screen }, false);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.screen }, false);
    }, [reducedMotion, fadeAnim, slideAnim]);

    useFocusEffect(
        useCallback(() => {
            const loc = loadSharedLocation();
            if (loc) setSharedProfile(loc);
            try {
                const plans = loadFarmPlans();
                setSavedFarmPlans(Array.isArray(plans) ? plans : []);
            } catch {
                setSavedFarmPlans([]);
            }
            setHasFamilyDraft(hasSavedFamilyDraft());
        }, [])
    );

    const handleLaunchFamily = () => {
        if (hasSavedFamilyDraft()) {
            setFamilyModalVisible(true);
            return;
        }
        navigation.navigate('FamilyPlanner', {
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleKeepExisting = () => {
        setFamilyModalVisible(false);
        navigation.navigate('FamilyPlanner', {
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleStartFresh = () => {
        setFamilyModalVisible(false);
        clearFamilyDraftKeys();
        setHasFamilyDraft(false);
        navigation.navigate('FamilyPlanner', {
            freshStart: Date.now(),
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleCancelModal = () => {
        setFamilyModalVisible(false);
    };

    const handleLaunchGardenSpace = () => {
        navigation.navigate('GardenSpacePlanner', {
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleLaunchRevenue = () => {
        navigation.navigate('RevenuePlanner', {
            farmProfile: sharedProfile ?? null,
        });
    };

    const handleLaunchFarmDesigner = async () => {
        if (savedFarmPlans.length > 0) {
            navigation.navigate('FarmPlanList');
            return;
        }
        if (sharedProfile && !creatingFarmPlan) {
            setCreatingFarmPlan(true);
            try {
                saveFarmProfile(sharedProfile);
                const cityName = sharedProfile.address?.split(',')[0]?.trim() || 'My Farm';
                const planName = `${cityName} Farm Plan`;
                const canonicalPlanId = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                createLocalPlan(planName, sharedProfile, canonicalPlanId);
                savePlanId(canonicalPlanId);
                try {
                    await createDbFarmPlan({
                        id: canonicalPlanId,
                        name: planName,
                        address: sharedProfile.address,
                        lat: sharedProfile.lat,
                        lon: sharedProfile.lon,
                        frost_free_days: sharedProfile.frost_free_days,
                        last_frost_date: sharedProfile.last_frost_date,
                        first_frost_date: sharedProfile.first_frost_date,
                        usda_zone: sharedProfile.usda_zone,
                        soil_type: sharedProfile.soil_type,
                        elevation_ft: sharedProfile.elevation_ft,
                        sun_exposure: sharedProfile.sun_exposure,
                        num_beds: 8,
                    });
                } catch {}
                navigation.navigate('FarmDesigner', {
                    farmProfile: sharedProfile,
                    planId: canonicalPlanId,
                    planName,
                });
            } finally {
                setCreatingFarmPlan(false);
            }
            return;
        }
        navigation.navigate('Location');
    };

    const mostRecentPlan = savedFarmPlans.length > 0 ? savedFarmPlans[0] : null;
    const showResumeStrip = Boolean(mostRecentPlan) || hasFamilyDraft;

    const homeCards = (
        <View style={styles.cardList}>
            <ModeCard
                icon="users"
                title="Feed My Family"
                subtitle="Pick your crops and scale exact seed counts, spacing, and dates for your household."
                badge="FREE"
                badgeBg={Colors.primaryGreen}
                accent={Colors.primaryGreen}
                onPress={handleLaunchFamily}
            />
            <ModeCard
                icon="layout"
                title="Plan My Garden"
                subtitle="Measure your yard or raised beds, see what fits, and plan every crop."
                badge="FREE"
                badgeBg={Colors.primaryGreen}
                accent={Colors.primaryGreen}
                onPress={handleLaunchGardenSpace}
            />
        </View>
    );

    const marketCards = (
        <View style={styles.cardList}>
            <ModeCard
                icon="target"
                title="Revenue Goal"
                subtitle="Set a dollar target and reverse-engineer plant counts, spacing, and planting dates."
                badge="BETA"
                badgeBg={Colors.accentBg}
                accent={Colors.accentText}
                onPress={handleLaunchRevenue}
            />
            <ModeCard
                icon="map"
                title="Full Farm Designer"
                subtitle="Satellite mapping, blocks, bed successions, calendars, seed orders, and yield tracking."
                badge="PRO"
                badgeBg={Colors.accentBg}
                accent={Colors.accentText}
                onPress={handleLaunchFarmDesigner}
            />
        </View>
    );

    return (
        <View style={styles.container}>
            <RNImage
                source={require('../../assets/hero-garden-v3.png')}
                style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
                resizeMode="cover"
            />
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            <LinearGradient
                colors={['rgba(20,38,14,0.72)', 'rgba(15,32,10,0.90)']}
                style={StyleSheet.absoluteFillObject}
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[
                    styles.scrollContent,
                    {
                        paddingTop: Math.max(20, insets.top + 10),
                        paddingBottom: Math.max(36, insets.bottom + 24),
                    },
                ]}
                style={{ flex: 1 }}
            >
                <View style={[styles.inner, isDesktop && styles.innerDesktop]}>
                    {/* Top row */}
                    <View style={styles.headerRow}>
                        <TouchableOpacity
                            style={styles.backBtn}
                            onPress={() => navigation.goBack()}
                            accessibilityRole="button"
                            accessibilityLabel="Go back"
                        >
                            <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                        </TouchableOpacity>
                        <HomeLogoButton navigation={navigation} />
                        <View style={styles.spacer} />
                    </View>

                    {/* Title block */}
                    <Animated.View
                        style={[
                            styles.titleBlock,
                            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
                        ]}
                    >
                        <Text style={styles.superLabel}>QUICK START</Text>
                        <Text style={[isCompact ? TypeScale.pageTitleMobile : TypeScale.pageTitle, styles.title]}>
                            Start Planning
                        </Text>
                        <Text style={styles.subtitle}>
                            Add your location once (optional) and jump straight into any planning mode.
                        </Text>
                    </Animated.View>

                    {/* Conditional Resume Strip for Returning Users */}
                    {showResumeStrip ? (
                        <View style={styles.resumeStrip}>
                            <Text style={styles.resumeEyebrow}>CONTINUE WHERE YOU LEFT OFF</Text>
                            <View style={styles.resumeChipsRow}>
                                {mostRecentPlan ? (
                                    <TouchableOpacity
                                        style={styles.resumeChip}
                                        onPress={() => navigation.navigate('FarmDesigner', {
                                            farmProfile: mostRecentPlan.farmProfile ?? sharedProfile ?? null,
                                            planId: mostRecentPlan.id,
                                            planName: mostRecentPlan.name,
                                        })}
                                        activeOpacity={0.82}
                                        accessibilityRole="button"
                                    >
                                        <BotanicalIcon name="map" size={14} color={Colors.cream} />
                                        <Text style={styles.resumeChipText} numberOfLines={1}>
                                            {mostRecentPlan.name || 'Saved Farm Plan'}
                                        </Text>
                                        <BotanicalIcon name="arrow-right" size={13} color={Colors.warmTan} />
                                    </TouchableOpacity>
                                ) : null}
                                {hasFamilyDraft ? (
                                    <TouchableOpacity
                                        style={styles.resumeChip}
                                        onPress={handleKeepExisting}
                                        activeOpacity={0.82}
                                        accessibilityRole="button"
                                    >
                                        <BotanicalIcon name="users" size={14} color={Colors.cream} />
                                        <Text style={styles.resumeChipText} numberOfLines={1}>Feed My Family Draft</Text>
                                        <BotanicalIcon name="arrow-right" size={13} color={Colors.warmTan} />
                                    </TouchableOpacity>
                                ) : null}
                            </View>
                        </View>
                    ) : null}

                    {/* Unified Shared Location Bar */}
                    <QuickLocationBar
                        profile={sharedProfile}
                        onProfileChange={setSharedProfile}
                        compact={isCompact}
                    />

                    {/* Adaptive Mode Chooser */}
                    {isDesktop ? (
                        <View style={styles.desktopColumns}>
                            <View style={styles.column}>
                                <View style={styles.colHeader}>
                                    <BotanicalIcon name="home" size={15} color={Colors.warmTan} />
                                    <Text style={styles.colHeaderText}>HOME GARDENER</Text>
                                </View>
                                {homeCards}
                            </View>
                            <View style={styles.column}>
                                <View style={styles.colHeader}>
                                    <BotanicalIcon name="trending-up" size={15} color={Colors.warmTan} />
                                    <Text style={styles.colHeaderText}>MARKET FARMER</Text>
                                </View>
                                {marketCards}
                            </View>
                        </View>
                    ) : (
                        <View style={styles.mobileChooser}>
                            <View style={styles.segmentedBar} accessibilityRole="tablist">
                                <TouchableOpacity
                                    style={[styles.segTab, activeTab === 'home' && styles.segTabActive]}
                                    onPress={() => setActiveTab('home')}
                                    activeOpacity={0.85}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: activeTab === 'home' }}
                                >
                                    <BotanicalIcon
                                        name="home"
                                        size={15}
                                        color={activeTab === 'home' ? Colors.deepForest : Colors.cream}
                                    />
                                    <Text style={[styles.segTabText, activeTab === 'home' && styles.segTabTextActive]}>
                                        Home Gardener
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.segTab, activeTab === 'market' && styles.segTabActive]}
                                    onPress={() => setActiveTab('market')}
                                    activeOpacity={0.85}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: activeTab === 'market' }}
                                >
                                    <BotanicalIcon
                                        name="trending-up"
                                        size={15}
                                        color={activeTab === 'market' ? Colors.deepForest : Colors.cream}
                                    />
                                    <Text style={[styles.segTabText, activeTab === 'market' && styles.segTabTextActive]}>
                                        Market Farmer
                                    </Text>
                                </TouchableOpacity>
                            </View>
                            {activeTab === 'home' ? homeCards : marketCards}
                        </View>
                    )}

                    <Text style={styles.footerNote}>
                        All plans start free during beta · Switch planning modes anytime
                    </Text>
                </View>
            </ScrollView>

            {/* Existing / Partial Family Plan Draft 3-choice Modal */}
            <Modal
                visible={familyModalVisible}
                transparent
                animationType="fade"
                onRequestClose={handleCancelModal}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    activeOpacity={1}
                    onPress={handleCancelModal}
                >
                    <View
                        style={styles.modalCard}
                        onStartShouldSetResponder={() => true}
                    >
                        <ScrollView showsVerticalScrollIndicator={false}>
                            <Text style={styles.modalTitle}>Saved Family Plan Found</Text>
                            <Text style={styles.modalBody}>
                                You have an existing or in-progress Feed My Family plan. Would you like to keep working on it or start fresh?
                            </Text>
                            <View style={styles.modalActions}>
                                <ActionButton
                                    label="Keep Existing"
                                    variant="primary"
                                    onPress={handleKeepExisting}
                                    style={styles.modalBtn}
                                />
                                <ActionButton
                                    label="Start Fresh"
                                    variant="secondary"
                                    onPress={handleStartFresh}
                                    style={styles.modalBtn}
                                />
                                <ActionButton
                                    label="Cancel"
                                    variant="ghost"
                                    onPress={handleCancelModal}
                                    style={styles.modalBtn}
                                />
                            </View>
                        </ScrollView>
                    </View>
                </TouchableOpacity>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.deepForest,
        ...Platform.select({ web: { height: '100dvh' } }),
    },
    scrollContent: {
        flexGrow: 1,
        alignItems: 'center',
        paddingHorizontal: Spacing.md,
    },
    inner: {
        width: '100%',
        maxWidth: 620,
        gap: Spacing.md,
    },
    innerDesktop: {
        maxWidth: 960,
        gap: Spacing.lg,
    },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    backBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.22)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    spacer: { width: 44 },
    titleBlock: {
        alignItems: 'center',
        gap: 6,
    },
    superLabel: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
    },
    title: {
        color: Colors.cream,
        textAlign: 'center',
    },
    subtitle: {
        ...TypeScale.body,
        fontSize: 14.5,
        color: Colors.textInverseMuted,
        textAlign: 'center',
        maxWidth: 520,
    },
    resumeStrip: {
        backgroundColor: 'rgba(24,42,17,0.78)',
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: 'rgba(210,180,140,0.28)',
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm + 2,
        gap: 8,
    },
    resumeEyebrow: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        letterSpacing: 0.9,
        color: Colors.warmTan,
    },
    resumeChipsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    resumeChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 40,
        maxWidth: '100%',
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: Radius.full,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.24)',
    },
    resumeChipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.cream,
        flexShrink: 1,
    },
    desktopColumns: {
        flexDirection: 'row',
        gap: Spacing.lg,
        alignItems: 'stretch',
    },
    column: {
        flex: 1,
        gap: Spacing.sm,
    },
    colHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 4,
    },
    colHeaderText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 11.5,
        letterSpacing: 1.0,
        color: Colors.warmTan,
    },
    mobileChooser: {
        gap: Spacing.sm + 4,
    },
    segmentedBar: {
        flexDirection: 'row',
        backgroundColor: 'rgba(24,42,17,0.72)',
        borderRadius: Radius.full,
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.2)',
        padding: 4,
        gap: 4,
    },
    segTab: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        minHeight: 44,
        borderRadius: Radius.full,
        paddingHorizontal: 10,
    },
    segTabActive: {
        backgroundColor: Colors.cream,
    },
    segTabText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.cream,
    },
    segTabTextActive: {
        fontFamily: FontFamily.sansBold,
        color: Colors.deepForest,
    },
    cardList: {
        gap: Spacing.sm + 2,
    },
    cardWrap: {
        width: '100%',
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm + 4,
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        borderLeftWidth: 4,
        padding: Spacing.md,
        minHeight: 92,
        ...Elevation.lifted,
    },
    cardIconWrap: {
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    cardBody: {
        flex: 1,
        minWidth: 0,
        gap: 4,
    },
    cardTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
    },
    cardTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 17,
    },
    badge: {
        paddingVertical: 2,
        paddingHorizontal: 8,
        borderRadius: Radius.full,
    },
    badgeText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        color: Colors.textInverse,
        letterSpacing: 0.7,
    },
    cardSubtitle: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13.5,
        lineHeight: 19,
        color: Colors.textSecondary,
    },
    goCircle: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    footerNote: {
        ...TypeScale.meta,
        textAlign: 'center',
        color: 'rgba(245,245,220,0.78)',
        marginTop: Spacing.xs,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15,28,10,0.58)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: Spacing.md,
    },
    modalCard: {
        width: '100%',
        maxWidth: 420,
        maxHeight: Platform.OS === 'web' ? '90dvh' : '90%',
        backgroundColor: Colors.surface,
        borderRadius: Radius.xl,
        padding: Spacing.lg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.modal,
    },
    modalTitle: {
        fontFamily: FontFamily.display,
        fontSize: 22,
        color: Colors.primaryGreen,
        marginBottom: 8,
    },
    modalBody: {
        ...TypeScale.body,
        color: Colors.textSecondary,
        marginBottom: Spacing.lg,
    },
    modalActions: {
        gap: Spacing.sm,
    },
    modalBtn: {
        width: '100%',
    },
});
