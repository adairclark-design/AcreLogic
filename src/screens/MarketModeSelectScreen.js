/**
 * MarketModeSelectScreen.js
 * ═════════════════════════
 * Step 2 of 2 after choosing "Market Farmer" on RoleSelectScreen.
 * Two cards mirroring RoleSelectScreen's visual aesthetic:
 *   - Revenue Goal Planner -> RevenuePlanner (minimal reverse-engineered planting plan)
 *   - Full Farm Designer   -> FarmPlanList   (satellite blocks, beds, successions, harvests)
 */
import React, { useEffect, useRef } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity,
    Animated, Image as RNImage, ScrollView, Platform, StatusBar, useWindowDimensions,
} from 'react-native';
import { LinearGradient } from '../components/LinearGradient';
import { Colors, Typography, Spacing, Radius, Shadows } from '../theme';
import HomeLogoButton from '../components/HomeLogoButton';

function ModeCard({ icon, title, subtitle, badge, badgeColor, onPress, delay, accent, cardWidth }) {
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim = useRef(new Animated.Value(0.88)).current;
    const pressScale = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 420, delay, useNativeDriver: true }),
            Animated.spring(scaleAnim, { toValue: 1, tension: 55, friction: 9, delay, useNativeDriver: true }),
        ]).start();
    }, []);

    const handlePressIn = () => Animated.spring(pressScale, { toValue: 0.95, useNativeDriver: true }).start();
    const handlePressOut = () => Animated.spring(pressScale, { toValue: 1, friction: 4, useNativeDriver: true }).start();

    return (
        <Animated.View style={{
            opacity: fadeAnim,
            transform: [{ scale: Animated.multiply(scaleAnim, pressScale) }],
        }}>
            <TouchableOpacity
                style={[styles.card, { width: cardWidth, borderColor: accent + '44' }, Shadows.card]}
                onPress={onPress}
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                activeOpacity={1}
            >
                {badge ? (
                    <View style={[styles.badge, { backgroundColor: badgeColor }]}>
                        <Text style={styles.badgeText}>{badge}</Text>
                    </View>
                ) : null}

                <View style={[styles.cardStrip, { backgroundColor: accent }]} />

                <View style={styles.cardIconWrap}>
                    <Text style={styles.cardIcon}>{icon}</Text>
                </View>

                <View style={styles.cardBody}>
                    <Text style={[styles.cardTitle, { color: accent }]}>{title}</Text>
                    <Text style={styles.cardSubtitle}>{subtitle}</Text>
                </View>

                <View style={[styles.arrowPill, { backgroundColor: accent }]}>
                    <Text style={styles.arrowText}>›</Text>
                </View>
            </TouchableOpacity>
        </Animated.View>
    );
}

export default function MarketModeSelectScreen({ navigation }) {
    const { width } = useWindowDimensions();
    const cardWidth = Math.min((width - Spacing.lg * 2 - 14) / 2, 240);
    const headerFade = useRef(new Animated.Value(0)).current;
    const headerSlide = useRef(new Animated.Value(-24)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(headerFade, { toValue: 1, duration: 500, useNativeDriver: true }),
            Animated.spring(headerSlide, { toValue: 0, tension: 45, friction: 8, useNativeDriver: true }),
        ]).start();
    }, []);

    return (
        <View style={[styles.container, Platform.OS === 'web' && { height: '100vh', overflow: 'hidden' }]}>
            <RNImage
                source={require('../../assets/hero-garden-v3.png')}
                style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
                resizeMode="cover"
            />
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            <LinearGradient
                colors={['rgba(28,52,21,0.45)', 'rgba(15,35,10,0.75)']}
                style={StyleSheet.absoluteFillObject}
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
                style={{ flex: 1 }}
            >
                <View style={styles.heroBg}>
                    <View style={styles.headerRow}>
                        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
                            <Text style={styles.backArrow}>‹</Text>
                        </TouchableOpacity>
                        <HomeLogoButton navigation={navigation} />
                        <View style={{ width: 36 }} />
                    </View>

                    <Animated.View style={[styles.titleBlock, { opacity: headerFade, transform: [{ translateY: headerSlide }] }]}>
                        <Text style={styles.superLabel}>MARKET FARMER · STEP 2 OF 2</Text>
                        <Text style={styles.title}>How would you like to plan?</Text>
                        <Text style={styles.subtitle}>
                            Start from a season income target or map your full farm layout.
                        </Text>
                    </Animated.View>

                    <View style={styles.cardRow}>
                        <ModeCard
                            icon="🎯"
                            title="Revenue Goal Planner"
                            subtitle="Enter a revenue target, pick ~7 focus crops, and get plant counts, spacing & planting dates."
                            badge="NEW"
                            badgeColor="#2E7D32"
                            accent={Colors.primaryGreen}
                            cardWidth={cardWidth}
                            delay={80}
                            onPress={() => navigation.navigate('RevenuePlanner')}
                        />
                        <ModeCard
                            icon="🗺️"
                            title="Full Farm Designer"
                            subtitle="Map blocks on satellite imagery, build bed successions & track harvests."
                            badge="PRO"
                            badgeColor={Colors.burntOrange}
                            accent={Colors.burntOrange ?? '#BF360C'}
                            cardWidth={cardWidth}
                            delay={160}
                            onPress={() => navigation.navigate('FarmPlanList')}
                        />
                    </View>
                </View>

                <Text style={styles.footerNote}>
                    Switch between Revenue Goal and Full Farm Designer anytime
                </Text>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.primaryGreen, ...Platform.select({ web: { height: '100dvh' } }) },
    scrollContent: { flexGrow: 1, paddingBottom: 40 },
    heroBg: { width: '100%', paddingBottom: Spacing.xl },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 56,
        paddingHorizontal: Spacing.lg,
        marginBottom: 60,
    },
    backBtn: { padding: 4, width: 36 },
    backArrow: { fontSize: 30, color: Colors.cream, lineHeight: 32 },
    titleBlock: { alignItems: 'center', marginBottom: Spacing.xl, paddingHorizontal: Spacing.sm },
    superLabel: {
        fontSize: Typography.xs,
        fontWeight: '800',
        color: Colors.warmTan ?? '#D4B896',
        letterSpacing: 2.5,
        marginBottom: 6,
        textTransform: 'uppercase',
    },
    title: {
        fontSize: 28,
        fontWeight: '900',
        color: Colors.cream,
        textAlign: 'center',
        lineHeight: 34,
        marginBottom: 10,
    },
    subtitle: {
        fontSize: Typography.sm,
        color: 'rgba(245,245,220,0.78)',
        textAlign: 'center',
        lineHeight: 20,
        maxWidth: 420,
    },
    cardRow: {
        flexDirection: 'row',
        gap: 14,
        justifyContent: 'center',
        marginBottom: Spacing.xl,
        paddingHorizontal: Spacing.md,
    },
    card: {
        backgroundColor: 'rgba(250,248,242,0.97)',
        borderRadius: 18,
        borderWidth: 2,
        overflow: 'hidden',
        alignItems: 'center',
        paddingBottom: Spacing.md,
    },
    cardStrip: { width: '100%', height: 5 },
    badge: {
        position: 'absolute',
        top: 10,
        right: 10,
        paddingVertical: 3,
        paddingHorizontal: 9,
        borderRadius: Radius.full,
        zIndex: 2,
    },
    badgeText: { fontSize: 8, fontWeight: '900', color: '#fff', letterSpacing: 0.8 },
    cardIconWrap: {
        marginTop: 16,
        marginBottom: 10,
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: 'rgba(45,79,30,0.08)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    cardIcon: { fontSize: 34 },
    cardBody: {
        paddingHorizontal: 12,
        gap: 5,
        alignItems: 'center',
        flex: 1,
        marginBottom: 14,
    },
    cardTitle: {
        fontSize: Typography.md,
        fontWeight: '900',
        textAlign: 'center',
        letterSpacing: 0.2,
    },
    cardSubtitle: {
        fontSize: 11,
        color: Colors.mutedText,
        textAlign: 'center',
        lineHeight: 15,
    },
    arrowPill: { paddingVertical: 6, paddingHorizontal: 22, borderRadius: Radius.full },
    arrowText: { color: '#fff', fontSize: 18, fontWeight: '800', lineHeight: 20, textAlign: 'center' },
    footerNote: {
        textAlign: 'center',
        fontSize: 11,
        color: 'rgba(245,245,220,0.58)',
        letterSpacing: 0.5,
    },
});
