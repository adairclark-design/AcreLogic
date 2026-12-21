import React from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { PlanColors as C, Radius } from '../../theme';

export const photos = {
    beans: require('../../../assets/glasshouse/beans.webp'),
    beds: require('../../../assets/glasshouse/beds.webp'),
    beet: require('../../../assets/glasshouse/beet.webp'),
    carrot: require('../../../assets/glasshouse/carrot.webp'),
    crate: require('../../../assets/glasshouse/crate.webp'),
    farm: require('../../../assets/glasshouse/farm.webp'),
    flower: require('../../../assets/glasshouse/flower.webp'),
    fruit: require('../../../assets/glasshouse/fruit.webp'),
    glass: require('../../../assets/glasshouse/glass.webp'),
    hands: require('../../../assets/glasshouse/hands.webp'),
    lettuce: require('../../../assets/glasshouse/lettuce.webp'),
    pinch: require('../../../assets/glasshouse/pinch.webp'),
    rows: require('../../../assets/glasshouse/rows.webp'),
    sprout: require('../../../assets/glasshouse/sprout.webp'),
    squash: require('../../../assets/glasshouse/squash.webp'),
    tomato: require('../../../assets/glasshouse/tomato.webp'),
    young: require('../../../assets/glasshouse/young.webp'),
};

export function FieldPhoto({ source, style, onError, onLoad }) {
    return <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
        <Image accessible={false} source={source} contentFit="cover" style={StyleSheet.absoluteFill}
            onError={onError} onLoad={onLoad} />
    </Animated.View>;
}

// Separate opaque content and image panes keep the contrast invariant at any crop.
export function PhotoPanel({ source, children }) {
    const compact = useWindowDimensions().width < 720;
    return <View style={[styles.panel, !compact && styles.row]}>
        <View style={compact ? styles.strip : styles.side}><FieldPhoto source={source} /></View>
        <View style={[styles.copy, !compact && styles.wide]}>{children}</View>
    </View>;
}

const styles = StyleSheet.create({
    panel: { borderRadius: Radius.card, backgroundColor: C.surface, overflow: 'hidden',
        borderWidth: 1, borderColor: C.borderDecorative },
    row: { flexDirection: 'row-reverse' },
    side: { width: '32%', minHeight: 150 },
    strip: { height: 100 },
    copy: { padding: 16, justifyContent: 'center', gap: 12 },
    wide: { flex: 1, padding: 24 },
});

// These are crop groups, not inferred cultivar traits.
export function cropAccent({ cropId, category }) {
    if (/^lavender_/.test(cropId)) return ['Mint family', C.legume];
    if (/^carrot_/.test(cropId)) return ['Carrot family', C.carrotFamily];
    if (/^beet_/.test(cropId)) return ['Amaranth', C.amaranth];
    if (/^(lettuce_|echinacea_)/.test(cropId)) return ['Aster', C.aster];
    const group = category?.toLowerCase();
    return [category, ['nightshade', 'legume', 'cucurbit'].includes(group) ? C[group] : C.primaryGreen];
}

export function PhotoStrip({ source, height = 116 }) {
    return <View style={{ overflow: 'hidden', height, borderRadius: Radius.card }}>
        <FieldPhoto source={source} />
    </View>;
}
