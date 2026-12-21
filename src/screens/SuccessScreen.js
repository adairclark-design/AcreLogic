/**
 * SuccessScreen.js
 * ═════════════════
 * Confirmation screen shown after beta access or returning checkout sessions.
 */
import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, Animated, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors, FontFamily, TypeScale, Spacing, Elevation,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, ActionButton, SurfaceCard } from '../components/ui';

export default function SuccessScreen({ route, navigation }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const [tierName, setTierName] = useState('Beta');

    const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 18)).current;

    useEffect(() => {
        // SECURITY: Do NOT grant paid tiers from client-controlled `?tier=` URL
        // params or `localStorage.acrelogic_pending_tier`. Clean up any legacy
        // pending flag so returning users are never stuck on this screen.
        if (typeof localStorage !== 'undefined') {
            try { localStorage.removeItem('acrelogic_pending_tier'); } catch {}
        }

        setTierName('Beta');

        if (reducedMotion) {
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
            return;
        }
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.hero }, reducedMotion);
    }, [fadeAnim, slideAnim, reducedMotion]);

    const handleContinue = () => {
        // Pop back to the root of the app where Market Farm / Home Gardener split happens
        navigation.reset({ index: 0, routes: [{ name: 'RoleSelector' }] });
    };

    const features = [
        'Unlimited family size',
        'Unlimited crops',
        tierName === 'Beta' || tierName === 'Premium' ? 'Unlimited acreage' : '¼ acre limit',
    ];

    return (
        <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
                styles.container,
                {
                    paddingTop: Math.max(insets.top, Spacing.lg),
                    paddingBottom: Math.max(insets.bottom, Spacing.lg),
                    paddingLeft: Math.max(Spacing.lg, insets.left),
                    paddingRight: Math.max(Spacing.lg, insets.right),
                },
            ]}
            showsVerticalScrollIndicator={false}
        >
            <Animated.View style={[styles.cardWrap, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                <SurfaceCard style={styles.card}>
                    <View style={styles.iconCircle}>
                        <BotanicalIcon name="award" size={32} color={Colors.successText} />
                    </View>

                    <Text style={styles.eyebrow}>ACRELOGIC {tierName.toUpperCase()}</Text>
                    <Text style={styles.title}>You're Upgraded!</Text>
                    <Text style={styles.subtitle}>
                        Welcome to <Text style={styles.highlight}>AcreLogic {tierName}</Text>.
                        All limits have been lifted, and new features are unlocked.
                    </Text>

                    <View style={styles.divider} />

                    <Text style={styles.featuresTitle}>What's unlocked</Text>
                    <View style={styles.featuresList}>
                        {features.map((label) => (
                            <View key={label} style={styles.featureRow}>
                                <View style={styles.checkPill}>
                                    <BotanicalIcon name="check" size={13} color={Colors.successText} />
                                </View>
                                <Text style={styles.featureItem}>{label}</Text>
                            </View>
                        ))}
                    </View>

                    <ActionButton
                        label="Let's go build a garden"
                        iconRight="arrow-right"
                        variant="primary"
                        onPress={handleContinue}
                        fullWidth
                    />
                </SurfaceCard>
            </Animated.View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    scroll: {
        flex: 1,
        backgroundColor: Colors.canvas,
    },
    container: {
        flexGrow: 1,
        backgroundColor: Colors.canvas,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cardWrap: {
        width: '100%',
        maxWidth: 440,
    },
    card: {
        padding: Spacing.xl,
        alignItems: 'center',
        ...Elevation.lifted,
    },
    iconCircle: {
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: Colors.successBg,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: Spacing.md + 2,
        borderWidth: 1,
        borderColor: 'rgba(35,83,39,0.16)',
    },
    eyebrow: {
        ...TypeScale.eyebrow,
        color: Colors.accentText,
        marginBottom: 4,
    },
    title: {
        ...TypeScale.pageTitle,
        color: Colors.textPrimary,
        marginBottom: Spacing.xs,
        textAlign: 'center',
    },
    subtitle: {
        ...TypeScale.body,
        color: Colors.textSecondary,
        textAlign: 'center',
    },
    highlight: {
        fontFamily: FontFamily.sansBold,
        color: Colors.primaryGreen,
    },
    divider: {
        height: 1,
        width: '100%',
        backgroundColor: Colors.borderDecorative,
        marginVertical: Spacing.lg,
    },
    featuresTitle: {
        ...TypeScale.eyebrow,
        color: Colors.primaryGreen,
        alignSelf: 'flex-start',
        marginBottom: Spacing.sm + 2,
    },
    featuresList: {
        alignSelf: 'stretch',
        gap: Spacing.sm + 2,
        marginBottom: Spacing.xl,
    },
    featureRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm + 2,
    },
    checkPill: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: Colors.successBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    featureItem: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 15,
        color: Colors.textPrimary,
    },
});
