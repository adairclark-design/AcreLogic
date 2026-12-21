import React, { useEffect, useRef } from 'react';
import {
    Animated,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors,
    DURATION,
    Elevation,
    Radius,
    Spacing,
    TypeScale,
    animateTiming,
    useReducedMotion,
} from '../../theme';
import ActionButton from './ActionButton';

/**
 * ConfirmationModal — accessible 2- or 3-choice confirmation dialog.
 * Dismissing via backdrop, hardware back, or Escape always invokes onCancel (non-destructive).
 */
export default function ConfirmationModal({
    visible,
    title,
    message,
    primaryLabel,
    onPrimary,
    secondaryLabel,
    onSecondary,
    secondaryVariant = 'danger',
    cancelLabel = 'Cancel',
    onCancel,
}) {
    const insets = useSafeAreaInsets();
    const cancelRef = useRef(null);
    const opener = useRef(null);
    useEffect(() => {
        if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
        opener.current = document.activeElement;
        const frame = requestAnimationFrame(() => cancelRef.current?.focus?.());
        return () => {
            cancelAnimationFrame(frame);
            const previous = opener.current;
            requestAnimationFrame(() => previous?.isConnected && previous.focus?.());
        };
    }, [visible]);
    const reducedMotion = useReducedMotion();
    const opacity = useRef(new Animated.Value(0)).current;
    const scale = useRef(new Animated.Value(0.96)).current;

    useEffect(() => {
        if (visible) {
            opacity.setValue(reducedMotion ? 1 : 0);
            scale.setValue(reducedMotion ? 1 : 0.96);
            animateTiming(opacity, { toValue: 1, duration: DURATION.modal }, reducedMotion);
            animateTiming(scale, { toValue: 1, duration: DURATION.modal }, reducedMotion);
        }
    }, [visible, reducedMotion, opacity, scale]);

    useEffect(() => {
        if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                onCancel?.();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [visible, onCancel]);

    return (
        <Modal
            transparent
            visible={Boolean(visible)}
            animationType="none"
            onRequestClose={onCancel}
        >
            <View
                style={[
                    styles.overlay,
                    {
                        paddingTop: Math.max(Spacing.lg, insets.top),
                        paddingBottom: Math.max(Spacing.lg, insets.bottom),
                        paddingLeft: Math.max(Spacing.lg, insets.left),
                        paddingRight: Math.max(Spacing.lg, insets.right),
                    },
                ]}
            >
                <Animated.View style={[styles.backdrop, { opacity }]}>
                    <TouchableOpacity
                        style={StyleSheet.absoluteFill}
                        activeOpacity={1}
                        onPress={onCancel}
                        accessibilityLabel="Dismiss dialog"
                    />
                </Animated.View>
                <Animated.View
                    style={[styles.card, { opacity, transform: [{ scale }] }]}
                    accessibilityViewIsModal
                >
                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={styles.cardContent}
                    >
                        <Text style={[TypeScale.sectionHeading, styles.title]}>{title}</Text>
                        {message ? (
                            <Text style={[TypeScale.body, styles.message]}>{message}</Text>
                        ) : null}
                        <View style={styles.actions}>
                            {primaryLabel ? (
                                <ActionButton
                                    label={primaryLabel}
                                    variant="primary"
                                    onPress={onPrimary}
                                    fullWidth
                                />
                            ) : null}
                            {secondaryLabel ? (
                                <ActionButton
                                    label={secondaryLabel}
                                    variant={secondaryVariant}
                                    onPress={onSecondary}
                                    fullWidth
                                />
                            ) : null}
                            <ActionButton
                                buttonRef={cancelRef}
                                label={cancelLabel}
                                variant="ghost"
                                onPress={onCancel}
                                fullWidth
                            />
                        </View>
                    </ScrollView>
                </Animated.View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: Spacing.lg,
    },
    backdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: Colors.scrim,
    },
    card: {
        width: '100%',
        maxWidth: 400,
        maxHeight: Platform.OS === 'web' ? '90dvh' : '90%',
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        padding: Spacing.xl,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.modal,
    },
    cardContent: {
        gap: Spacing.md,
    },
    title: {
        color: Colors.primaryGreen,
    },
    message: {
        color: Colors.textSecondary,
    },
    actions: {
        gap: Spacing.sm,
        marginTop: Spacing.xs,
    },
});
