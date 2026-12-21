import React, { useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PlanColors as Colors, PlanType, DURATION, Radius, animateTiming, useReducedMotion } from '../theme';
import { BotanicalIcon, CropPhoto } from './ui';
import { formatCropDisplayName } from '../utils/cropDisplay';
import { useSeedPrices } from '../services/seedPriceStore';


function getDtmSpeed(dtm) {
    if (!dtm || dtm > 365) return null;
    return dtm <= 45 ? 'Fast' : dtm <= 80 ? 'Medium' : 'Slow';
}

function getSeedTypeLabel(seedType, friendlyMode) {
    if (!seedType) return null;
    if (!friendlyMode) return seedType;
    if (seedType === 'TP') return 'Indoors';
    if (seedType === 'DS') return 'Direct Sow';
    return seedType;
}

export default function SharedCropCard({
    crop,
    cardWidth,
    selected,
    onPress,
    onLongPress,
    friendlyMode = false,
    onShopPress,
}) {
    const row = cardWidth >= 250;
    const reducedMotion = useReducedMotion();
    const scaleAnim = useRef(new Animated.Value(1)).current;
    React.useEffect(() => () => scaleAnim.stopAnimation(), [scaleAnim]);
    const seedType = crop.type ?? crop.seed_type;
    const dtmSpeed = getDtmSpeed(crop.dtm);
    const seedTypeLabel = getSeedTypeLabel(seedType, friendlyMode);

    const allPrices = useSeedPrices();
    const priceData = allPrices?.[crop.id];

    const handlePress = () => {
        if (!reducedMotion) {
            animateTiming(scaleAnim, { toValue: 0.985, duration: DURATION.press }, false, ({ finished }) => {
                if (!finished) return;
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
                    row && styles.horizontal,
                    selected && styles.cropCardChosen,
                ]}
                onPress={handlePress}
                onLongPress={onLongPress ? () => selected && onLongPress(crop) : undefined}
                delayLongPress={1500}
                activeOpacity={0.9}
                accessibilityRole="checkbox"
                aria-checked={Boolean(selected)} accessibilityState={{ checked: Boolean(selected) }}
                accessibilityLabel={formatCropDisplayName(crop.name, crop.variety)}
            >
                {/* Framed neutral photographic well */}
                <View style={row ? styles.thumb : styles.wellOuter}>
                    <CropPhoto cropId={crop.id} wide />
                    {/* Crisp top-right selection badge (no full-card veil) */}
                    {selected ? (
                        <View style={styles.selectedBadge}>
                            <BotanicalIcon name="check" size={14} color={Colors.textInverse} />
                        </View>
                    ) : null}
                </View>

                <View style={[styles.copy, row && styles.grow]}>
                    <Text
                        style={[styles.cropName, selected && styles.cropNameChosen]}
                    >
                        {formatCropDisplayName(crop.name, crop.variety)}
                    </Text>

                    {!!dtmSpeed && <Text style={styles.detail}>{dtmSpeed} · {crop.dtm}d</Text>}
                    <View style={styles.meta}>
                        {crop.season === 'cool' && <View style={styles.season}>
                            <BotanicalIcon name="wind" size={14} color={Colors.direct} />
                            <Text style={styles.detail}>Cool</Text>
                        </View>}
                        {crop.season === 'warm' && <View style={styles.season}>
                            <BotanicalIcon name="sun" size={14} color={Colors.transplant} />
                            <Text style={styles.detail}>Warm</Text>
                        </View>}
                        {!!seedTypeLabel && <Text style={styles.detail}>{seedTypeLabel}</Text>}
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
                            <View style={[styles.pricePill, { borderColor: Colors.primaryGreen }]}>
                                <Text style={[styles.pricePillText, { color: Colors.primaryGreen }]}>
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
                </View>
            </TouchableOpacity>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    cropCard: { backgroundColor: Colors.surface, borderColor: Colors.borderDecorative, borderWidth: 2,
        padding: 6, gap: 6, borderRadius: Radius.card, alignItems: 'center' },
    horizontal: { flexDirection: 'row', padding: 10, gap: 10 },
    thumb: { width: '36%' },
    copy: { alignItems: 'center', width: '100%', gap: 6 },
    grow: { flex: 1 },
    cropCardChosen: { backgroundColor: Colors.selectedBg, borderColor: Colors.primaryGreen },
    wellOuter: { width: '100%' },
    selectedBadge: { position: 'absolute', right: 4, top: 4, height: 24, width: 24, borderRadius: 12,
        alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primaryGreen },
    cropName: { ...PlanType.action, minHeight: 40, textAlign: 'center', color: Colors.textPrimary },
    cropNameChosen: { color: Colors.primaryGreen },
    meta: { flexDirection: 'row', justifyContent: 'center', gap: 6, flexWrap: 'wrap' },
    season: { flexDirection: 'row', gap: 4, alignItems: 'center' },
    detail: { ...PlanType.caption, color: Colors.textSecondary, textAlign: 'center' },
    pricePillWrapper: { minHeight: 44, minWidth: 44, justifyContent: 'center', width: '100%' },
    pricePill: { borderWidth: 1, borderRadius: Radius.control, paddingVertical: 6, alignItems: 'center' },
    pricePillText: { ...PlanType.value },
});
