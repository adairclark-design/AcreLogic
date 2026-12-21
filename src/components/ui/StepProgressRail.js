import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import {
    Colors, PlanColors, PlanType,
    DURATION,
    Radius,
    Spacing,
    TypeScale,
    animateTiming,
    useReducedMotion,
} from '../../theme';

/**
 * StepProgressRail — accessible progress indicator using left-anchored translateX
 * inside an overflow:hidden track (never animated width, never center-growing scaleX).
 */
export default function StepProgressRail({
    steps = [],
    currentStep = 0,
    compact = false,
    style,
}) {
    const reducedMotion = useReducedMotion();
    const [trackWidth, setTrackWidth] = useState(0);
    const total = Math.max(1, steps.length);
    const clampedStep = Math.max(0, Math.min(total - 1, currentStep));
    const fraction = total === 1 ? 1 : (clampedStep + 1) / total;
    const translateX = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (trackWidth <= 0) return;
        const targetX = -trackWidth * (1 - fraction);
        const animation = animateTiming(
            translateX,
            { toValue: targetX, duration: DURATION.select },
            reducedMotion
        );
        return () => animation?.stop();
    }, [fraction, trackWidth, reducedMotion, translateX]);

    if (compact) {
        return (
            <Text style={styles.compact} accessibilityRole="progressbar"
                accessibilityValue={{ min: 1, max: total, now: clampedStep + 1 }}>
                Step {clampedStep + 1} of {total}
            </Text>
        );
    }
    return (
        <View
            style={[styles.wrap, style]}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 1, max: total, now: clampedStep + 1 }}
        >
            <View
                style={styles.track}
                onLayout={(e) => {
                    const w = Math.floor(e?.nativeEvent?.layout?.width ?? 0);
                    if (w > 0 && w !== trackWidth) {
                        setTrackWidth(w);
                        translateX.setValue(-w * (1 - fraction));
                    }
                }}
            >
                {trackWidth > 0 ? (
                    <Animated.View
                        style={[
                            styles.fill,
                            { width: trackWidth, transform: [{ translateX }] },
                        ]}
                    />
                ) : null}
            </View>
            {steps.length > 0 ? (
                <View style={styles.labelsRow}>
                    {steps.map((label, idx) => {
                        const isActive = idx === clampedStep;
                        const isDone = idx < clampedStep;
                        return (
                            <Text
                                key={`${label}-${idx}`}
                                style={[
                                    TypeScale.meta,
                                    styles.stepLabel,
                                    (isActive || isDone) && styles.stepLabelActive,
                                    isActive && styles.stepLabelCurrent,
                                ]}
                                numberOfLines={1}
                            >
                                {idx + 1}. {label}
                            </Text>
                        );
                    })}
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    compact: { ...PlanType.caption, color: PlanColors.textMuted },
    wrap: {
        width: '100%',
        gap: Spacing.xs + 2,
    },
    track: {
        height: 6,
        borderRadius: Radius.full,
        backgroundColor: Colors.inset,
        overflow: 'hidden',
        width: '100%',
    },
    fill: {
        height: '100%',
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.full,
    },
    labelsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: Spacing.sm,
    },
    stepLabel: {
        color: Colors.textSecondary,
        flexShrink: 1,
    },
    stepLabelActive: {
        color: Colors.primaryGreen,
    },
    stepLabelCurrent: {
        fontFamily: TypeScale.control.fontFamily,
    },
});
