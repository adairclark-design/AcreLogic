import React, { useEffect, useRef } from 'react';
import { Animated, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, animateTiming, DURATION, useReducedMotion } from '../theme';
import { EntryPage, ModeTile, e } from '../components/ui/Entry';
export default function MarketModeSelectScreen({ navigation }) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const stacked = width < 580;

    const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;

    useEffect(() => {
        if (reducedMotion) {
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
            return;
        }
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.screen }, false);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.screen }, false);
    }, [reducedMotion, fadeAnim, slideAnim]);

    return (
        <EntryPage navigation={navigation} insets={insets} maxWidth={880}>
            <Animated.View style={[e.sections, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                <Text accessibilityRole="header" style={[TypeScale.metric, { color: Colors.textPrimary }]}>Plan your farm</Text>
                <View style={stacked ? e.stack : e.columns}>
                    <ModeTile icon="target" title="Revenue Goal Planner" badge="Beta" stacked={stacked}
                        subtitle="Calculate plant counts, spacing and planting dates for a sales target."
                        onPress={() => navigation.navigate('RevenuePlanner')} />
                    <ModeTile icon="map" title="Full Farm Designer" badge="Pro" stacked={stacked}
                        subtitle="Map your fields, schedule beds and track harvests."
                        onPress={() => navigation.navigate('FarmPlanList')} />
                </View>
                <Text style={e.caption}>Switch between Revenue Goal and Full Farm Designer anytime.</Text>
            </Animated.View>
        </EntryPage>
    );
}
