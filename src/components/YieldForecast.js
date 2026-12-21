import React, { useState } from 'react';
import { photos, cropAccent } from './ui/FieldPhoto';
import { Animated, View, Text, StyleSheet } from 'react-native';
import { PlanColors as C, DURATION, useMotionValue } from '../theme';
import { CropIdentity, DisclosureRow, Field, LedgerRow, ReportLedger, Notice, ReportBody, s } from './ui/PlanLayout';
import { getRetailPrice, getRegionName } from '../services/cropPricing';

function fmt(n) { return `$${n.toFixed(2)}`; }

export default function YieldForecast({ crops, gardenProfile, ...body }) {
    const extent = useMotionValue(1, DURATION.yieldBar);
    const [width, setWidth] = useState(0);
    // Extract zip from gardenProfile — try explicit fields first, then regex on user input / address
    const _extractZip = (profile) => {
        if (!profile) return null;
        if (profile.zip)     return String(profile.zip);
        if (profile.zipCode) return String(profile.zipCode);
        if (profile._raw?.zip)     return String(profile._raw.zip);
        if (profile._raw?.zipCode) return String(profile._raw.zipCode);
        // Try regex on the original typed input (embedded by LocationStep)
        const inputMatch = profile._userInput?.match(/\b(\d{5})(?:-\d{4})?\b/);
        if (inputMatch) return inputMatch[1];
        // Try regex on the address string (may contain zip after geocoding)
        const addrMatch = profile.address?.match(/\b(\d{5})(?:-\d{4})?\b/);
        if (addrMatch) return addrMatch[1];
        return null;
    };
    const zipCode = _extractZip(gardenProfile);
    const regionName = getRegionName(zipCode);
    const hasRegion = zipCode && regionName !== 'National';
    // Separate produce crops from flowers / cover crops
    const produceCrops = crops.filter(c =>
        !c.isFlower && c.yieldLow != null && c.yieldHigh != null && c.yieldHigh > 0
    );
    const specialCrops = crops.filter(c => !produceCrops.includes(c));

    // Aggregate totals
    const totalLow  = produceCrops.reduce((s, c) => s + (c.yieldLow  ?? 0), 0);
    const totalHigh = produceCrops.reduce((s, c) => s + (c.yieldHigh ?? 0), 0);
    const totalTarget = produceCrops.reduce((s, c) => s + (c.targetLbs ?? 0), 0);

    // Retail value totals — use full crop-specific prices with regional adjustment
    const valueLow  = produceCrops.reduce((s, c) => {
        const p = getRetailPrice(c.cropId, c.category, zipCode);
        return s + (p != null ? (c.yieldLow ?? 0) * p : 0);
    }, 0);
    const valueHigh = produceCrops.reduce((s, c) => {
        const p = getRetailPrice(c.cropId, c.category, zipCode);
        return s + (p != null ? (c.yieldHigh ?? 0) * p : 0);
    }, 0);

    // Sort by yieldHigh descending for chip grid and table
    const sortedByYield = [...produceCrops].sort((a, b) => (b.yieldHigh ?? 0) - (a.yieldHigh ?? 0));
    const maxYield = sortedByYield[0]?.yieldHigh ?? 1;

    const missing = produceCrops.filter(c => getRetailPrice(c.cropId, c.category, zipCode) == null);
    const priceRange = missing.length === produceCrops.length ? 'Unavailable' : fmt(valueLow) + '–' + fmt(valueHigh);
    return (
        <ReportBody {...body} view="yield" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
            {!produceCrops.length ? <Notice>No yield data available. Select produce crops to see a forecast.</Notice> : (
                <>
                    <ReportLedger photo={photos.crate} width={width} metrics={[
                        ['Estimated harvest', totalLow + '–' + totalHigh + ' lb'],
                        ['Season goal', Math.round(totalTarget) + ' lb'],
                        [missing.length ? 'Retail value · priced crops only' : 'Estimated retail value', priceRange],
                    ]}>
                    <View style={[s.sheet, width < 720 && s.compact]}>
                        <Text style={s.heading}>Harvest by crop</Text>
                        <Text style={[s.caption, s.extra]}>Estimated retail value · sorted by projected harvest</Text>
                        {sortedByYield.map(crop => {
                            const price = getRetailPrice(crop.cropId, crop.category, zipCode);
                            const range = price == null ? 'Unavailable' :
                                fmt(Math.round(crop.yieldLow * price)) + '–' + fmt(Math.round(crop.yieldHigh * price));
                            return (
                                <LedgerRow key={crop.cropId} width={width} cells={[
                                    <CropIdentity crop={crop}>
                                        {crop.targetLbs != null && <Text style={s.caption}>Goal · {crop.targetLbs} lb</Text>}
                                    </CropIdentity>,
                                    <Field label="Projected" value={crop.yieldLow + '–' + crop.yieldHigh + ' lb'}>
                                        <View style={styles.track}>
                                            <Animated.View style={[styles.bar, { width: (100 * crop.yieldHigh / maxYield) + '%',
                                                backgroundColor: cropAccent(crop)[1], transformOrigin: 'left center',
                                                transform: [{ scaleX: extent }] }]} />
                                        </View>
                                    </Field>,
                                    <Field label="Price per lb" value={price != null ? fmt(price) : 'Unavailable'} />,
                                    <Field label="Est. value" value={range} end={width >= 328} />,
                                ]} />
                            );
                        })}
                        <View style={[s.rule, s.entry]}>
                            <Text style={[s.caption, s.flex]}>Bars compare the upper estimates. Crop values round to dollars. Totals use unrounded amounts.</Text>
                        </View>
                        <DisclosureRow title="What affects these estimates?">
                            <Text style={s.body}>Actual harvest depends on soil, light, nutrients, pests, water and growing experience. Use these estimates for planning only. Retail prices use crop values where available and category averages otherwise.</Text>
                        </DisclosureRow>
                    </View>
                    <Text style={s.body}>{hasRegion ? regionName : 'National average'} retail prices · {produceCrops.length} of {crops.length} crops producing</Text>
                    </ReportLedger>
                </>
            )}
            {specialCrops.length > 0 && <Notice>Excluded from weight totals · {specialCrops.map(c => c.cropName).join(', ')}. Flowers and cover crops are tracked separately.</Notice>}
        </ReportBody>
    );
}

const styles = StyleSheet.create({
    track: { height: 6, borderRadius: 3, marginTop: 6, backgroundColor: C.inset, overflow: 'hidden' },
    bar: { height: 6, backgroundColor: C.primaryGreen, borderRadius: 3 },
});
