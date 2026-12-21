import React, { useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Animated,
    Image as RNImage,
    StatusBar,
    Platform,
    ScrollView,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from '../components/LinearGradient';
import {
    Colors,
    DURATION,
    FontFamily,
    Radius,
    Spacing,
    TypeScale,
    animateTiming,
    useReducedMotion,
} from '../theme';
import { ActionButton } from '../components/ui';

// ─── Hero Logo Component ────────────────────────────────────────────────────
const AcreLogicLogo = () => (
    <View style={styles.logoContainer}>
        <View style={styles.logoIconRow}>
            <View style={styles.leafLeft} />
            <View style={styles.leafStem} />
            <View style={styles.leafRight} />
        </View>
        <View style={styles.logoTextRow}>
            <Text style={styles.logoAcre}>ACRE</Text>
            <Text style={styles.logoLogic}>LOGIC</Text>
        </View>
    </View>
);

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function HeroScreen({ navigation }) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const isNarrow = width < 520;

    const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 16)).current;

    useEffect(() => {
        if (reducedMotion) {
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
            return;
        }
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, false);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.hero }, false);
    }, [reducedMotion, fadeAnim, slideAnim]);

    const handleStartNewPlan = () => {
        navigation.navigate('RoleSelector');
    };

    const handleLogIn = () => {
        navigation.navigate('RoleSelector');
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            <RNImage
                source={require('../../assets/hero-garden-v3.png')}
                style={styles.bg}
                resizeMode="cover"
            />

            <LinearGradient
                colors={['rgba(18,34,11,0.84)', 'rgba(18,34,11,0.0)']}
                style={styles.vignetteTop}
            />
            <LinearGradient
                colors={['rgba(16,30,10,0.0)', 'rgba(16,30,10,0.72)', 'rgba(16,30,10,0.92)']}
                locations={[0, 0.45, 1]}
                style={styles.vignetteBottom}
            />

            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.content,
                    {
                        paddingTop: Math.max(24, insets.top + 16),
                        paddingBottom: Math.max(32, insets.bottom + 20),
                        paddingLeft: Math.max(Spacing.lg, insets.left),
                        paddingRight: Math.max(Spacing.lg, insets.right),
                    },
                ]}
                showsVerticalScrollIndicator={false}
            >
                <Animated.View
                    style={[
                        styles.contentInner,
                        {
                            opacity: fadeAnim,
                            transform: [{ translateY: slideAnim }],
                        },
                    ]}
                >
                    {/* Brand Mark */}
                    <View style={styles.logoArea}>
                        <AcreLogicLogo />
                    </View>

                    {/* Editorial Headline & CTA */}
                    <View style={styles.bottomBlock}>
                        <View style={styles.headlineBlock}>
                            <Text style={styles.eyebrow}>BOTANICAL FARM &amp; GARDEN PLANNING</Text>
                            <Text style={[styles.headline, isNarrow && styles.headlineNarrow]}>
                                Plan every bed, crop, and season with clarity.
                            </Text>
                            <Text style={styles.subtitle}>
                                From backyard raised beds to revenue-driven market farms — climate-aware schedules, spacing, and layouts grounded in real agronomy.
                            </Text>
                        </View>

                        <View style={styles.ctaStack}>
                            <ActionButton
                                label="Start New Plan"
                                variant="primary"
                                iconRight="arrow-right"
                                onPress={handleStartNewPlan}
                                fullWidth
                                style={styles.primaryCta}
                            />
                            <TouchableOpacity
                                style={styles.loginBtn}
                                onPress={handleLogIn}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel="Log in to existing plan"
                            >
                                <Text style={styles.loginBtnText}>Log In</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Animated.View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.deepForest,
        ...Platform.select({ web: { height: '100dvh' } }),
    },
    bg: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        width: '100%',
        height: '100%',
    },
    vignetteTop: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: '34%',
        zIndex: 1,
    },
    vignetteBottom: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '66%',
        zIndex: 1,
    },
    scroll: {
        flex: 1,
        zIndex: 2,
    },
    content: {
        flexGrow: 1,
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    contentInner: {
        flexGrow: 1,
        width: '100%',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: Spacing.lg,
    },

    // ── Logo ──────────────────────────────────────────────────────────────────
    logoArea: {
        alignItems: 'center',
        marginTop: Spacing.sm,
    },
    logoContainer: { alignItems: 'center' },
    logoIconRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 6, gap: 3 },
    leafLeft: {
        width: 18,
        height: 26,
        borderRadius: 18,
        backgroundColor: Colors.warmTan,
        transform: [{ rotate: '-20deg' }],
    },
    leafStem: {
        width: 4,
        height: 30,
        backgroundColor: Colors.cream,
        borderRadius: 4,
        marginBottom: -4,
    },
    leafRight: {
        width: 18,
        height: 26,
        borderRadius: 18,
        backgroundColor: Colors.primaryGreen,
        borderWidth: 2,
        borderColor: Colors.warmTan,
        transform: [{ rotate: '20deg' }],
    },
    logoTextRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    logoAcre: {
        fontFamily: FontFamily.sansBold,
        fontSize: 22,
        color: Colors.warmTan,
        letterSpacing: 4,
    },
    logoLogic: {
        fontFamily: FontFamily.sansBold,
        fontSize: 22,
        color: Colors.cream,
        letterSpacing: 4,
    },

    // ── Lower Editorial Block ─────────────────────────────────────────────────
    bottomBlock: {
        width: '100%',
        maxWidth: 640,
        alignItems: 'center',
        gap: Spacing.lg,
    },
    headlineBlock: {
        alignItems: 'center',
        gap: Spacing.sm + 2,
    },
    eyebrow: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
        textAlign: 'center',
    },
    headline: {
        fontFamily: FontFamily.display,
        fontSize: 48,
        lineHeight: 54,
        letterSpacing: -0.8,
        color: Colors.cream,
        textAlign: 'center',
    },
    headlineNarrow: {
        fontSize: 34,
        lineHeight: 40,
        letterSpacing: -0.5,
    },
    subtitle: {
        ...TypeScale.body,
        color: Colors.textInverseMuted,
        textAlign: 'center',
        maxWidth: 520,
    },

    // ── CTA Stack ────────────────────────────────────────────────────────────
    ctaStack: {
        alignItems: 'center',
        gap: Spacing.sm + 4,
        width: '100%',
        maxWidth: 400,
    },
    primaryCta: {
        minHeight: 50,
        borderColor: 'rgba(245,245,220,0.28)',
    },
    loginBtn: {
        minHeight: 48,
        width: '100%',
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: 'rgba(245,245,220,0.45)',
        backgroundColor: 'rgba(26,46,15,0.48)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: Spacing.lg,
    },
    loginBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 15,
        color: Colors.cream,
        letterSpacing: 0.4,
    },
});
