/**
 * PricingScreen.js
 * ═════════════════
 * Full-screen pricing comparison: Free · Basic · Premium
 * with a Monthly / Season Pass billing toggle.
 *
 * Season Pass: one-time $49.99 payment for 12 months of Premium access.
 * Designed for seasonal gardeners who only need 6 months/year and don't
 * want a recurring monthly subscription.
 */
import React, { useRef, useEffect, useState, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet, TouchableOpacity,
    ScrollView, Animated, Platform,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation, Layout,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, SurfaceCard } from '../components/ui';
import { BETA_MODE } from '../services/tierLimits';
import HomeLogoButton from '../components/HomeLogoButton';

// ─── Billing placeholder (Stripe Checkout Sessions require server verification) ─
// Test Payment Links and client-side `acrelogic_pending_tier` grants have been
// removed to prevent unverified tier spoofing. Paid checkout stays disabled
// until server-verified Checkout Sessions + webhook entitlement lookup ship.
function handleCheckoutUnavailable() {
    // Intentionally disabled during free beta / prior to verified Stripe backend.
}

// Pricing constants — single source of truth for display
const SEASON_PASS_PRICE = 49.99;
const PREMIUM_MONTHLY   = 9.99;
const MONTHLY_EQUIV     = (SEASON_PASS_PRICE / 12).toFixed(2); // ~$4.17/mo
const MONTHLY_SAVINGS   = ((PREMIUM_MONTHLY * 12) - SEASON_PASS_PRICE).toFixed(2);

// ─── Feature rows ──────────────────────────────────────────────────────────────
const FEATURES = [
    { label: 'Family size',              free: 'Up to 4',      basic: 'Up to 10',   premium: 'Unlimited' },
    { label: 'Crops per plan',           free: 'Up to 10',     basic: 'Up to 25',   premium: 'Unlimited' },
    { label: 'Garden space',             free: '1/10 acre max', basic: '¼ acre max', premium: 'Unlimited' },
    { label: 'Planting quantities',      free: 'check',          basic: 'check',      premium: 'check' },
    { label: 'Soil volume calculator',   free: 'check',          basic: 'check',      premium: 'check' },
    { label: 'PDF / print export',       free: 'check',          basic: 'check',      premium: 'check' },
    { label: 'Succession scheduling',    free: 'lock',           basic: 'lock',       premium: 'check' },
    { label: 'AI bed layout',            free: 'lock',           basic: 'lock',       premium: 'check' },
    { label: 'Satellite mapping',        free: 'lock',           basic: 'lock',       premium: 'check' },
    { label: 'Revenue & yield tracking', free: 'lock',           basic: 'lock',       premium: 'check' },
    { label: 'Unlimited acreage',        free: 'lock',           basic: 'lock',       premium: 'check' },
    { label: 'Full Farm Designer',       free: 'lock',           basic: 'lock',       premium: 'check' },
];

// ─── Billing toggle ────────────────────────────────────────────────────────────
function BillingToggle({ mode, onChange }) {
    const { width } = useWindowDimensions();
    const reducedMotion = useReducedMotion();
    const tabWidth = width < 360 ? 124 : 144;
    const slideAnim = useRef(new Animated.Value(mode === 'monthly' ? 2 : tabWidth + 2)).current;

    useEffect(() => {
        animateTiming(
            slideAnim,
            { toValue: mode === 'monthly' ? 2 : tabWidth + 2, duration: DURATION.select },
            reducedMotion
        );
    }, [mode, reducedMotion, slideAnim, tabWidth]);

    return (
        <View style={toggle.wrap} accessibilityRole="tablist">
            <Animated.View style={[toggle.pill, { width: tabWidth, transform: [{ translateX: slideAnim }] }]} />

            <TouchableOpacity
                style={[toggle.tab, { width: tabWidth }]}
                onPress={() => onChange('monthly')}
                activeOpacity={0.85}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'monthly' }}
            >
                <Text style={[toggle.tabText, mode === 'monthly' && toggle.tabTextActive]} numberOfLines={1}>
                    Monthly
                </Text>
            </TouchableOpacity>
            <TouchableOpacity
                style={[toggle.tab, { width: tabWidth }]}
                onPress={() => onChange('season')}
                activeOpacity={0.85}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'season' }}
            >
                <View style={toggle.tabInner}>
                    <BotanicalIcon
                        name="tag"
                        size={12}
                        color={mode === 'season' ? Colors.primaryGreen : Colors.textInverseMuted}
                    />
                    <Text style={[toggle.tabText, mode === 'season' && toggle.tabTextActive]} numberOfLines={1}>
                        Season Pass
                    </Text>
                </View>
            </TouchableOpacity>
        </View>
    );
}

const toggle = StyleSheet.create({
    wrap: {
        flexDirection: 'row',
        alignSelf: 'center',
        backgroundColor: 'rgba(24,42,17,0.55)',
        borderRadius: Radius.full,
        padding: 2,
        position: 'relative',
        marginTop: Spacing.md,
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.18)',
    },
    pill: {
        position: 'absolute',
        top: 2,
        left: 0,
        width: 144,
        height: 38,
        borderRadius: Radius.full,
        backgroundColor: Colors.surface,
    },
    tab: {
        width: 144,
        height: 38,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Radius.full,
    },
    tabInner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    tabText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.textInverseMuted,
    },
    tabTextActive: {
        color: Colors.primaryGreen,
        fontFamily: FontFamily.sansBold,
    },
});

// ─── Season Pass savings callout ───────────────────────────────────────────────
function SavingsCallout() {
    return (
        <View style={styles.savingsCallout}>
            <BotanicalIcon name="info" size={14} color={Colors.accentText} style={{ marginTop: 2 }} />
            <Text style={styles.savingsText}>
                <Text style={styles.savingsBold}>Save ${MONTHLY_SAVINGS}</Text>
                {' '}vs. 12 months of Premium · No auto-renew · Full year access
            </Text>
        </View>
    );
}

// ─── Desktop: tier card ────────────────────────────────────────────────────────
function TierCard({ tier, delay, billingMode }) {
    const reducedMotion = useReducedMotion();
    const fadeAnim  = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 14)).current;

    useEffect(() => {
        if (reducedMotion) {
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
            return;
        }
        animateTiming(fadeAnim,  { toValue: 1, duration: DURATION.hero, delay }, reducedMotion);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.hero, delay }, reducedMotion);
    }, [delay, fadeAnim, slideAnim, reducedMotion]);

    const isSeasonMode = billingMode === 'season';
    const isPremium = tier.key === 'premium';
    const isBasic = tier.key === 'basic';

    let displayPrice = tier.price;
    let displayPriceSub = tier.priceSub;
    let displayCta = tier.cta;
    let displayOnPress = tier.onPress;
    let displayDisabled = tier.ctaDisabled;
    let badge = tier.highlight ? 'MOST POPULAR' : null;
    let extraNote = null;
    let dimmed = false;

    if (isSeasonMode) {
        if (isPremium) {
            displayPrice = `$${SEASON_PASS_PRICE.toFixed(2)}`;
            displayPriceSub = `one-time · full year · (~$${MONTHLY_EQUIV}/mo)`;
            displayCta = BETA_MODE ? 'Free During Beta' : 'Coming Soon';
            displayOnPress = BETA_MODE ? null : handleCheckoutUnavailable;
            displayDisabled = true;
            badge = 'BEST VALUE';
            extraNote = <SavingsCallout />;
        } else if (isBasic) {
            displayCta = 'Monthly only';
            displayDisabled = true;
            dimmed = true;
        }
    }

    return (
        <Animated.View style={[
            styles.tierCardOuter,
            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
        ]}>
            <SurfaceCard
                variant={tier.highlight ? 'selected' : 'surface'}
                style={[
                    styles.tierCard,
                    tier.highlight && styles.tierCardHighlight,
                    dimmed && styles.tierCardDimmed,
                ]}
            >
                {badge ? (
                    <View style={styles.popularBadge}>
                        <Text style={styles.popularBadgeText}>{badge}</Text>
                    </View>
                ) : null}

                <View style={styles.tierNameRow}>
                    {isPremium && isSeasonMode ? (
                        <BotanicalIcon name="tag" size={16} color={Colors.primaryGreen} />
                    ) : null}
                    <Text style={[styles.tierName, tier.highlight && styles.tierNameHL]}>
                        {isPremium && isSeasonMode ? 'Season Pass' : tier.name}
                    </Text>
                </View>

                {displayPrice ? (
                    <View style={styles.priceRow}>
                        <Text style={[styles.priceAmount, tier.highlight && styles.priceAmountHL]}>
                            {displayPrice}
                        </Text>
                        <Text style={styles.priceSub}>{displayPriceSub}</Text>
                    </View>
                ) : (
                    <Text style={styles.priceFreeLbl}>{displayPriceSub}</Text>
                )}

                <Text style={styles.tierTagline}>
                    {isPremium && isSeasonMode
                        ? 'All Premium features. Pay once, grow all season.'
                        : isBasic && isSeasonMode
                            ? 'Season Pass not available on Basic.'
                            : tier.tagline}
                </Text>

                {extraNote}

                <View style={{ flex: 1 }} />

                <TouchableOpacity
                    style={[
                        styles.tierCta,
                        tier.highlight && !dimmed ? styles.tierCtaHighlight : styles.tierCtaDefault,
                        displayDisabled && styles.tierCtaDisabled,
                    ]}
                    onPress={displayOnPress ?? undefined}
                    disabled={displayDisabled}
                    activeOpacity={displayDisabled ? 1 : 0.85}
                >
                    <Text style={[
                        styles.tierCtaText,
                        tier.highlight && !dimmed ? styles.tierCtaTextHL : null,
                        displayDisabled && styles.tierCtaTextDisabled,
                    ]}>
                        {displayCta}
                    </Text>
                </TouchableOpacity>
            </SurfaceCard>
        </Animated.View>
    );
}

// ─── Mobile: compact tier card ─────────────────────────────────────────────────
function MobileTierCard({ tier, billingMode }) {
    const isSeasonMode = billingMode === 'season';
    const isPremium = tier.key === 'premium';
    const isBasic = tier.key === 'basic';

    let displayPrice = tier.price;
    let displayPriceSub = '/mo';
    let displayCta = tier.cta;
    let displayOnPress = tier.onPress;
    let displayDisabled = tier.ctaDisabled;
    let badge = tier.highlight ? 'MOST POPULAR' : null;
    let dimmed = false;

    if (isSeasonMode) {
        if (isPremium) {
            displayPrice = `$${SEASON_PASS_PRICE.toFixed(2)}`;
            displayPriceSub = ' one-time';
            displayCta = BETA_MODE ? 'Free During Beta' : 'Coming Soon';
            displayOnPress = BETA_MODE ? null : handleCheckoutUnavailable;
            displayDisabled = true;
            badge = 'BEST VALUE';
        } else if (isBasic) {
            displayCta = 'Monthly only';
            displayDisabled = true;
            dimmed = true;
        }
    }

    return (
        <SurfaceCard
            variant={tier.highlight ? 'selected' : 'surface'}
            padded={false}
            style={[
                styles.mobileTierCard,
                tier.highlight && styles.mobileTierCardHL,
                dimmed && styles.tierCardDimmed,
            ]}
        >
            <View style={styles.mobileTierLeft}>
                {badge ? (
                    <View style={styles.mobileBadge}>
                        <Text style={styles.popularBadgeText}>{badge}</Text>
                    </View>
                ) : null}
                <View style={styles.tierNameRow}>
                    {isPremium && isSeasonMode ? (
                        <BotanicalIcon name="tag" size={14} color={Colors.primaryGreen} />
                    ) : null}
                    <Text style={[styles.tierName, tier.highlight && styles.tierNameHL, { fontSize: 16 }]}>
                        {isPremium && isSeasonMode ? 'Season Pass' : tier.name}
                    </Text>
                </View>
                {displayPrice ? (
                    <Text style={[styles.priceAmount, tier.highlight && styles.priceAmountHL, { fontSize: 22 }]}>
                        {displayPrice}<Text style={styles.priceSub}>{displayPriceSub}</Text>
                    </Text>
                ) : (
                    <Text style={styles.priceFreeLbl}>{tier.priceSub}</Text>
                )}
                {isPremium && isSeasonMode ? (
                    <Text style={styles.mobileSeasonNote}>
                        Save ${MONTHLY_SAVINGS} vs. 12 months monthly · No auto-renew
                    </Text>
                ) : null}
            </View>
            <TouchableOpacity
                style={[
                    styles.tierCta,
                    styles.mobileTierCta,
                    tier.highlight && !dimmed ? styles.tierCtaHighlight : styles.tierCtaDefault,
                    displayDisabled && styles.tierCtaDisabled,
                ]}
                onPress={displayOnPress ?? undefined}
                disabled={displayDisabled}
                activeOpacity={displayDisabled ? 1 : 0.85}
            >
                <Text style={[
                    styles.tierCtaText,
                    tier.highlight && !dimmed ? styles.tierCtaTextHL : null,
                    displayDisabled && styles.tierCtaTextDisabled,
                    { fontSize: 12 },
                ]}>
                    {displayCta}
                </Text>
            </TouchableOpacity>
        </SurfaceCard>
    );
}

// ─── Feature row ───────────────────────────────────────────────────────────────
function FeatureRow({ feature, isDesktop, index }) {
    const cell = (val) => {
        if (val === 'check') {
            return (
                <View style={styles.featureCellWrap}>
                    <BotanicalIcon name="check" size={16} color={Colors.successText} accessibilityLabel="Included" />
                </View>
            );
        }
        if (val === 'lock') {
            return (
                <View style={styles.featureCellWrap}>
                    <BotanicalIcon name="lock" size={14} color={Colors.textSecondary} accessibilityLabel="Not included" />
                </View>
            );
        }
        return (
            <Text style={[
                styles.featureCell,
                isDesktop ? styles.featureCellDesktop : styles.featureCellMobile,
            ]}>
                {val}
            </Text>
        );
    };

    return (
        <View style={[styles.featureRow, isDesktop && styles.featureRowDesktop, index % 2 === 1 && styles.featureRowAlt]}>
            <Text style={[styles.featureLabel, isDesktop && styles.featureLabelDesktop]}>{feature.label}</Text>
            {cell(feature.free)}
            {cell(feature.basic)}
            {cell(feature.premium)}
        </View>
    );
}

// ─── Tier definitions ──────────────────────────────────────────────────────────
const TIERS = [
    {
        key: 'free',
        name: 'Free',
        price: null,
        priceSub: 'Always free',
        tagline: 'Get started with no commitment.',
        highlight: false,
        cta: "You're on this plan",
        ctaDisabled: true,
        onPress: null,
    },
    {
        key: 'basic',
        name: 'Basic',
        price: '$3.99',
        priceSub: 'per month',
        tagline: 'Perfect for serious home gardeners.',
        highlight: false,
        cta: BETA_MODE ? 'Free During Beta' : 'Coming Soon',
        ctaDisabled: true,
        onPress: BETA_MODE ? null : handleCheckoutUnavailable,
    },
    {
        key: 'premium',
        name: 'Premium',
        price: '$9.99',
        priceSub: 'per month',
        tagline: 'Everything for market farmers.',
        highlight: true,
        cta: BETA_MODE ? 'Free During Beta' : 'Coming Soon',
        ctaDisabled: true,
        onPress: BETA_MODE ? null : handleCheckoutUnavailable,
    },
];

// ─── Main Screen ───────────────────────────────────────────────────────────────
export default function PricingScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const { width } = useWindowDimensions();
    const isDesktop = width >= 900;

    const [billingMode, setBillingMode] = useState('monthly'); // 'monthly' | 'season'

    const headerFade  = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const headerSlide = useRef(new Animated.Value(reducedMotion ? 0 : -12)).current;

    useEffect(() => {
        if (reducedMotion) {
            headerFade.setValue(1);
            headerSlide.setValue(0);
            return;
        }
        animateTiming(headerFade,  { toValue: 1, duration: DURATION.hero }, reducedMotion);
        animateTiming(headerSlide, { toValue: 0, duration: DURATION.hero }, reducedMotion);
    }, [headerFade, headerSlide, reducedMotion]);

    // ─── Stripe return guard ────────────────────────────────────────────────────
    useFocusEffect(useCallback(() => {
        if (typeof localStorage === 'undefined') return;
        try {
            const pending = localStorage.getItem('acrelogic_pending_tier');
            if (pending === 'basic' || pending === 'premium') {
                navigation.replace('Success');
            }
        } catch {}
    }, [navigation]));

    return (
        <View style={styles.container}>
            {/* ── Header ── */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) + Spacing.sm }]}>
                <View style={styles.headerInner}>
                    <View style={styles.navRow}>
                        <TouchableOpacity
                            style={styles.backBtn}
                            onPress={() => navigation.goBack()}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Go back"
                        >
                            <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                        </TouchableOpacity>
                        <HomeLogoButton navigation={navigation} />
                        <View style={{ width: 44 }} />
                    </View>
                    <Animated.View style={[styles.headerContent, { opacity: headerFade, transform: [{ translateY: headerSlide }] }]}>
                        <Text style={styles.superLabel}>ACRELOGIC</Text>
                        <Text style={styles.headerTitle}>Choose Your Plan</Text>
                        <Text style={styles.headerSub}>Start free. Upgrade whenever your garden grows.</Text>
                        <BillingToggle mode={billingMode} onChange={setBillingMode} />
                    </Animated.View>
                </View>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.scroll,
                    isDesktop && styles.scrollDesktop,
                    { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.xxl },
                ]}
                showsVerticalScrollIndicator={false}
                style={Platform.OS === 'web' ? { overflowY: 'auto' } : {}}
            >
                {/* Season Pass mode explanation */}
                {billingMode === 'season' && (
                    <View style={styles.seasonBanner}>
                        <BotanicalIcon name="tag" size={16} color={Colors.accentText} style={{ marginTop: 1 }} />
                        <Text style={styles.seasonBannerText}>
                            <Text style={{ fontFamily: FontFamily.sansBold }}>Season Pass</Text> — pay once, use all year. Perfect if you only garden for part of the year.
                        </Text>
                    </View>
                )}

                {/* ── Tier cards ── */}
                {isDesktop ? (
                    <View style={styles.cardsRowDesktop}>
                        {TIERS.map((t, i) => (
                            <TierCard key={t.key} tier={t} delay={i * 70} billingMode={billingMode} />
                        ))}
                    </View>
                ) : (
                    <View style={styles.cardsColMobile}>
                        {TIERS.map((t) => (
                            <MobileTierCard key={t.key} tier={t} billingMode={billingMode} />
                        ))}
                    </View>
                )}

                {/* ── Feature comparison ── */}
                <SurfaceCard padded={false} style={styles.compareCard}>
                    <View style={styles.compareTitleWrap}>
                        <Text style={styles.compareTitle}>Full Feature Comparison</Text>
                    </View>
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.compareScrollContent}
                    >
                        <View style={styles.compareTableInner}>
                            <View style={[styles.featureRow, isDesktop && styles.featureRowDesktop, styles.featureHeaderRow]}>
                                <Text style={[styles.featureLabel, isDesktop && styles.featureLabelDesktop, styles.featureHeaderLabel]}>
                                    Feature
                                </Text>
                                {TIERS.map(t => (
                                    <Text key={t.key} style={[
                                        styles.featureCell,
                                        isDesktop ? styles.featureCellDesktop : styles.featureCellMobile,
                                        styles.featureHeaderCell,
                                    ]}>
                                        {t.key === 'premium' && billingMode === 'season' ? 'Season' : t.name}
                                    </Text>
                                ))}
                            </View>
                            {FEATURES.map((f, i) => (
                                <FeatureRow key={f.label} feature={f} isDesktop={isDesktop} index={i} />
                            ))}
                        </View>
                    </ScrollView>
                </SurfaceCard>

                {/* ── Fine print ── */}
                <View style={styles.finePrint}>
                    {BETA_MODE ? (
                        <SurfaceCard variant="selected" style={styles.betaBanner}>
                            <View style={styles.betaIconWrap}>
                                <BotanicalIcon name="award" size={20} color={Colors.primaryGreen} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.betaBannerTitle}>Beta Access — Everything is Free!</Text>
                                <Text style={styles.betaBannerBody}>
                                    All features are unlocked during the beta period. These are the real price points launching soon — your feedback on pricing and plans is greatly appreciated!
                                </Text>
                            </View>
                        </SurfaceCard>
                    ) : (
                        <>
                            <Text style={styles.finePrintText}>
                                {billingMode === 'season'
                                    ? 'Season Pass: one-time payment · no auto-renew · 12-month access · Secure checkout via Stripe'
                                    : 'Cancel anytime · No long-term contracts · Billed monthly\nSecure payment processing via Stripe'
                                }
                            </Text>
                            <View style={styles.stripeBadge}>
                                <BotanicalIcon name="shield" size={13} color={Colors.primaryGreen} />
                                <Text style={styles.stripeBadgeText}>Secured by Stripe</Text>
                            </View>
                        </>
                    )}
                </View>
            </ScrollView>
        </View>
    );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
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
        borderBottomColor: Colors.deepForest,
    },
    headerInner: {
        width: '100%',
        maxWidth: Layout.maxWidth,
        alignSelf: 'center',
    },
    navRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: Spacing.md,
    },
    backBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.22)',
    },
    headerContent: {
        alignItems: 'center',
        gap: 4,
    },
    superLabel: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
    },
    headerTitle: {
        ...TypeScale.pageTitle,
        color: Colors.cream,
        textAlign: 'center',
    },
    headerSub: {
        ...TypeScale.body,
        color: Colors.textInverseMuted,
        textAlign: 'center',
    },

    scroll: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
    },
    scrollDesktop: {
        maxWidth: 1040,
        alignSelf: 'center',
        width: '100%',
    },

    // Season banner
    seasonBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: Spacing.sm,
        backgroundColor: Colors.accentSoft,
        borderRadius: Radius.md,
        padding: Spacing.md,
        marginBottom: Spacing.lg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        borderLeftWidth: 3,
        borderLeftColor: Colors.accentBg,
    },
    seasonBannerText: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.accentText,
        lineHeight: 19,
    },

    // Savings callout (inside card)
    savingsCallout: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 6,
        backgroundColor: Colors.accentSoft,
        borderRadius: Radius.sm,
        padding: 10,
        marginTop: 4,
        borderWidth: 1,
        borderColor: 'rgba(153,64,0,0.16)',
    },
    savingsText: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.accentText,
        lineHeight: 17,
        flex: 1,
        fontVariant: ['tabular-nums'],
    },
    savingsBold: {
        fontFamily: FontFamily.sansBold,
        color: Colors.accentText,
    },

    // Desktop tier cards
    cardsRowDesktop: {
        flexDirection: 'row',
        gap: Spacing.md,
        marginBottom: Spacing.xl,
        alignItems: 'stretch',
    },
    tierCardOuter: {
        flex: 1,
    },
    tierCard: {
        flex: 1,
        padding: Spacing.lg,
        gap: Spacing.sm,
        position: 'relative',
    },
    tierCardHighlight: {
        borderColor: Colors.primaryGreen,
        borderWidth: 1.5,
    },
    tierCardDimmed: {
        opacity: 0.65,
    },

    popularBadge: {
        position: 'absolute',
        top: -12,
        right: 16,
        backgroundColor: Colors.accentBg,
        paddingVertical: 4,
        paddingHorizontal: 10,
        borderRadius: Radius.full,
        ...Elevation.subtle,
    },
    mobileBadge: {
        alignSelf: 'flex-start',
        backgroundColor: Colors.accentBg,
        paddingVertical: 3,
        paddingHorizontal: 9,
        borderRadius: Radius.full,
        marginBottom: 4,
    },
    popularBadgeText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 9,
        color: Colors.textInverse,
        letterSpacing: 1,
    },

    tierNameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    tierName: {
        fontFamily: FontFamily.sansBold,
        fontSize: 18,
        color: Colors.textSecondary,
    },
    tierNameHL: {
        color: Colors.primaryGreen,
    },

    priceRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 6,
        flexWrap: 'wrap',
    },
    priceAmount: {
        fontFamily: FontFamily.sansBold,
        fontSize: 30,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    priceAmountHL: {
        color: Colors.primaryGreen,
    },
    priceSub: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
    },
    priceFreeLbl: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 17,
        color: Colors.textSecondary,
    },
    tierTagline: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        lineHeight: 19,
    },

    tierCta: {
        paddingVertical: 13,
        paddingHorizontal: Spacing.md,
        borderRadius: Radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: Spacing.sm,
        minHeight: 44,
    },
    mobileTierCta: {
        marginTop: 0,
        paddingHorizontal: Spacing.md,
        paddingVertical: 10,
    },
    tierCtaDefault: {
        borderWidth: 1.5,
        borderColor: Colors.primaryGreen,
        backgroundColor: Colors.surface,
    },
    tierCtaHighlight: {
        backgroundColor: Colors.primaryGreen,
    },
    tierCtaDisabled: {
        borderColor: Colors.borderDecorative,
        backgroundColor: Colors.disabledBg,
    },
    tierCtaText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.primaryGreen,
    },
    tierCtaTextHL: {
        color: Colors.cream,
    },
    tierCtaTextDisabled: {
        color: Colors.disabledText,
    },

    // Mobile tier cards
    cardsColMobile: {
        gap: Spacing.sm + 2,
        marginBottom: Spacing.xl,
    },
    mobileTierCard: {
        padding: Spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Spacing.md,
    },
    mobileTierCardHL: {
        borderColor: Colors.primaryGreen,
        borderWidth: 1.5,
    },
    mobileTierLeft: {
        gap: 3,
        flex: 1,
    },
    mobileSeasonNote: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.accentText,
        marginTop: 2,
        fontVariant: ['tabular-nums'],
    },

    // Feature comparison
    compareCard: {
        overflow: 'hidden',
    },
    compareScrollContent: {
        flexGrow: 1,
    },
    compareTableInner: {
        flex: 1,
        minWidth: 340,
    },
    compareTitleWrap: {
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    compareTitle: {
        ...TypeScale.eyebrow,
        color: Colors.primaryGreen,
    },
    featureHeaderRow: {
        backgroundColor: Colors.primaryGreen,
        borderBottomWidth: 0,
    },
    featureHeaderLabel: {
        color: Colors.cream,
        fontFamily: FontFamily.sansBold,
    },
    featureHeaderCell: {
        color: Colors.cream,
        fontFamily: FontFamily.sansBold,
    },
    featureRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 11,
        paddingHorizontal: Spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        backgroundColor: Colors.surface,
    },
    featureRowAlt: {
        backgroundColor: Colors.canvas,
    },
    featureRowDesktop: {
        paddingVertical: 13,
        paddingHorizontal: Spacing.lg,
    },
    featureLabel: {
        flex: 2,
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.textPrimary,
    },
    featureLabelDesktop: {
        fontSize: 14,
    },
    featureCellWrap: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    featureCell: {
        flex: 1,
        textAlign: 'center',
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    featureCellDesktop: {
        fontSize: 13,
    },
    featureCellMobile: {
        fontSize: 11,
    },

    // Fine print
    finePrint: {
        marginTop: Spacing.xl,
        alignItems: 'center',
        gap: Spacing.sm,
    },
    finePrintText: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        textAlign: 'center',
        lineHeight: 18,
    },
    stripeBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: Radius.full,
        paddingVertical: 7,
        paddingHorizontal: 14,
        gap: 6,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    stripeBadgeText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },

    // Beta banner
    betaBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: Spacing.md,
        padding: Spacing.lg,
        width: '100%',
        maxWidth: 640,
    },
    betaIconWrap: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: Colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    betaBannerTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        color: Colors.primaryGreen,
        marginBottom: 4,
    },
    betaBannerBody: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        lineHeight: 19,
    },
});
