import { DURATION } from '../theme';
/**
 * CompanionAlertBanner.js
 * ════════════════════════
 * Animated flash banner that slides down from the top when incompatible
 * companion crops are detected in the same bed (or adjacent beds).
 *
 * Props:
 *   warnings  — string[]  list of conflict reason strings
 *   onDismiss — fn        called when user taps × or auto-dismiss fires
 *
 * Auto-dismisses after AUTO_DISMISS_MS milliseconds.
 */
import React, { useEffect, useRef, useCallback } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, Animated, Platform,
} from 'react-native';
import { Colors, Elevation, FontFamily, Radius, animateTiming, useReducedMotion } from '../theme';
import { BotanicalIcon } from './ui';

const AUTO_DISMISS_MS = 5000;

export default function CompanionAlertBanner({ warnings = [], onDismiss }) {
    const reducedMotion = useReducedMotion();
    const slideY = useRef(new Animated.Value(reducedMotion ? 0 : -120)).current;
    const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const timer   = useRef(null);

    const dismiss = useCallback(() => {
        clearTimeout(timer.current);
        animateTiming(slideY, { toValue: -120, duration: DURATION.modal }, reducedMotion);
        animateTiming(opacity, { toValue: 0, duration: DURATION.accordion }, reducedMotion, () => onDismiss?.());
    }, [onDismiss, slideY, opacity, reducedMotion]);

    useEffect(() => {
        if (!warnings.length) return;
        animateTiming(slideY, { toValue: 0, duration: DURATION.modal }, reducedMotion);
        animateTiming(opacity, { toValue: 1, duration: DURATION.accordion }, reducedMotion);

        timer.current = setTimeout(dismiss, AUTO_DISMISS_MS);
        return () => clearTimeout(timer.current);
    }, [warnings, dismiss, slideY, opacity, reducedMotion]);

    if (!warnings.length) return null;

    return (
        <Animated.View
            style={[
                styles.banner,
                { transform: [{ translateY: slideY }], opacity },
                Platform.OS === 'web' && { position: 'fixed', top: 56, left: 0, right: 0, zIndex: 9999 },
            ]}
        >
            <View style={styles.iconCol}>
                <BotanicalIcon name="alert-triangle" size={18} color={Colors.textInverse} />
            </View>
            <View style={styles.body}>
                <Text style={styles.title}>Companion Conflict Detected</Text>
                {warnings.slice(0, 2).map((w, i) => (
                    <Text key={i} style={styles.reason} numberOfLines={3}>{w}</Text>
                ))}
                {warnings.length > 2 && (
                    <Text style={styles.more}>+{warnings.length - 2} more conflict{warnings.length - 2 > 1 ? 's' : ''}</Text>
                )}
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss warning" style={styles.closeBtn} onPress={dismiss} hitSlop={{ top: 12, right: 12, bottom: 12, left: 12 }}>
                <BotanicalIcon name="x" size={16} color={Colors.textInverse} />
            </TouchableOpacity>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    banner: {
        position: 'absolute',
        top: 56, // below header
        left: 0,
        right: 0,
        zIndex: 9999,
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: Colors.dangerText,
        paddingVertical: 12,
        paddingHorizontal: 14,
        gap: 10,
        borderBottomLeftRadius: Radius.sm,
        borderBottomRightRadius: Radius.sm,
        ...Elevation.lifted,
    },
    iconCol: {
        paddingTop: 2,
    },
    icon: {
        fontSize: 20,
    },
    body: {
        flex: 1,
        gap: 3,
    },
    title: {
        fontFamily: FontFamily.sansBold,
        fontSize: 13,
        color: Colors.textInverse,
        letterSpacing: 0.2,
    },
    reason: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 12,
        color: Colors.textInverse,
        lineHeight: 16,
    },
    more: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textInverse,
        fontStyle: 'italic',
    },
    closeBtn: {
        width:44, height:44, alignItems:"center", justifyContent:"center",
    },
    closeText: {
        fontSize: 16,
        color: Colors.textInverse,
        fontWeight: '700',
    },
});
