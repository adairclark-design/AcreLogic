import React, { useState, useCallback, useMemo } from 'react';
import {
    View,
    Text,
    TextInput,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    useWindowDimensions,
    Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { Colors, Elevation, FontFamily, Radius, Spacing, TypeScale, Typography } from '../theme';
import cropDbRaw from '../data/crops.json';
import CategorySidebar from '../components/CategorySidebar';
import { getCropEarliestActionOffset } from '../services/homeGardenCalculator';
import GlobalNavBar from '../components/GlobalNavBar';
import SharedCropCard from '../components/SharedCropCard';
import QuickShopModal from '../components/QuickShopModal';
import { ActionButton, BotanicalIcon, ResponsiveGrid } from '../components/ui';
import { loadPlanCrops, savePlanCrops } from '../services/persistence';

// ─── Crop Data — sourced from crops.json ─────────────────────────────────────
const CROPS = cropDbRaw.crops
    .map(c => ({
        id: c.id,
        name: c.name,
        variety: c.variety,
        emoji: c.emoji ?? '🌱',
        dtm: c.dtm,
        spacing: c.in_row_spacing_in ? `${c.in_row_spacing_in}"` : '—',
        rowSpacing: c.row_spacing_in ? `${c.row_spacing_in}"` : '—',
        type: c.seed_type,
        category: c.category,
        season: c.season,
        feedClass: c.feed_class,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

// ─── Frequency tracking (localStorage) ───────────────────────────────────────
const FREQ_KEY = 'acrelogic_crop_frequency';
function loadFrequency() {
    try {
        const parsed = JSON.parse(localStorage.getItem(FREQ_KEY) ?? '{}');
        return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch { return {}; }
}

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, errorMessage: '', errorStack: '' };
    }
    static getDerivedStateFromError(error) {
        return {
            hasError: true,
            errorMessage: error?.message ?? String(error),
            errorStack: error?.stack ?? '',
        };
    }
    componentDidCatch(error, errorInfo) {
        console.error('[VegetableGridScreen] Error caught by boundary:', error, errorInfo);
    }
    render() {
        if (this.state.hasError) {
            return (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'flex-start', backgroundColor: Colors.canvas, padding: Spacing.xl }}>
                    <Text style={{ fontFamily: FontFamily.sansBold, fontSize: Typography.md, color: Colors.dangerText, marginBottom: Spacing.sm }}>
                        Component Crashed
                    </Text>
                    <Text selectable style={{ fontSize: 12, color: Colors.dangerText, fontFamily: 'monospace', marginBottom: Spacing.md, backgroundColor: Colors.dangerBg, padding: 10, borderRadius: 6, width: '100%' }}>
                        {this.state.errorMessage}
                    </Text>
                    <ActionButton
                        label="Restart View"
                        variant="primary"
                        onPress={() => this.setState({ hasError: false, errorMessage: '', errorStack: '' })}
                    />
                </View>
            );
        }
        return this.props.children;
    }
}

function VegetableGridScreenInner({ navigation, route }) {
    const farmProfile = route?.params?.farmProfile ?? null;
    const planId = route?.params?.planId ?? null;
    const fromWorkspace = route?.params?.fromWorkspace ?? false;

    const [filterObj, setFilterObj] = useState({ fn: () => true });
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCropIds, setSelectedCropIds] = useState(() => loadPlanCrops(planId));
    const [cropFrequency, setCropFrequency] = useState({});
    const [activeFilterLabel, setActiveFilterLabel] = useState('All');
    const [shopModalData, setShopModalData] = useState(null);

    useFocusEffect(useCallback(() => {
        setSelectedCropIds(loadPlanCrops(planId));
    }, [planId]));

    React.useEffect(() => {
        setCropFrequency(loadFrequency());
    }, []);

    const toggleCrop = useCallback((cropId) => {
        setSelectedCropIds(prev => {
            const isSelected = prev.includes(cropId);
            const next = isSelected
                ? prev.filter(id => id !== cropId)
                : [...prev, cropId];
            savePlanCrops(planId, next);
            return next;
        });
    }, [planId]);

    const handleShopPress = useCallback((crop, priceData) => {
        setShopModalData({ crop, priceData });
    }, []);

    const { width } = useWindowDimensions();
    const isDesktop = width >= 1024;
    const isNarrow = width < 640;

    const filteredCrops = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return CROPS
            .filter(filterObj.fn)
            .filter(c => !q ||
                c.name.toLowerCase().includes(q) ||
                (c.variety ?? '').toLowerCase().includes(q)
            )
            .sort((a, b) => {
                try {
                    const offsetA = getCropEarliestActionOffset(a);
                    const offsetB = getCropEarliestActionOffset(b);
                    if (offsetA !== offsetB) return offsetA - offsetB;
                } catch { /* defensive */ }
                return (cropFrequency[b.id] ?? 0) - (cropFrequency[a.id] ?? 0) || a.name.localeCompare(b.name);
            });
    }, [filterObj, searchQuery, cropFrequency]);

    const selCount = selectedCropIds.length;

    const renderSearchAndGrid = () => (
        <View style={styles.mainColumn}>
            <View style={[styles.searchRow, isNarrow && styles.searchRowNarrow]}>
                <BotanicalIcon name="search" size={16} color={Colors.textSecondary} />
                <TextInput
                    style={styles.searchInput}
                    placeholder="Search crops or varieties…"
                    placeholderTextColor={Colors.textSecondary}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    clearButtonMode="while-editing"
                />
                {searchQuery.length > 0 && (
                    <TouchableOpacity
                        onPress={() => setSearchQuery('')}
                        style={styles.clearBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Clear search"
                    >
                        <BotanicalIcon name="x" size={16} color={Colors.textSecondary} />
                    </TouchableOpacity>
                )}
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                style={Platform.OS === 'web' ? { overflowY: 'auto', flex: 1 } : { flex: 1 }}
                contentContainerStyle={styles.gridScroll}
                keyboardShouldPersistTaps="handled"
            >
                <ResponsiveGrid
                    items={filteredCrops}
                    keyExtractor={(item) => item.id}
                    minItemWidth={isDesktop ? 156 : 136}
                    minColumns={2}
                    maxColumns={6}
                    gap={12}
                    renderItem={(item, cardWidth) => (
                        <SharedCropCard
                            crop={item}
                            cardWidth={cardWidth}
                            selected={selectedCropIds.includes(item.id)}
                            onPress={toggleCrop}
                            onShopPress={handleShopPress}
                        />
                    )}
                />
            </ScrollView>
        </View>
    );

    return (
        <View style={styles.container}>
            <GlobalNavBar
                navigation={navigation}
                farmProfile={farmProfile}
                planId={planId}
                activeRoute="VegetableGrid"
            />

            {/* Editorial Selection Banner */}
            <View style={[styles.selectionBanner, isNarrow && styles.selectionBannerNarrow]}>
                <View style={styles.selectionBannerLeft}>
                    <Text style={[styles.selectionBannerTitle, isNarrow && styles.selectionBannerTitleNarrow]}>Crop Library</Text>
                    <Text style={styles.selectionBannerSub}>
                        {selCount === 0
                            ? 'Select crops to add them to your farm plan'
                            : `${selCount} crop${selCount !== 1 ? 's' : ''} selected · ${filteredCrops.length} showing`}
                    </Text>
                </View>

                {fromWorkspace ? (
                    <ActionButton
                        label={selCount === 0 ? 'Select crops' : `Done (${selCount})`}
                        variant="primary"
                        disabled={selCount === 0}
                        onPress={() => navigation.goBack()}
                    />
                ) : selCount > 0 ? (
                    <View style={styles.selCountBadge}>
                        <BotanicalIcon name="check-circle" size={14} color={Colors.primaryGreen} />
                        <Text style={styles.selCountBadgeText}>{selCount} selected</Text>
                    </View>
                ) : null}
            </View>

            {isDesktop ? (
                <View style={styles.desktopRow}>
                    <CategorySidebar
                        isMobile={false}
                        activeLabel={activeFilterLabel}
                        onFilterChange={({ label, filterFn }) => {
                            setActiveFilterLabel(label);
                            setFilterObj({ fn: filterFn });
                        }}
                    />
                    {renderSearchAndGrid()}
                </View>
            ) : (
                <View style={{ flex: 1 }}>
                    <CategorySidebar
                        isMobile={true}
                        activeLabel={activeFilterLabel}
                        onFilterChange={({ label, filterFn }) => {
                            setActiveFilterLabel(label);
                            setFilterObj({ fn: filterFn });
                        }}
                    />
                    {renderSearchAndGrid()}
                </View>
            )}

            <QuickShopModal
                visible={!!shopModalData}
                cropName={shopModalData?.crop?.name}
                priceData={shopModalData?.priceData}
                onClose={() => setShopModalData(null)}
            />
        </View>
    );
}

export default function VegetableGridScreen(props) {
    return (
        <ErrorBoundary>
            <VegetableGridScreenInner {...props} />
        </ErrorBoundary>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...Platform.select({
            web: { maxHeight: '100dvh' },
        }),
    },
    selectionBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm + 4,
        backgroundColor: Colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: Spacing.md,
    },
    selectionBannerNarrow: {
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.xs + 4,
        gap: Spacing.sm,
    },
    selectionBannerLeft: {
        flex: 1,
        gap: 2,
    },
    selectionBannerTitle: {
        ...TypeScale.pageTitleMobile,
        color: Colors.primaryGreen,
    },
    selectionBannerTitleNarrow: {
        fontSize: 20,
        lineHeight: 24,
    },
    selectionBannerSub: {
        ...TypeScale.meta,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },
    selCountBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: Colors.selectedBg,
        borderWidth: 1,
        borderColor: Colors.selectedBorder,
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: Radius.full,
    },
    selCountBadgeText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },
    desktopRow: {
        flex: 1,
        flexDirection: 'row',
    },
    mainColumn: {
        flex: 1,
    },
    searchRow: {
        marginHorizontal: Spacing.md,
        marginTop: Spacing.md,
        marginBottom: Spacing.sm,
        borderRadius: Radius.md,
        backgroundColor: Colors.surface,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        gap: 8,
        ...Elevation.subtle,
    },
    searchRowNarrow: {
        marginTop: Spacing.sm,
        marginBottom: Spacing.xs + 2,
    },
    searchInput: {
        flex: 1,
        paddingVertical: 10,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
        ...Platform.select({ web: { outlineStyle: 'none' } }),
    },
    clearBtn: {
        padding: 4,
    },
    gridScroll: {
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.xs,
        paddingBottom: 88,
    },
});
