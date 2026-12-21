import React from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Layout } from '../../theme';

/**
 * ScreenContainer — parchment root wrapper with explicit safe-area edge ownership.
 * Defaults to edges=[] so screens rendering GlobalNavBar never double-pad top inset.
 */
export default function ScreenContainer({
    children,
    edges = [],
    maxWidth = null,
    padded = false,
    backgroundColor = Colors.canvas,
    style,
    contentStyle,
}) {
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    const horizontalGutter = width < Layout.compactBreakpoint ? Layout.gutterMobile : Layout.gutterDesktop;

    const edgeStyle = {
        paddingTop: edges.includes('top') ? insets.top : 0,
        paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
        paddingLeft: edges.includes('left') ? insets.left : 0,
        paddingRight: edges.includes('right') ? insets.right : 0,
    };

    const innerStyle = [
        styles.inner,
        maxWidth != null && { maxWidth, width: '100%', alignSelf: 'center' },
        padded && { paddingHorizontal: horizontalGutter },
        contentStyle,
    ];

    return (
        <View style={[styles.root, { backgroundColor }, edgeStyle, style]}>
            {maxWidth != null || padded || contentStyle ? (
                <View style={innerStyle}>{children}</View>
            ) : (
                children
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
    },
    inner: {
        flex: 1,
    },
});
