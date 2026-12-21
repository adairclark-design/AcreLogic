import React, { useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View } from 'react-native';
import {
    Colors, PlanColors,
    DURATION,
    Elevation,
    Radius,
    Spacing,
    animateTiming,
    useReducedMotion,
} from '../../theme';

const SURFACE_VARIANTS = {
    plan: {
        backgroundColor: PlanColors.surface,
        borderColor: PlanColors.borderDecorative,
        borderRadius: Radius.card,
        borderWidth: 1,
        ...Elevation.flat,
    },
    surface: {
        backgroundColor: Colors.surface,
        borderColor: Colors.borderDecorative,
        borderWidth: 1,
        ...Elevation.card,
    },
    inset: {
        backgroundColor: Colors.inset,
        borderColor: Colors.borderDecorative,
        borderWidth: 1,
    },
    forest: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.deepForest,
        borderWidth: 1,
        ...Elevation.card,
    },
    selected: {
        backgroundColor: Colors.selectedBg,
        borderColor: Colors.selectedBorder,
        borderWidth: 1.5,
        ...Elevation.card,
    },
};

export default function SurfaceCard({
    children,
    variant = 'surface',
    onPress,
    disabled = false,
    padded = true,
    style,
    accessibilityLabel,
}) {
    const reducedMotion = useReducedMotion();
    const scale = useRef(new Animated.Value(1)).current;
    const variantStyle = SURFACE_VARIANTS[variant] ?? SURFACE_VARIANTS.surface;

    if (!onPress) {
        return (
            <View style={[styles.card, variantStyle, padded && styles.padded, style]}>
                {children}
            </View>
        );
    }

    const handlePressIn = () => {
        if (disabled) return;
        animateTiming(scale, { toValue: 0.99, duration: DURATION.press }, reducedMotion);
    };

    const handlePressOut = () => {
        animateTiming(scale, { toValue: 1, duration: DURATION.press }, reducedMotion);
    };

    return (
        <Animated.View style={{ transform: [{ scale }] }}>
            <TouchableOpacity
                onPress={disabled ? undefined : onPress}
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                disabled={disabled}
                activeOpacity={0.9}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                accessibilityState={{ disabled }}
                style={[styles.card, variantStyle, padded && styles.padded, style]}
            >
                {children}
            </TouchableOpacity>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    card: {
        borderRadius: Radius.lg,
    },
    padded: {
        padding: Spacing.lg,
    },
});
