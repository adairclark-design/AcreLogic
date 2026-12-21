import React, { useRef } from 'react';
import {
    TouchableOpacity,
    Text,
    ActivityIndicator,
    Animated,
    StyleSheet,
    View,
} from 'react-native';
import {
    Colors, PlanColors, PlanType,
    DURATION,
    Elevation,
    Radius,
    Spacing,
    TypeScale,
    animateTiming,
    useReducedMotion,
} from '../../theme';
import BotanicalIcon from './BotanicalIcon';

const VARIANTS = {
    plan: {
        container: { backgroundColor: PlanColors.primaryGreen, borderColor: PlanColors.primaryGreen, borderRadius: Radius.control, ...Elevation.flat },
        text: { ...PlanType.action, color: PlanColors.textInverse },
        iconColor: PlanColors.textInverse,
        spinnerColor: PlanColors.textInverse,
    },
    primary: {
        container: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen, ...Elevation.subtle },
        text: { color: Colors.cream },
        iconColor: Colors.cream,
        spinnerColor: Colors.cream,
    },
    accent: {
        container: { backgroundColor: Colors.accentBg, borderColor: Colors.accentBg, ...Elevation.subtle },
        text: { color: Colors.textInverse },
        iconColor: Colors.textInverse,
        spinnerColor: Colors.textInverse,
    },
    secondary: {
        container: { backgroundColor: Colors.surface, borderColor: Colors.primaryGreen, borderWidth: 1.5 },
        text: { color: Colors.primaryGreen },
        iconColor: Colors.primaryGreen,
        spinnerColor: Colors.primaryGreen,
    },
    ghost: {
        container: { backgroundColor: 'transparent', borderColor: 'transparent' },
        text: { color: Colors.primaryGreen },
        iconColor: Colors.primaryGreen,
        spinnerColor: Colors.primaryGreen,
    },
    danger: {
        container: { backgroundColor: Colors.dangerBg, borderColor: Colors.dangerText, borderWidth: 1 },
        text: { color: Colors.dangerText },
        iconColor: Colors.dangerText,
        spinnerColor: Colors.dangerText,
    },
};

export default function ActionButton({
    label,
    onPress,
    variant = 'primary',
    icon,
    iconRight,
    loading = false,
    disabled = false,
    fullWidth = false,
    style,
    textStyle,
    accessibilityLabel,
    buttonRef,
}) {
    const reducedMotion = useReducedMotion();
    const scale = useRef(new Animated.Value(1)).current;
    const isDisabled = disabled || loading;
    const theme = VARIANTS[variant] ?? VARIANTS.primary;

    const handlePressIn = () => {
        if (isDisabled) return;
        animateTiming(scale, { toValue: 0.985, duration: DURATION.press }, reducedMotion);
    };

    const handlePressOut = () => {
        animateTiming(scale, { toValue: 1, duration: DURATION.press }, reducedMotion);
    };

    return (
        <Animated.View style={[fullWidth && styles.fullWidth, { transform: [{ scale }] }]}>
            <TouchableOpacity ref={buttonRef}
                onPress={isDisabled ? undefined : onPress}
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                disabled={isDisabled}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel || label}
                accessibilityState={{ disabled: isDisabled, busy: loading }}
                style={[
                    styles.base,
                    theme.container,
                    fullWidth && styles.fullWidth,
                    isDisabled && styles.disabled,
                    style,
                ]}
            >
                {loading ? (
                    <ActivityIndicator
                        size="small"
                        color={isDisabled ? Colors.disabledText : theme.spinnerColor}
                    />
                ) : (
                    <View style={styles.content}>
                        {icon ? (
                            <BotanicalIcon
                                name={icon}
                                size={17}
                                color={isDisabled ? Colors.disabledText : theme.iconColor}
                            />
                        ) : null}
                        <Text
                            style={[
                                TypeScale.control,
                                styles.label,
                                theme.text,
                                isDisabled && styles.disabledText,
                                textStyle,
                            ]}
                        >
                            {label}
                        </Text>
                        {iconRight ? (
                            <BotanicalIcon
                                name={iconRight}
                                size={17}
                                color={isDisabled ? Colors.disabledText : theme.iconColor}
                            />
                        ) : null}
                    </View>
                )}
            </TouchableOpacity>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    base: {
        minHeight: 44,
        borderRadius: Radius.control,
        paddingHorizontal: Spacing.md + 4,
        paddingVertical: 11,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    content: {
        maxWidth: "100%",
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Spacing.sm,
    },
    label: {
        flexShrink: 1,
        textAlign: 'center',
    },
    fullWidth: {
        width: '100%',
    },
    disabled: {
        backgroundColor: Colors.disabledBg,
        borderColor: Colors.borderDecorative,
        shadowOpacity: 0,
        elevation: 0,
    },
    disabledText: {
        color: Colors.disabledText,
    },
});
