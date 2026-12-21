/**
 * MarketModeSelectScreen.js
 * Step 2 of 2 after choosing "Market Farmer" on RoleSelectScreen.
 */
import React, { useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Animated,
    Image as RNImage,
    ScrollView,
    Platform,
    StatusBar,
    useWindowDimensions,
} from 'react-native';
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
import { BotanicalIcon, StepProgressRail } from '../components/ui';

function ModeCard({ icon, title, subtitle, badge, badgeBg, accent, onPress, stacked }) {
    const reducedMotion = useReducedMotion();
    const pressScale = useRef(new Animated.Value(1)).current;

    const handlePressIn = () =>
        animateTiming(pressScale, { toValue: 0.985, duration: DURATION.press }, reducedMotion);
    const handlePressOut = () =>
        animateTiming(pressScale, { toValue: 1, duration: DURATION.press }, reducedMotion);

    return (
        <Animated.View
            style={[
                stacked ? styles.cardWrapStacked : styles.cardWrapSide,
                { transform: [{ scale: pressScale }] },
            ]}
        >
            <TouchableOpacity
                style={[styles.card, { borderTopColor: accent }]}
                onPress={onPress}
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                activeOpacity={0.92}
                accessibilityRole="button"
                accessibilityLabel={title}
            >
                {badge ? (
                    <View style={[styles.badge, { backgroundColor: badgeBg }]}>
                        <Text style={styles.badgeText}>{badge}</Text>
                    </View>
                ) : null}

                <View style={[styles.cardIconWrap, { backgroundColor: accent + '16' }]}>
                    <BotanicalIcon name={icon} size={26} color={accent} />
                </View>

                <View style={styles.cardBody}>
                    <Text style={[styles.cardTitle, { color: accent }]}>{title}</Text>
                    <Text style={styles.cardSubtitle}>{subtitle}</Text>
                </View>

                <View style={[styles.arrowPill, { backgroundColor: accent }]}>
                    <Text style={styles.arrowPillLabel}>Open</Text>
                    <BotanicalIcon name="arrow-right" size={14} color={Colors.cream} />
                </View>
            </TouchableOpacity>
        </Animated.View>
    );
}

export default function MarketModeSelectScreen({ navigation }) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const stacked = width < 580;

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

    return (
        <View style={styles.container}>
            <RNImage
                source={require('../../assets/hero-garden-v3.png')}
                style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
                resizeMode="cover"
            />
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            <LinearGradient
                colors={['rgba(20,38,14,0.7)', 'rgba(15,32,10,0.9)']}
                style={StyleSheet.absoluteFillObject}
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                    styles.scrollContent,
                    {
                        paddingTop: Math.max(24, insets.top + 12),
                        paddingBottom: Math.max(36, insets.bottom + 24),
                    },
                ]}
                style={{ flex: 1 }}
            >
                <View style={styles.inner}>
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

                    <View style={styles.railPill}>
                        <StepProgressRail steps={['Choose Path', 'Planning Mode']} currentStep={1} />
                    </View>

                    <Animated.View
                        style={[
                            styles.titleBlock,
                            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
                        ]}
                    >
                        <Text style={styles.superLabel}>MARKET FARMER · STEP 2 OF 2</Text>
                        <Text style={[stacked ? TypeScale.pageTitleMobile : TypeScale.pageTitle, styles.title]}>
                            How would you like to plan?
                        </Text>
                        <Text style={styles.subtitle}>
                            Start from a season income target or map your full farm layout.
                        </Text>
                    </Animated.View>

                    <View style={[styles.cardRow, stacked && styles.cardRowStacked]}>
                        <ModeCard
                            icon="target"
                            title="Revenue Goal Planner"
                            subtitle="Enter a revenue target, pick ~7 focus crops, and get plant counts, spacing & planting dates."
                            badge="NEW"
                            badgeBg={Colors.primaryGreen}
                            accent={Colors.primaryGreen}
                            stacked={stacked}
                            onPress={() => navigation.navigate('RevenuePlanner')}
                        />
                        <ModeCard
                            icon="map"
                            title="Full Farm Designer"
                            subtitle="Map blocks on satellite imagery, build bed successions & track harvests."
                            badge="PRO"
                            badgeBg={Colors.accentBg}
                            accent={Colors.accentText}
                            stacked={stacked}
                            onPress={() => navigation.navigate('FarmPlanList')}
                        />
                    </View>

                    <Text style={styles.footerNote}>
                        Switch between Revenue Goal and Full Farm Designer anytime
                    </Text>
                </View>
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
    scrollContent: {
        flexGrow: 1,
        alignItems: 'center',
        paddingHorizontal: Spacing.lg,
    },
    inner: {
        width: '100%',
        maxWidth: 680,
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
    railPill: {
        backgroundColor: 'rgba(253,251,247,0.95)',
        borderRadius: Radius.md,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm + 2,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    titleBlock: {
        alignItems: 'center',
        gap: Spacing.xs + 2,
        marginTop: Spacing.sm,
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
        color: Colors.textInverseMuted,
        textAlign: 'center',
        maxWidth: 460,
    },
    cardRow: {
        flexDirection: 'row',
        gap: Spacing.md,
        justifyContent: 'center',
        alignItems: 'stretch',
    },
    cardRowStacked: {
        flexDirection: 'column',
    },
    cardWrapSide: {
        flex: 1,
    },
    cardWrapStacked: {
        width: '100%',
    },
    card: {
        flex: 1,
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        borderTopWidth: 4,
        padding: Spacing.lg,
        alignItems: 'center',
        gap: Spacing.md,
        ...Elevation.lifted,
    },
    badge: {
        position: 'absolute',
        top: 14,
        right: 14,
        paddingVertical: 3,
        paddingHorizontal: 9,
        borderRadius: Radius.full,
    },
    badgeText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        color: Colors.textInverse,
        letterSpacing: 0.8,
    },
    cardIconWrap: {
        width: 58,
        height: 58,
        borderRadius: 29,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: Spacing.xs,
    },
    cardBody: {
        gap: 6,
        alignItems: 'center',
        flex: 1,
    },
    cardTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 20,
        textAlign: 'center',
    },
    cardSubtitle: {
        ...TypeScale.body,
        fontSize: 14,
        lineHeight: 20,
        color: Colors.textSecondary,
        textAlign: 'center',
    },
    arrowPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 9,
        paddingHorizontal: 20,
        borderRadius: Radius.full,
    },
    arrowPillLabel: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13.5,
        color: Colors.cream,
    },
    footerNote: {
        ...TypeScale.meta,
        textAlign: 'center',
        color: 'rgba(245,245,220,0.78)',
        marginTop: Spacing.xs,
    },
});
