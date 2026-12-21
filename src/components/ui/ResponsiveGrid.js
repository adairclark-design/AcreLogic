import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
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
    virtualized = false,
    filterKey,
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

    if (virtualized) {
        return <View style={[styles.list, style]} onLayout={handleLayout}>
            {itemWidth != null && <GridRows {...{ items, columns, itemWidth, gap, renderItem, keyExtractor, filterKey }} />}
        </View>;
    }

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

function GridRows({ items, columns, itemWidth, gap, renderItem, keyExtractor, filterKey }) {
    const list = useRef(null);
    const anchor = useRef(null);
    const previous = useRef({ columns, filterKey });
    const rows = useMemo(() => {
        const result = [];
        for (let i = 0; i < items.length; i += columns) result.push(items.slice(i, i + columns));
        return result;
    }, [items, columns]);
    const track = useRef(({ viewableItems }) => {
        if (viewableItems.length) anchor.current = viewableItems[0].item[0];
    }).current;
    useEffect(() => {
        const old = previous.current;
        previous.current = { columns, filterKey };
        if (old.filterKey !== filterKey) list.current?.scrollToOffset({ offset: 0, animated: false });
        else if (old.columns !== columns && anchor.current) {
            const index = rows.findIndex(row => row.includes(anchor.current));
            if (index >= 0) list.current?.scrollToIndex({ index, animated: false });
        }
    }, [columns, rows, filterKey]);
    return <FlatList ref={list} data={rows} style={styles.list} keyboardShouldPersistTaps="handled"
        onViewableItemsChanged={track} initialNumToRender={5} windowSize={5} maxToRenderPerBatch={5}
        onScrollToIndexFailed={({ index, averageItemLength }) =>
            list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false })}
        keyExtractor={(row, index) => keyExtractor(row[0], index * columns)}
        renderItem={({ item: row, index }) => <View style={[styles.grid, { gap, paddingBottom: gap }]}>
            {row.map((item, i) => <View key={keyExtractor(item, index * columns + i)} style={{ width: itemWidth }}>
                {renderItem(item, itemWidth, index * columns + i)}
            </View>)}
        </View>} />;
}

const styles = StyleSheet.create({
    list: { flex: 1, width: '100%' },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        width: '100%',
    },
});
