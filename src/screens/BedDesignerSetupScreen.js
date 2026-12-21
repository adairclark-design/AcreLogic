/**
 * BedDesignerSetupScreen.js
 * ═════════════════════════
 * Pre-flight form for the standalone Bed Designer sandbox.
 * User enters space dimensions and orientation, then taps
 * "Open Designer" to launch VisualBedLayout in sandbox mode.
 */
import React, { useState } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity,
    TextInput, ScrollView, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Layout,
} from '../theme';
import { BotanicalIcon, ActionButton, SurfaceCard } from '../components/ui';

const HOW_IT_WORKS = [
    { icon: 'plus-circle', text: 'Use the sidebar to add beds with custom dimensions and orientation' },
    { icon: 'move',        text: 'Drag beds anywhere within your space boundary' },
    { icon: 'layers',      text: 'Tap a bed, choose Assign Crops, and paint each cell with a crop' },
    { icon: 'calendar',    text: 'Export your design to the Family Planting Plan' },
];

export default function BedDesignerSetupScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const [lengthFt, setLengthFt] = useState('40');
    const [widthFt,  setWidthFt]  = useState('30');
    const [orientation, setOrientation] = useState('NS');
    const [error, setError] = useState('');

    function handleOpen() {
        const l = parseFloat(lengthFt);
        const w = parseFloat(widthFt);
        if (!l || !w || l <= 0 || w <= 0) {
            setError('Please enter valid dimensions (greater than 0).');
            return;
        }
        setError('');

        // Build a minimal spaceResult-compatible object.
        // No beds are pre-calculated — the sandbox starts empty.
        const spaceResult = {
            spaceLengthFt: l,
            spaceWidthFt:  w,
            bedLengthFt:   8,
            bedWidthFt:    4,
            pathwayWidthFt: 2,
            nsPathwayCount: 0,
            ewPathwayCount: 0,
            mainPathWidthFt: 0,
            equidistant: false,
            colGroups: [],
            rowGroups: [],
            bedsAcrossWidth: 0,
            bedsAlongLength: 0,
            totalBeds: 0,
            isSandbox: true,
        };

        navigation.navigate('VisualBedLayout', {
            spaceJson: JSON.stringify(spaceResult),
            orientation,
        });
    }

    const parsedL = parseFloat(lengthFt);
    const parsedW = parseFloat(widthFt);
    const hasArea = parsedL > 0 && parsedW > 0;
    const sqFt = hasArea ? parsedL * parsedW : 0;

    return (
        <View style={s.container}>
            {/* Header */}
            <View style={[s.header, { paddingTop: Math.max(insets.top, 14) + Spacing.sm }]}>
                <View style={s.headerInner}>
                    <TouchableOpacity
                        style={s.backBtn}
                        onPress={() => navigation.goBack()}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                    >
                        <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                    </TouchableOpacity>
                    <Text style={s.superLabel}>ACRELOGIC</Text>
                    <Text style={s.headerTitle}>Design My Garden</Text>
                    <Text style={s.headerSub}>
                        Tell us your space — then drop, drag, and plant your beds your way.
                    </Text>
                </View>
            </View>

            <ScrollView
                contentContainerStyle={[
                    s.body,
                    { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.xl },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                <View style={s.inner}>
                    {/* Space dimensions */}
                    <SurfaceCard style={s.card}>
                        <View style={s.cardHeaderRow}>
                            <View style={s.cardIconWrap}>
                                <BotanicalIcon name="maximize-2" size={16} color={Colors.primaryGreen} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={s.cardTitle}>Space Dimensions</Text>
                                <Text style={s.cardSub}>Enter the total area you're working with</Text>
                            </View>
                        </View>

                        <View style={s.dimRow}>
                            <View style={s.dimField}>
                                <Text style={s.dimLabel}>Length (ft)</Text>
                                <TextInput
                                    style={s.dimInput}
                                    value={lengthFt}
                                    onChangeText={setLengthFt}
                                    keyboardType={Platform.OS === 'web' ? 'default' : 'decimal-pad'}
                                    inputMode="decimal"
                                    selectTextOnFocus
                                    placeholder="e.g. 40"
                                    placeholderTextColor={Colors.textSecondary}
                                />
                            </View>
                            <Text style={s.dimX}>×</Text>
                            <View style={s.dimField}>
                                <Text style={s.dimLabel}>Width (ft)</Text>
                                <TextInput
                                    style={s.dimInput}
                                    value={widthFt}
                                    onChangeText={setWidthFt}
                                    keyboardType={Platform.OS === 'web' ? 'default' : 'decimal-pad'}
                                    inputMode="decimal"
                                    selectTextOnFocus
                                    placeholder="e.g. 30"
                                    placeholderTextColor={Colors.textSecondary}
                                />
                            </View>
                        </View>

                        {hasArea ? (
                            <View style={s.areaBadge}>
                                <Text style={s.sqftNote}>
                                    {sqFt.toLocaleString()} sq ft · {(sqFt / 43560).toFixed(2)} acres
                                </Text>
                            </View>
                        ) : null}
                    </SurfaceCard>

                    {/* Orientation */}
                    <SurfaceCard style={s.card}>
                        <View style={s.cardHeaderRow}>
                            <View style={s.cardIconWrap}>
                                <BotanicalIcon name="compass" size={16} color={Colors.primaryGreen} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={s.cardTitle}>Space Orientation</Text>
                                <Text style={s.cardSub}>Which direction does your space run?</Text>
                            </View>
                        </View>

                        <View style={s.segRow}>
                            {[
                                { val: 'NS', label: 'N / S', hint: 'Length runs North to South', icon: 'columns' },
                                { val: 'EW', label: 'E / W', hint: 'Length runs East to West', icon: 'layout' },
                            ].map(opt => {
                                const active = orientation === opt.val;
                                return (
                                    <TouchableOpacity
                                        key={opt.val}
                                        style={[s.segBtn, active && s.segBtnActive]}
                                        onPress={() => setOrientation(opt.val)}
                                        activeOpacity={0.85}
                                        accessibilityRole="radio"
                                        accessibilityState={{ checked: active }}
                                    >
                                        <BotanicalIcon
                                            name={opt.icon}
                                            size={18}
                                            color={active ? Colors.cream : Colors.primaryGreen}
                                        />
                                        <Text style={[s.segBtnText, active && s.segBtnTextActive]}>
                                            {opt.label}
                                        </Text>
                                        <Text style={[s.segBtnHint, active && s.segBtnHintActive]}>
                                            {opt.hint}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </SurfaceCard>

                    {/* How it works */}
                    <SurfaceCard variant="inset" style={s.explainerCard}>
                        <Text style={s.explainerTitle}>How the Designer works</Text>
                        {HOW_IT_WORKS.map((item) => (
                            <View key={item.text} style={s.explainerRow}>
                                <View style={s.explainerIconWrap}>
                                    <BotanicalIcon name={item.icon} size={14} color={Colors.primaryGreen} />
                                </View>
                                <Text style={s.explainerText}>{item.text}</Text>
                            </View>
                        ))}
                    </SurfaceCard>

                    {/* Error */}
                    {!!error && (
                        <View style={s.errorBanner}>
                            <BotanicalIcon name="alert-circle" size={16} color={Colors.dangerText} />
                            <Text style={s.error}>{error}</Text>
                        </View>
                    )}

                    {/* CTA */}
                    <ActionButton
                        label="Open Designer"
                        iconRight="arrow-right"
                        variant="primary"
                        onPress={handleOpen}
                        fullWidth
                    />
                </View>
            </ScrollView>
        </View>
    );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...Platform.select({ web: { maxHeight: '100dvh' } }),
    },

    // Header
    header: {
        backgroundColor: Colors.primaryGreen,
        paddingHorizontal: Spacing.lg,
        paddingBottom: Spacing.xl,
        borderBottomWidth: 1,
        borderBottomColor: Colors.deepForest,
    },
    headerInner: {
        width: '100%',
        maxWidth: Layout.narrowMaxWidth,
        alignSelf: 'center',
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
        marginBottom: Spacing.md,
    },
    superLabel: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
        marginBottom: 4,
    },
    headerTitle: {
        ...TypeScale.pageTitle,
        color: Colors.cream,
        marginBottom: 6,
    },
    headerSub: {
        ...TypeScale.body,
        color: Colors.textInverseMuted,
    },

    // Body
    body: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
    },
    inner: {
        width: '100%',
        maxWidth: Layout.narrowMaxWidth,
        alignSelf: 'center',
        gap: Spacing.md,
    },

    // Cards
    card: {
        padding: Spacing.lg,
        gap: Spacing.md,
    },
    cardHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm + 2,
    },
    cardIconWrap: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cardTitle: {
        ...TypeScale.cardTitle,
        color: Colors.textPrimary,
    },
    cardSub: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        marginTop: 1,
    },

    // Dimension row
    dimRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm + 4,
    },
    dimField: {
        flex: 1,
        gap: 6,
    },
    dimLabel: {
        ...TypeScale.eyebrow,
        color: Colors.textSecondary,
        fontSize: 10,
    },
    dimInput: {
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        borderRadius: Radius.sm,
        paddingVertical: 12,
        paddingHorizontal: 14,
        fontFamily: FontFamily.sansBold,
        fontSize: 22,
        color: Colors.primaryGreen,
        textAlign: 'center',
        backgroundColor: Colors.canvas,
        fontVariant: ['tabular-nums'],
    },
    dimX: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 22,
        color: Colors.textSecondary,
        marginTop: 18,
    },
    areaBadge: {
        backgroundColor: Colors.selectedBg,
        borderRadius: Radius.sm,
        paddingVertical: 8,
        paddingHorizontal: Spacing.md,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    sqftNote: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },

    // Orientation segment
    segRow: {
        flexDirection: 'row',
        gap: Spacing.sm + 2,
    },
    segBtn: {
        flex: 1,
        padding: Spacing.md,
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.canvas,
        alignItems: 'center',
        gap: 6,
    },
    segBtnActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    segBtnText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 15,
        color: Colors.primaryGreen,
    },
    segBtnTextActive: {
        color: Colors.cream,
    },
    segBtnHint: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textSecondary,
        textAlign: 'center',
    },
    segBtnHintActive: {
        color: Colors.textInverseMuted,
    },

    // Explainer
    explainerCard: {
        padding: Spacing.lg,
        gap: Spacing.sm + 2,
    },
    explainerTitle: {
        ...TypeScale.eyebrow,
        color: Colors.primaryGreen,
        marginBottom: 2,
    },
    explainerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm + 2,
    },
    explainerIconWrap: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: Colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    explainerText: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        lineHeight: 19,
    },

    // Error
    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        backgroundColor: Colors.dangerBg,
        borderRadius: Radius.sm,
        padding: Spacing.md,
        borderWidth: 1,
        borderColor: 'rgba(158,31,31,0.2)',
    },
    error: {
        flex: 1,
        fontFamily: FontFamily.sansMedium,
        fontSize: 13,
        color: Colors.dangerText,
    },
});
