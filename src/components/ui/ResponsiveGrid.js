import React, { useState, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { Spacing } from '../../theme';

/**
 * ResponsiveGrid — sizes cards from actual measured container width (onLayout),
 * never raw viewport width, preventing oversized cards inside sidebars or max-width shells.
 */
export default function ResponsiveGrid({
    items = [],
    keyExtractor = (item, idx) => item?.id ?? String(idx),
    renderItem,
    minItemWidth = 180,
    minColumns = 1,
    maxColumns = 5,
    gap = Spacing.md,
    style,
}) {
    const [containerWidth, setContainerWidth] = useState(0);

    const handleLayout = useCallback((event) => {
        const nextWidth = Math.floor(event?.nativeEvent?.layout?.width ?? 0);
        if (nextWidth > 0 && nextWidth !== containerWidth) {
            setContainerWidth(nextWidth);
        }
    }, [containerWidth]);

    const columns = containerWidth > 0
        ? Math.max(
            minColumns,
            Math.min(maxColumns, Math.floor((containerWidth + gap) / (minItemWidth + gap)))
        )
        : minColumns;

    const itemWidth = containerWidth > 0
        ? Math.floor((containerWidth - gap * (columns - 1)) / columns)
        : null;

    return (
        <View style={[styles.grid, { gap }, style]} onLayout={handleLayout}>
            {itemWidth != null && items.map((item, index) => (
                <View key={keyExtractor(item, index)} style={{ width: itemWidth }}>
                    {renderItem(item, itemWidth, index)}
                </View>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        width: '100%',
    },
});
