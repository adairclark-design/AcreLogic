import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, ScrollView, Image as RNImage } from 'react-native';
import { Colors, FontFamily, Radius, Spacing, TypeScale } from '../theme';
import { MEGA_CATEGORIES } from './MegaMenuBar';
import CATEGORY_IMAGES from '../data/categoryImages';
import { BotanicalIcon } from './ui';

export default function CategorySidebar({ activeLabel, onFilterChange, isMobile }) {
    const [openIndex, setOpenIndex] = useState(null);

    const toggleOpen = (idx) => {
        setOpenIndex(prev => prev === idx ? null : idx);
    };

    const selectTop = (cat, idx) => {
        if (cat.subcategories.length === 0) {
            onFilterChange({ label: 'All', filterFn: () => true });
            setOpenIndex(null);
            return;
        }
        toggleOpen(idx);
    };

    const selectSub = (topCat, sub) => {
        onFilterChange({ label: sub.label, filterFn: sub.filter });
    };

    const selectTopAll = (topCat) => {
        onFilterChange({ label: topCat.label, filterFn: topCat.filter });
    };

    // Mobile: Wrapping Pills Layout + Inline Expandable Dropdown
    if (isMobile) {
        return (
            <View style={styles.mobileContainerOuter}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mobilePillsRow}>
                    {MEGA_CATEGORIES.map((cat, idx) => {
                        const isActive = activeLabel === 'All' ? cat.label === 'All' : activeLabel === cat.label || cat.subcategories.some(s => s.label === activeLabel);
                        const isOpen = openIndex === idx;
                        return (
                            <TouchableOpacity
                                key={cat.label}
                                style={[styles.mobilePill, isActive && styles.mobilePillActive, isOpen && styles.mobilePillOpen]}
                                onPress={() => selectTop(cat, idx)}
                            >
                                {CATEGORY_IMAGES[cat.label] ? (
                                    <View style={styles.mobileCategoryImgWrapper}>
                                        <RNImage source={CATEGORY_IMAGES[cat.label]} style={styles.mobileCategoryImg} />
                                    </View>
                                ) : (
                                    <Text style={styles.mobilePillEmoji}>{cat.emoji}</Text>
                                )}
                                <Text style={[styles.mobilePillText, isActive && styles.mobilePillTextActive]}>
                                    {cat.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                {/* Render the open subcategories BELOW the scrolling pills */}
                {openIndex != null && MEGA_CATEGORIES[openIndex]?.subcategories?.length > 0 && (
                    <View style={styles.mobileSubTrayOuter}>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mobileSubTray}>
                            <TouchableOpacity 
                            style={[styles.mobileSubChip, activeLabel === MEGA_CATEGORIES[openIndex]?.label && styles.mobileSubChipActive]} 
                            onPress={() => selectTopAll(MEGA_CATEGORIES[openIndex])}
                        >
                            <Text style={[styles.mobileSubChipText, activeLabel === MEGA_CATEGORIES[openIndex]?.label && styles.mobileSubChipTextActive]}>
                                All {MEGA_CATEGORIES[openIndex]?.label} →
                            </Text>
                        </TouchableOpacity>
                        {MEGA_CATEGORIES[openIndex].subcategories.map(sub => (
                            <TouchableOpacity
                                key={sub.label}
                                style={[styles.mobileSubChip, activeLabel === sub.label && styles.mobileSubChipActive]}
                                onPress={() => selectSub(MEGA_CATEGORIES[openIndex], sub)}
                            >
                                <Text style={[styles.mobileSubChipText, activeLabel === sub.label && styles.mobileSubChipTextActive]}>
                                    {sub.label}
                                </Text>
                            </TouchableOpacity>
                        ))}
                        </ScrollView>
                    </View>
                )}
            </View>
        );
    }

    // Desktop: Left Accordion Sidebar
    return (
        <View style={styles.desktopSidebarWrapper}>
            <ScrollView style={styles.desktopSidebar} showsVerticalScrollIndicator={false}>
                <Text style={styles.sidebarTitle}>Categories</Text>
            {MEGA_CATEGORIES.map((cat, idx) => {
                const isGroupActive = activeLabel === cat.label || cat.subcategories.some(s => s.label === activeLabel);
                const isAllButton = cat.label === 'All';
                const isActiveAll = activeLabel === 'All';
                const isOpen = openIndex === idx;

                return (
                    <View key={cat.label} style={styles.sidebarGroup}>
                        <TouchableOpacity
                            style={[
                                styles.desktopNavRow,
                                (isAllButton && isActiveAll) ? styles.desktopNavRowActive : undefined,
                                (isGroupActive && !isAllButton) ? styles.desktopNavRowGroupActive : undefined,
                            ]}
                            onPress={() => selectTop(cat, idx)}
                        >
                            <View style={styles.navHeaderLeft}>
                                {CATEGORY_IMAGES[cat.label] ? (
                                    <RNImage source={CATEGORY_IMAGES[cat.label]} style={styles.desktopCategoryImg} />
                                ) : (
                                    <Text style={styles.emoji}>{cat.emoji}</Text>
                                )}
                                <Text style={[styles.desktopNavTitle, isGroupActive && !isAllButton && styles.desktopNavTitleActive, isAllButton && isActiveAll && styles.desktopNavTitleActive]}>
                                    {cat.label}
                                </Text>
                            </View>
                            {cat.subcategories.length > 0 && (
                                <View style={[styles.chevronWrap, isOpen && styles.chevronOpen]}>
                                    <BotanicalIcon
                                        name="chevron-right"
                                        size={14}
                                        color={isOpen ? Colors.primaryGreen : Colors.textSecondary}
                                    />
                                </View>
                            )}
                        </TouchableOpacity>

                        {isOpen && cat.subcategories.length > 0 && (
                            <View style={styles.desktopSubList}>
                                <TouchableOpacity
                                    style={[styles.desktopSubItem, activeLabel === cat.label && styles.desktopSubItemActive]}
                                    onPress={() => selectTopAll(cat)}
                                >
                                    <Text style={[styles.desktopSubText, activeLabel === cat.label && styles.desktopSubTextActive]}>
                                        View All {cat.label}
                                    </Text>
                                </TouchableOpacity>
                                {cat.subcategories.map(sub => (
                                    <TouchableOpacity
                                        key={sub.label}
                                        style={[styles.desktopSubItem, activeLabel === sub.label && styles.desktopSubItemActive]}
                                        onPress={() => selectSub(cat, sub)}
                                    >
                                        <Text style={[styles.desktopSubText, activeLabel === sub.label && styles.desktopSubTextActive]}>
                                            {sub.label}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}
                    </View>
                );
            })}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    emoji: { fontSize: 14, marginRight: 4, width: 18, textAlign: 'center', lineHeight: 14 },
    desktopCategoryImg: { width: 22, height: 22, marginRight: 8, borderRadius: 4 },
    
    // --- Mobile Wrappable Pills ---
    mobileCategoryImgWrapper: { width: 20, height: 20, marginRight: 6, justifyContent: 'center', alignItems: 'center' },
    mobileCategoryImg: { width: 20, height: 20, borderRadius: 4 },
    mobileContainerOuter: {
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        paddingVertical: 8,
    },
    mobilePillsRow: {
        flexDirection: 'row',
        paddingHorizontal: Spacing.sm,
        gap: 6,
        alignItems: 'center',
    },
    mobilePill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: Radius.full,
        backgroundColor: Colors.inset,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        minHeight: 36,
    },
    mobilePillActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    mobilePillOpen: {
        backgroundColor: Colors.selectedBg,
        borderColor: Colors.selectedBorder,
    },
    mobilePillEmoji: { fontSize: 13, marginRight: 4 },
    mobilePillText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.primaryGreen,
    },
    mobilePillTextActive: { color: Colors.cream },
    
    mobileSubTrayOuter: {
        backgroundColor: Colors.canvas,
        marginTop: 6,
        borderTopWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    mobileSubTray: {
        paddingVertical: 6,
        paddingHorizontal: Spacing.sm,
        flexDirection: 'row',
        gap: 6,
    },
    mobileSubChip: {
        backgroundColor: Colors.surface,
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: Radius.full,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        minHeight: 36,
        justifyContent: 'center',
    },
    mobileSubChipActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    mobileSubChipText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    mobileSubChipTextActive: { color: Colors.cream },

    // --- Desktop Accordion Sidebar ---
    desktopSidebarWrapper: {
        width: 212,
        maxWidth: 212,
        minWidth: 212,
        flexShrink: 0,
        flexGrow: 0,
        backgroundColor: Colors.surface,
        borderRightWidth: 1,
        borderRightColor: Colors.borderDecorative,
        height: '100%',
    },
    desktopSidebar: {
        flex: 1,
        paddingVertical: Spacing.md,
        paddingHorizontal: Spacing.sm,
    },
    sidebarTitle: {
        ...TypeScale.eyebrow,
        color: Colors.textSecondary,
        paddingHorizontal: 8,
        marginBottom: Spacing.sm,
    },
    sidebarGroup: {
        marginBottom: 2,
    },
    desktopNavRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 6,
        paddingHorizontal: 8,
        borderRadius: Radius.sm,
        minHeight: 36,
        ...(Platform.OS === 'web' ? { cursor: 'pointer', transitionDuration: '0.15s', transitionProperty: 'backgroundColor' } : {}),
    },
    desktopNavRowActive: {
        backgroundColor: Colors.selectedBg,
    },
    desktopNavRowGroupActive: {
        backgroundColor: Colors.inset,
    },
    navHeaderLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
    },
    desktopNavTitle: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 13.5,
        color: Colors.textPrimary,
        lineHeight: 18,
        flexShrink: 1,
    },
    desktopNavTitleActive: {
        fontFamily: FontFamily.sansBold,
        color: Colors.primaryGreen,
    },
    chevronWrap: {
        width: 18,
        height: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    chevronOpen: {
        transform: [{ rotate: '90deg' }],
    },
    desktopSubList: {
        paddingLeft: 30,
        paddingTop: 2,
        paddingBottom: 6,
        gap: 2,
    },
    desktopSubItem: {
        paddingVertical: 6,
        paddingHorizontal: 8,
        borderRadius: Radius.sm,
        minHeight: 36,
        justifyContent: 'center',
        ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
    },
    desktopSubItemActive: {
        backgroundColor: Colors.primaryGreen,
    },
    desktopSubText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12.5,
        color: Colors.textSecondary,
        lineHeight: 16,
    },
    desktopSubTextActive: {
        fontFamily: FontFamily.sansSemiBold,
        color: Colors.cream,
    },
});
