/**
 * ModeSelectScreen.js
 * Entry hub between RoleSelectScreen and the Home Gardener flows.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Modal,
    Animated,
    Platform,
    ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { ActionButton, BotanicalIcon, SurfaceCard } from '../components/ui';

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
        const planResult = localStorage.getItem('acrelogic_family_planner_planResult');
        if (planResult) return true;
        const gardenProfile = localStorage.getItem('acrelogic_family_planner_gardenProfile');
        if (gardenProfile) return true;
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
    FAMILY_PLANNER_KEYS.forEach(key => {
        try { localStorage.removeItem(key); } catch {}
    });
}

const MODES = [
    {
        key: 'family',
        icon: 'users',
        title: 'Feed My Family',
        subtitle: 'For gardeners comfortable in the dirt who want to scale up for a growing family. No guesswork. No hassle.',
        badge: 'FREE',
        route: 'FamilyPlanner',
        enabled: true,
    },
    {
        key: 'garden',
        icon: 'layout',
        title: 'Plan My Garden',
        subtitle: 'Helping you understand the space you have and letting the creativity flow.',
        badge: 'FREE',
        route: 'GardenSpacePlanner',
        enabled: true,
    },
];

function ModeCard({ mode, onPress }) {
    return (
        <SurfaceCard
            variant="surface"
            onPress={() => mode.enabled && onPress(mode)}
            style={styles.card}
            accessibilityLabel={mode.title}
        >
            <View style={styles.badge}>
                <Text style={styles.badgeText}>{mode.badge}</Text>
            </View>

            <View style={styles.cardIconWrap}>
                <BotanicalIcon name={mode.icon} size={24} color={Colors.primaryGreen} />
            </View>

            <View style={styles.cardBody}>
                <Text style={styles.cardTitle}>{mode.title}</Text>
                <Text style={styles.cardSubtitle}>{mode.subtitle}</Text>
            </View>

            <BotanicalIcon name="chevron-right" size={22} color={Colors.primaryGreen} />
        </SurfaceCard>
    );
}

export default function ModeSelectScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const headerFade = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const headerSlide = useRef(new Animated.Value(reducedMotion ? 0 : -10)).current;
    const [pendingFamilyRoute, setPendingFamilyRoute] = useState(null);

    useEffect(() => {
        if (reducedMotion) {
            headerFade.setValue(1);
            headerSlide.setValue(0);
            return;
        }
        animateTiming(headerFade, { toValue: 1, duration: DURATION.screen }, false);
        animateTiming(headerSlide, { toValue: 0, duration: DURATION.screen }, false);
    }, [reducedMotion, headerFade, headerSlide]);

    const handleCardPress = (mode) => {
        // When starting Feed My Family, confirm before clearing any saved or partial plan.
        if (mode.key === 'family' && hasSavedFamilyDraft()) {
            setPendingFamilyRoute(mode.route);
            return;
        }
        navigation.navigate(mode.route);
    };

    const handleKeepExisting = () => {
        const route = pendingFamilyRoute || 'FamilyPlanner';
        setPendingFamilyRoute(null);
        navigation.navigate(route);
    };

    const handleStartFresh = () => {
        const route = pendingFamilyRoute || 'FamilyPlanner';
        setPendingFamilyRoute(null);
        clearFamilyDraftKeys();
        navigation.navigate(route, { freshStart: Date.now() });
    };

    const handleCancelModal = () => {
        setPendingFamilyRoute(null);
    };

    return (
        <View style={styles.container}>
            <View style={[styles.header, { paddingTop: Math.max(24, insets.top + 14) }]}>
                <View style={styles.headerInner}>
                    <View style={styles.headerTopRow}>
                        <TouchableOpacity
                            style={styles.backBtn}
                            onPress={() => {
                                if (navigation.canGoBack()) {
                                    navigation.goBack();
                                } else {
                                    navigation.replace('RoleSelector');
                                }
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Go back"
                        >
                            <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                        </TouchableOpacity>
                        <HomeLogoButton navigation={navigation} />
                        <View style={styles.spacer} />
                    </View>
                    <Animated.View style={{ opacity: headerFade, transform: [{ translateY: headerSlide }] }}>
                        <Text style={styles.eyebrow}>HOME GARDENER</Text>
                        <Text style={styles.headerTitle}>How can we help?</Text>
                        <Text style={styles.headerSub}>Choose the planning mode that fits your goal.</Text>
                    </Animated.View>
                </View>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.cardsOuter,
                    {
                        paddingBottom: Math.max(36, insets.bottom + 24),
                        paddingLeft: Math.max(Spacing.lg, insets.left),
                        paddingRight: Math.max(Spacing.lg, insets.right),
                    },
                ]}
                showsVerticalScrollIndicator={false}
                style={Platform.OS === 'web' ? { overflowY: 'auto', flex: 1 } : { flex: 1 }}
            >
                <View style={styles.cards}>
                    {MODES.map((mode) => (
                        <ModeCard
                            key={mode.key}
                            mode={mode}
                            onPress={handleCardPress}
                        />
                    ))}

                    <Text style={styles.footerNote}>
                        All plans start free during beta. Switch planning modes anytime.
                    </Text>

                    {(typeof __DEV__ !== 'undefined' && __DEV__) && Platform.OS === 'web' && (
                        <TouchableOpacity
                            style={styles.devLink}
                            onPress={() => {
                                if (typeof window !== 'undefined') {
                                    window.location.href = window.location.pathname + '?dev=1';
                                }
                            }}
                        >
                            <Text style={styles.devLinkText}>Dev Testing Tools</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </ScrollView>

            <Modal
                transparent
                visible={!!pendingFamilyRoute}
                animationType="fade"
                onRequestClose={handleCancelModal}
            >
                <View style={styles.modalOverlay}>
                    <TouchableOpacity
                        style={styles.modalBackdrop}
                        activeOpacity={1}
                        onPress={handleCancelModal}
                    />
                    <View style={styles.modalCard} accessibilityViewIsModal>
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={styles.modalScrollContent}
                        >
                            <Text style={styles.modalTitle}>Saved Family Plan Found</Text>
                            <Text style={styles.modalBody}>
                                Would you like to continue your existing plan or start fresh? Canceling keeps all saved progress untouched.
                            </Text>
                            <View style={styles.modalActions}>
                                <ActionButton label="Keep Existing" variant="primary" onPress={handleKeepExisting} fullWidth />
                                <ActionButton label="Start Fresh" variant="danger" onPress={handleStartFresh} fullWidth />
                                <ActionButton label="Cancel" variant="ghost" onPress={handleCancelModal} fullWidth />
                            </View>
                        </ScrollView>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...Platform.select({ web: { maxHeight: '100dvh' } }),
    },
    header: {
        backgroundColor: Colors.primaryGreen,
        paddingHorizontal: Spacing.lg,
        paddingBottom: Spacing.xl,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(210,180,140,0.2)',
    },
    headerInner: {
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
    },
    headerTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: Spacing.md,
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
    eyebrow: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
        marginBottom: 4,
    },
    headerTitle: {
        ...TypeScale.pageTitle,
        color: Colors.cream,
        marginBottom: Spacing.xs,
    },
    headerSub: {
        ...TypeScale.body,
        color: Colors.textInverseMuted,
    },

    cardsOuter: {
        flexGrow: 1,
        padding: Spacing.lg,
        alignItems: 'center',
    },
    cards: {
        width: '100%',
        maxWidth: 640,
        gap: Spacing.md,
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.md,
        paddingRight: Spacing.md,
    },
    badge: {
        position: 'absolute',
        top: 12,
        right: 12,
        paddingVertical: 3,
        paddingHorizontal: 9,
        borderRadius: Radius.full,
        backgroundColor: Colors.primaryGreen,
    },
    badgeText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        color: Colors.cream,
        letterSpacing: 0.8,
    },
    cardIconWrap: {
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cardBody: {
        flex: 1,
        gap: 4,
        paddingRight: 28,
    },
    cardTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 17,
        color: Colors.primaryGreen,
    },
    cardSubtitle: {
        ...TypeScale.body,
        fontSize: 14,
        lineHeight: 20,
        color: Colors.textSecondary,
    },

    footerNote: {
        ...TypeScale.meta,
        textAlign: 'center',
        color: Colors.textSecondary,
        marginTop: Spacing.sm,
    },
    devLink: {
        alignSelf: 'center',
        marginTop: Spacing.sm,
        paddingVertical: 6,
        paddingHorizontal: 12,
    },
    devLinkText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textSecondary,
        textDecorationLine: 'underline',
    },

    // ── Saved Plan Confirmation Modal ─────────────────────────────────────────
    modalOverlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: Spacing.lg,
    },
    modalBackdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(26,46,15,0.52)',
    },
    modalCard: {
        width: '100%',
        maxWidth: 400,
        maxHeight: Platform.OS === 'web' ? '90dvh' : '90%',
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        padding: Spacing.xl,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.modal,
    },
    modalScrollContent: {
        gap: Spacing.md,
    },
    modalTitle: {
        ...TypeScale.sectionHeading,
        color: Colors.primaryGreen,
    },
    modalBody: {
        ...TypeScale.body,
        color: Colors.textSecondary,
    },
    modalActions: {
        gap: Spacing.sm,
        marginTop: Spacing.xs,
    },
});
