/**
 * ModeSelectScreen.js
 * ═══════════════════
 * The entry hub between HeroScreen and the Home Gardener flows.
 *
 * Two cards:
 *   🌱 Feed My Family      → FamilyPlanner (free tier)
 *   🏡 Plan My Garden      → GardenSpacePlanner
 *
 * Note: Design My Garden (BedDesignerSetup) has been removed from this screen.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, Modal,
    Animated, Platform, ScrollView,
} from 'react-native';
import { Colors, Typography, Spacing, Radius, Shadows } from '../theme';
import HomeLogoButton from '../components/HomeLogoButton';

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
        icon: '🌱',
        title: 'Feed My Family',
        subtitle: 'For gardeners comfortable in the dirt who want to scale up for a growing family. No guesswork. No hassle.',
        badge: 'FREE',
        badgeColor: '#4CAF50',
        route: 'FamilyPlanner',
        enabled: true,
    },
    {
        key: 'garden',
        icon: '🏡',
        title: 'Plan My Garden',
        subtitle: 'Helping you understand the space you have and letting the creativity flow.',
        badge: 'FREE',
        badgeColor: '#4CAF50',
        route: 'GardenSpacePlanner',
        enabled: true,
    },
];

// ─── Single Mode Card ─────────────────────────────────────────────────────────
function ModeCard({ mode, onPress, delay }) {
    const fadeAnim  = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(32)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim,  { toValue: 1, duration: 400, delay, useNativeDriver: true }),
            Animated.spring(slideAnim, { toValue: 0, tension: 50, friction: 9, delay, useNativeDriver: true }),
        ]).start();
    }, []);

    return (
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
            <TouchableOpacity
                style={[styles.card, Shadows.card, !mode.enabled && styles.cardDisabled]}
                onPress={() => mode.enabled && onPress(mode)}
                activeOpacity={mode.enabled ? 0.82 : 1}
            >
                {/* Badge */}
                <View style={[styles.badge, { backgroundColor: mode.badgeColor }]}>
                    <Text style={styles.badgeText}>{mode.badge}</Text>
                </View>

                {/* Icon */}
                <Text style={[styles.cardIcon, !mode.enabled && styles.cardIconDimmed]}>
                    {mode.icon}
                </Text>

                {/* Copy */}
                <View style={styles.cardBody}>
                    <Text style={[styles.cardTitle, !mode.enabled && styles.cardTitleDimmed]}>
                        {mode.title}
                    </Text>
                    <Text style={styles.cardSubtitle}>{mode.subtitle}</Text>
                </View>

                {/* Arrow */}
                {mode.enabled && (
                    <Text style={styles.cardArrow}>›</Text>
                )}
            </TouchableOpacity>
        </Animated.View>
    );
}

// ─── Screen ──────────────────────────────────────────────────────────────────
export default function ModeSelectScreen({ navigation }) {
    const headerFade  = useRef(new Animated.Value(0)).current;
    const headerSlide = useRef(new Animated.Value(-20)).current;
    const [pendingFamilyRoute, setPendingFamilyRoute] = useState(null);

    useEffect(() => {
        Animated.parallel([
            Animated.timing(headerFade,  { toValue: 1, duration: 500, useNativeDriver: true }),
            Animated.spring(headerSlide, { toValue: 0, tension: 45, friction: 8, useNativeDriver: true }),
        ]).start();
    }, []);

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
            {/* Green header band */}
            <View style={styles.header}>
                {/* Back + centered logo row */}
                <View style={styles.headerTopRow}>
                    <TouchableOpacity style={styles.backBtn} onPress={() => {
                        if (navigation.canGoBack()) {
                            navigation.goBack();
                        } else {
                            navigation.replace('RoleSelector');
                        }
                    }}>
                        <Text style={styles.backArrow}>‹</Text>
                    </TouchableOpacity>
                    <HomeLogoButton navigation={navigation} />
                    <View style={{ width: 36 }} />
                </View>
                <Animated.View style={{ opacity: headerFade, transform: [{ translateY: headerSlide }] }}>
                    <Text style={styles.headerTitle}>How can we help?</Text>
                    <Text style={styles.headerSub}>Choose the planning mode that fits your goal.</Text>
                </Animated.View>
            </View>

            {/* Cards */}
            <ScrollView
                contentContainerStyle={styles.cards}
                showsVerticalScrollIndicator={false}
                style={Platform.OS === 'web' ? { overflowY: 'auto' } : {}}
            >
                {MODES.map((mode, i) => (
                    <ModeCard
                        key={mode.key}
                        mode={mode}
                        onPress={handleCardPress}
                        delay={i * 80}
                    />
                ))}

                <Text style={styles.footerNote}>
                    All plans start free. Upgrade anytime to unlock the full suite.
                </Text>

                {/* ── DEV ONLY: hidden in production builds ── */}
                {(typeof __DEV__ !== 'undefined' && __DEV__) && Platform.OS === 'web' && (
                    <TouchableOpacity
                        style={styles.devLink}
                        onPress={() => {
                            if (typeof window !== 'undefined') {
                                window.location.href = window.location.pathname + '?dev=1';
                            }
                        }}
                    >
                        <Text style={styles.devLinkText}>🛠 Dev Testing Tools</Text>
                    </TouchableOpacity>
                )}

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
                    <View style={styles.modalCard}>
                        <Text style={styles.modalTitle}>Saved Family Plan Found</Text>
                        <Text style={styles.modalBody}>
                            Would you like to continue your existing plan or start fresh? Canceling keeps all saved progress untouched.
                        </Text>
                        <View style={styles.modalActions}>
                            <TouchableOpacity style={styles.modalPrimaryBtn} onPress={handleKeepExisting} activeOpacity={0.85}>
                                <Text style={styles.modalPrimaryBtnText}>Keep Existing</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.modalDestructiveBtn} onPress={handleStartFresh} activeOpacity={0.85}>
                                <Text style={styles.modalDestructiveBtnText}>Start Fresh</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.modalCancelBtn} onPress={handleCancelModal} activeOpacity={0.75}>
                                <Text style={styles.modalCancelBtnText}>Cancel</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.backgroundGrey,
        ...Platform.select({ web: { maxHeight: '100dvh' } }),
    },

    // ── Header ────────────────────────────────────────────────────────────────
    header: {
        backgroundColor: Colors.primaryGreen,
        paddingTop: 54,
        paddingHorizontal: Spacing.lg,
        paddingBottom: Spacing.xl,
    },
    headerTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: Spacing.sm,
    },
    backBtn: { padding: 4, width: 36 },
    backArrow: { fontSize: 28, color: Colors.cream, lineHeight: 30 },
    superLabel: {
        fontSize: Typography.xs,
        fontWeight: Typography.bold,
        color: Colors.warmTan,
        letterSpacing: 3,
        marginBottom: 4,
    },
    headerTitle: {
        fontSize: Typography.xxl,
        fontWeight: Typography.bold,
        color: Colors.cream,
        marginBottom: Spacing.xs,
    },
    headerSub: {
        fontSize: Typography.sm,
        color: 'rgba(245,245,220,0.75)',
        lineHeight: 18,
    },

    // ── Cards ─────────────────────────────────────────────────────────────────
    cards: {
        padding: Spacing.lg,
        gap: Spacing.md,
    },

    card: {
        backgroundColor: Colors.white,
        borderRadius: Radius.lg,
        padding: Spacing.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.md,
        borderWidth: 1.5,
        borderColor: 'rgba(45,79,30,0.1)',
    },
    cardDisabled: {
        opacity: 0.55,
        borderStyle: 'dashed',
    },

    badge: {
        position: 'absolute',
        top: 12, right: 12,
        paddingVertical: 3,
        paddingHorizontal: 8,
        borderRadius: Radius.full,
    },
    badgeText: {
        fontSize: 9,
        fontWeight: Typography.bold,
        color: Colors.white,
        letterSpacing: 0.8,
    },

    cardIcon: { fontSize: 40 },
    cardIconDimmed: { opacity: 0.5 },

    cardBody: { flex: 1, gap: 4, paddingRight: 24 },
    cardTitle: {
        fontSize: Typography.md,
        fontWeight: Typography.bold,
        color: Colors.primaryGreen,
    },
    cardTitleDimmed: { color: Colors.mutedText },
    cardSubtitle: {
        fontSize: Typography.sm,
        color: Colors.mutedText,
        lineHeight: 18,
    },

    cardArrow: {
        fontSize: 28,
        color: Colors.primaryGreen,
        fontWeight: Typography.bold,
        lineHeight: 30,
    },

    // ── Footer ────────────────────────────────────────────────────────────────
    footerNote: {
        textAlign: 'center',
        fontSize: Typography.xs,
        color: Colors.mutedText,
        marginTop: Spacing.lg,
        marginBottom: Spacing.sm,
        lineHeight: 16,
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
        maxWidth: 380,
        backgroundColor: '#FDFBF7',
        borderRadius: Radius.lg,
        padding: Spacing.xl,
        gap: Spacing.md,
        borderWidth: 1,
        borderColor: 'rgba(45,79,30,0.14)',
        ...Shadows.card,
    },
    modalTitle: {
        fontSize: Typography.lg,
        fontWeight: Typography.bold,
        color: Colors.primaryGreen,
    },
    modalBody: {
        fontSize: Typography.sm,
        color: '#5A6454',
        lineHeight: 20,
    },
    modalActions: {
        gap: Spacing.sm,
        marginTop: Spacing.xs,
    },
    modalPrimaryBtn: {
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.md,
        paddingVertical: 12,
        alignItems: 'center',
    },
    modalPrimaryBtnText: {
        color: Colors.cream,
        fontSize: Typography.sm,
        fontWeight: Typography.bold,
    },
    modalDestructiveBtn: {
        backgroundColor: '#FDF2EC',
        borderWidth: 1,
        borderColor: '#994000',
        borderRadius: Radius.md,
        paddingVertical: 12,
        alignItems: 'center',
    },
    modalDestructiveBtnText: {
        color: '#994000',
        fontSize: Typography.sm,
        fontWeight: Typography.bold,
    },
    modalCancelBtn: {
        paddingVertical: 10,
        alignItems: 'center',
    },
    modalCancelBtnText: {
        color: '#5A6454',
        fontSize: Typography.sm,
        fontWeight: Typography.semiBold,
    },

    // ── DEV ONLY — remove before launch ──────────────────────────────────────
    devLink: {
        alignSelf: 'center',
        marginBottom: Spacing.xl,
        paddingVertical: 6,
        paddingHorizontal: 14,
        borderRadius: Radius.full,
        borderWidth: 1,
        borderColor: 'rgba(0,0,0,0.12)',
        backgroundColor: 'rgba(0,0,0,0.03)',
    },
    devLinkText: {
        fontSize: 11,
        color: Colors.mutedText,
        fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    },
});

