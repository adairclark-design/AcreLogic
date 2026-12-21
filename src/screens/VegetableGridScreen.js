import { matchesCrop } from '../utils/cropDisplay';
import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { PlanColors as Colors, FontFamily, PlanType as TypeScale, Spacing } from '../theme';
import { Catalog, Workspace, m } from '../components/ui/Market';
import { e } from '../components/ui/Entry';
import cropDbRaw from '../data/crops.json';
import { getCropEarliestActionOffset } from '../services/homeGardenCalculator';
import GlobalNavBar from '../components/GlobalNavBar';
import SharedCropCard from '../components/SharedCropCard';
import QuickShopModal from '../components/QuickShopModal';
import { ActionButton, ResponsiveGrid } from '../components/ui';
import { loadPlanCrops, savePlanCrops } from '../services/persistence';

// ─── Crop Data — sourced from crops.json ─────────────────────────────────────
const CROPS = cropDbRaw.crops
    .map(c => ({
        id: c.id,
        name: c.name,
        variety: c.variety,
        dtm: c.dtm,
        spacing: c.in_row_spacing_in ? `${c.in_row_spacing_in}"` : '—',
        rowSpacing: c.row_spacing_in ? `${c.row_spacing_in}"` : '—',
        type: c.seed_type,
        category: c.category,
        subcategory: c.subcategory,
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
                    <Text style={{ ...TypeScale.title, color: Colors.dangerText, marginBottom: Spacing.sm }}>
                        Component Crashed
                    </Text>
                    <Text selectable style={{ fontSize: 12, color: Colors.dangerText, fontFamily: 'monospace', marginBottom: Spacing.md, backgroundColor: Colors.dangerBg, padding: 10, borderRadius: 6, width: '100%' }}>
                        {this.state.errorMessage}
                    </Text>
                    <ActionButton
                        label="Restart View"
                        variant="plan"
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
    const compact = width < 600;
    const filteredCrops = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return CROPS
            .filter(filterObj.fn)
            .filter(c => matchesCrop(c, q))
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


    return <View style={[m.page, styles.page]}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="VegetableGrid" />
        <Workspace>
            <View style={m.toolbar}>
                <View style={e.flex}>
                    <Text accessibilityRole="header" style={e.title}>Crop library</Text>
                    <Text style={styles.count}>{selCount} selected · {filteredCrops.length} showing</Text>
                </View>
                {fromWorkspace && <ActionButton label={selCount ? 'Done (' + selCount + ')' : 'Select crops'}
                    variant="plan" disabled={!selCount} onPress={() => navigation.goBack()} />}
            </View>
            <Catalog query={searchQuery} setQuery={setSearchQuery} count={filteredCrops.length} category={activeFilterLabel}
                onCategory={({ label, filterFn }) => { setActiveFilterLabel(label); setFilterObj({ fn: filterFn }); }}>
                <ResponsiveGrid virtualized filterKey={activeFilterLabel + '/' + searchQuery}
                    items={filteredCrops} minItemWidth={compact ? 140 : 156} maxColumns={width < 360 ? 1 : 8} gap={12}
                    renderItem={(item, cardWidth) => <SharedCropCard crop={item} cardWidth={cardWidth}
                        selected={selectedCropIds.includes(item.id)} onPress={toggleCrop} onShopPress={handleShopPress} />} />
            </Catalog>
        </Workspace>
        <QuickShopModal visible={!!shopModalData} cropName={shopModalData?.crop?.name}
            priceData={shopModalData?.priceData} onClose={() => setShopModalData(null)} />
    </View>;
}

export default function VegetableGridScreen(props) {
    return (
        <ErrorBoundary>
            <VegetableGridScreenInner {...props} />
        </ErrorBoundary>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: Colors.canvas },
    count: { ...TypeScale.caption, fontFamily: FontFamily.sansSemiBold, color: Colors.textSecondary },
});
