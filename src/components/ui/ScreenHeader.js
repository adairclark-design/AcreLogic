import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { Colors, Layout, Spacing, TypeScale } from '../../theme';
import BotanicalIcon from './BotanicalIcon';

export default function ScreenHeader({
    title,
    eyebrow,
    subtitle,
    onBack,
    backAccessibilityLabel = 'Go back',
    rightAction,
    inverse = false,
    style,
}) {
    const { width } = useWindowDimensions();
    const isCompact = width < Layout.compactBreakpoint;
    const titleScale = isCompact ? TypeScale.pageTitleMobile : TypeScale.pageTitle;

    return (
        <View style={[styles.container, style]}>
            <View style={styles.leftGroup}>
                {onBack ? (
                    <TouchableOpacity
                        style={[styles.backBtn, inverse && styles.backBtnInverse]}
                        onPress={onBack}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={backAccessibilityLabel}
                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    >
                        <BotanicalIcon
                            name="chevron-left"
                            size={22}
                            color={inverse ? Colors.cream : Colors.primaryGreen}
                        />
                    </TouchableOpacity>
                ) : null}
                <View style={styles.textGroup}>
                    {eyebrow ? (
                        <Text style={[styles.eyebrow, inverse && styles.eyebrowInverse]}>
                            {eyebrow}
                        </Text>
                    ) : null}
                    <Text style={[titleScale, styles.title, inverse && styles.titleInverse]}>
                        {title}
                    </Text>
                    {subtitle ? (
                        <Text style={[styles.subtitle, inverse && styles.subtitleInverse]}>
                            {subtitle}
                        </Text>
                    ) : null}
                </View>
            </View>
            {rightAction ? <View style={styles.rightSlot}>{rightAction}</View> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: Spacing.md,
    },
    leftGroup: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: Spacing.sm,
    },
    backBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    backBtnInverse: {
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderColor: 'rgba(245,245,220,0.22)',
    },
    textGroup: {
        flex: 1,
        gap: 4,
    },
    eyebrow: {
        ...TypeScale.eyebrow,
        color: Colors.accentText,
    },
    eyebrowInverse: {
        color: Colors.warmTan,
    },
    title: {
        color: Colors.textPrimary,
    },
    titleInverse: {
        color: Colors.cream,
    },
    subtitle: {
        ...TypeScale.body,
        color: Colors.textSecondary,
    },
    subtitleInverse: {
        color: Colors.textInverseMuted,
    },
    rightSlot: {
        flexShrink: 0,
        alignItems: 'flex-end',
        justifyContent: 'center',
    },
});
