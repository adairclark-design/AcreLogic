/**
 * SharedCropCard.js
 *
 * Canonical CropCard used by ALL crop-selection screens:
 *   - VegetableGridScreen (Market Farm)  ← source of truth
 *   - FamilyPlannerScreen
 *   - GardenSpacePlannerScreen
 *   - RevenuePlannerScreen
 *
 * Uses a framed neutral photographic well (#F3EFE6) so white-edged crop
 * thumbnails read as intentionally curated botanical specimens on parchment.
 */

import React, { useRef } from 'react';
import {
    Animated,
    Image as RNImage,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import {
    Colors,
    DURATION,
    Elevation,
    FontFamily,
    Radius,
    Spacing,
    Typography,
    animateTiming,
    useReducedMotion,
} from '../theme';
import { BotanicalIcon } from './ui';
import CROP_IMAGES from '../data/cropImages';
import { formatCropDisplayName } from '../utils/cropDisplay';
import { useSeedPrices } from '../services/seedPriceStore';

// ── Category color accents ────────────────────────────────────────────────────
const CATEGORY_COLORS = {
    Greens:       '#2F7A4D',
    Brassica:     '#2E6B9E',
    Allium:       '#6B4A8B',
    Nightshade:   '#A33A3A',
    Cucurbit:     '#9B6700',
    Legume:       '#1E7480',
    Root:         '#994000',
    Tuber:        '#874023',
    Herb:         '#3E7042',
    Flower:       '#9C3E7A',
    Fruit:        '#A63A24',
    Grain:        '#7B641E',
    Specialty:    '#576942',
    'Cover Crop': '#3A6B52',
};

// ── DTM speed indicator ───────────────────────────────────────────────────────
function getDtmSpeed(dtm) {
    if (!dtm || dtm > 365) return null;
    if (dtm <= 45) return { dot: '🟢', label: `${dtm}d`, title: 'Fast crop' };
    if (dtm <= 80) return { dot: '🟡', label: `${dtm}d`, title: 'Medium crop' };
    return { dot: '🔴', label: `${dtm}d`, title: 'Slow crop' };
}

// ── Seed type display ─────────────────────────────────────────────────────────
function getSeedTypeLabel(seedType, friendlyMode) {
    if (!seedType) return null;
    if (!friendlyMode) return seedType;
    if (seedType === 'TP') return '🏠 Indoors';
    if (seedType === 'DS') return '🌱 Direct Sow';
    return seedType;
}

export default function SharedCropCard({
    crop,
    selected,
    onPress,
    cardWidth,
    onLongPress,
    friendlyMode = false,
    onShopPress,
}) {
    const reducedMotion = useReducedMotion();
    const scaleAnim = useRef(new Animated.Value(1)).current;
    const innerWidth = cardWidth ? Math.max(80, cardWidth - 12) : 120;
    const imgHeight = Math.round(innerWidth * 0.85);

    const seedType = crop.type ?? crop.seed_type;
    const categoryColor = CATEGORY_COLORS[crop.category] ?? Colors.primaryGreen;
    const dtmSpeed = getDtmSpeed(crop.dtm);
    const seedTypeLabel = getSeedTypeLabel(seedType, friendlyMode);

    const allPrices = useSeedPrices();
    const priceData = allPrices?.[crop.id];

    const handlePress = () => {
        if (!reducedMotion) {
            animateTiming(scaleAnim, { toValue: 0.96, duration: DURATION.press }, false, () => {
                animateTiming(scaleAnim, { toValue: 1, duration: DURATION.press }, false);
            });
        }
        onPress(crop.id);
    };

    return (
        <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
            <TouchableOpacity
                style={[
                    styles.cropCard,
                    selected && styles.cropCardChosen,
                    { borderTopColor: categoryColor, borderTopWidth: 3 },
                ]}
                onPress={handlePress}
                onLongPress={onLongPress ? () => selected && onLongPress(crop) : undefined}
                delayLongPress={1500}
                activeOpacity={0.9}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: Boolean(selected) }}
                accessibilityLabel={formatCropDisplayName(crop.name, crop.variety)}
            >
                {/* Framed neutral photographic well */}
                <View style={styles.wellOuter}>
                    <View style={[styles.wellInner, { height: imgHeight }]}>
                        {CROP_IMAGES[crop.id] ? (
                            <RNImage
                                source={CROP_IMAGES[crop.id]}
                                style={styles.cropImage}
                                resizeMode="cover"
                            />
                        ) : (
                            <View style={styles.cropEmojiBox}>
                                <Text style={styles.cropEmoji}>{crop.emoji ?? '🌿'}</Text>
                            </View>
                        )}
                    </View>

                    {/* Crisp top-right selection badge (no full-card veil) */}
                    {selected ? (
                        <View style={styles.selectedBadge}>
                            <BotanicalIcon name="check" size={14} color={Colors.cream} />
                        </View>
                    ) : null}
                </View>

                <Text
                    style={[styles.cropName, selected && styles.cropNameChosen]}
                    numberOfLines={2}
                >
                    {formatCropDisplayName(crop.name, crop.variety)}
                </Text>

                {/* Quick-scan data badges */}
                <View style={styles.cropBadgeRow}>
                    {dtmSpeed ? (
                        <View style={styles.dtmPill}>
                            <View style={[styles.dtmAccentBar, { backgroundColor: categoryColor }]} />
                            <Text style={styles.dtmDot}>{dtmSpeed.dot}</Text>
                            <Text style={styles.dtmPillText}>{dtmSpeed.label}</Text>
                        </View>
                    ) : null}
                    {crop.season === 'cool' ? (
                        <View style={[styles.seasonPill, styles.seasonPillCool]}>
                            <Text style={styles.seasonPillText}>❄️ Cool</Text>
                        </View>
                    ) : null}
                    {crop.season === 'warm' ? (
                        <View style={[styles.seasonPill, styles.seasonPillWarm]}>
                            <Text style={styles.seasonPillText}>☀️ Warm</Text>
                        </View>
                    ) : null}
                    {seedTypeLabel ? (
                        <View style={styles.typePill}>
                            <Text style={styles.typePillText}>{seedTypeLabel}</Text>
                        </View>
                    ) : null}
                </View>

                {/* Inline Seed Shopping Pill (shown ONLY when caller passes onShopPress) */}
                {onShopPress && priceData && priceData.lowestPrice !== null ? (
                    <TouchableOpacity
                        style={styles.pricePillWrapper}
                        onPress={(e) => {
                            e?.stopPropagation?.();
                            onShopPress(crop, priceData);
                        }}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        activeOpacity={0.8}
                    >
                        <View style={[styles.pricePill, { borderColor: categoryColor }]}>
                            <Text style={[styles.pricePillText, { color: categoryColor }]}>
                                ~${priceData.lowestPrice.toFixed(2)}
                            </Text>
                        </View>
                    </TouchableOpacity>
                ) : onShopPress && allPrices !== null ? (
                    <View style={styles.pricePillWrapper}>
                        <View style={[styles.pricePill, { borderColor: Colors.borderDecorative }]}>
                            <Text style={[styles.pricePillText, { color: Colors.textSecondary }]}>Seeds N/A</Text>
                        </View>
                    </View>
                ) : null}
            </TouchableOpacity>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    cropCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        paddingBottom: Spacing.sm,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        overflow: 'hidden',
        gap: 4,
        ...Elevation.subtle,
    },
    cropCardChosen: {
        borderColor: Colors.selectedBorder,
        borderWidth: 1.5,
        backgroundColor: Colors.selectedBg,
        ...Elevation.card,
    },

    // ── Framed photographic well ────────────────────────────────────────────
    wellOuter: {
        width: '100%',
        padding: 6,
        paddingBottom: 2,
        position: 'relative',
    },
    wellInner: {
        width: '100%',
        backgroundColor: '#F3EFE6',
        borderRadius: 10,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        overflow: 'hidden',
    },
    cropImage: {
        width: '100%',
        height: '100%',
    },
    cropEmojiBox: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F3EFE6',
    },
    cropEmoji: { fontSize: 32 },

    selectedBadge: {
        position: 'absolute',
        top: 10,
        right: 10,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: Colors.surface,
        ...Elevation.subtle,
    },

    // ── Name ────────────────────────────────────────────────────────────────
    cropName: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13.5,
        lineHeight: 18,
        color: Colors.textPrimary,
        textAlign: 'center',
        paddingHorizontal: 6,
        minHeight: 36,
    },
    cropNameChosen: {
        fontFamily: FontFamily.sansBold,
        color: Colors.primaryGreen,
    },

    // ── Badges ──────────────────────────────────────────────────────────────
    cropBadgeRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 3,
        paddingHorizontal: 5,
        paddingBottom: 4,
        minHeight: 22,
    },
    dtmPill: {
        backgroundColor: Colors.inset,
        borderRadius: 4,
        paddingVertical: 2,
        paddingRight: 5,
        paddingLeft: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        overflow: 'hidden',
    },
    dtmAccentBar: {
        width: 3,
        alignSelf: 'stretch',
        marginRight: 1,
    },
    dtmDot: {
        fontSize: 7,
        lineHeight: 10,
    },
    dtmPillText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10.5,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    seasonPill: {
        borderRadius: 4,
        paddingVertical: 2,
        paddingHorizontal: 4,
    },
    seasonPillCool: { backgroundColor: '#E1EEF8' },
    seasonPillWarm: { backgroundColor: '#FDF0E0' },
    seasonPillText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 10,
        color: Colors.textPrimary,
    },
    typePill: {
        backgroundColor: Colors.inset,
        borderRadius: 4,
        paddingVertical: 2,
        paddingHorizontal: 5,
    },
    typePillText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 10,
        color: Colors.textSecondary,
    },

    // ── Inline Pre-fetched Prices ──────────────────────────────────────────
    pricePillWrapper: {
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 34,
        paddingHorizontal: 8,
        paddingBottom: 2,
    },
    pricePill: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 28,
        paddingVertical: 4,
        paddingHorizontal: 10,
        borderRadius: Radius.full,
        borderWidth: 1,
        backgroundColor: Colors.surface,
    },
    pricePillText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 11,
        fontVariant: ['tabular-nums'],
    },
});
