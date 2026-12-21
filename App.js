import 'react-native-gesture-handler';
import '@expo/metro-runtime';
import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, Text, TouchableOpacity, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Colors, PlanType } from './src/theme';
import AppNavigator from './src/navigation/AppNavigator';
import { getActiveTier, resetTierForTesting, setActiveTier, TIER } from './src/services/tierLimits';
import ErrorBoundary from './src/components/ErrorBoundary';
import { hydrateSeedPrices } from './src/services/seedPriceStore';

// ─── Dev-only: detect ?dev=1 in URL (dev builds + web only) ──────────────────
const IS_DEV_BUILD = typeof __DEV__ !== 'undefined' && __DEV__;
const IS_DEV_MODE = IS_DEV_BUILD && Platform.OS === 'web' && typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('dev') === '1';

function DevResetBanner() {
    const [tier, setTier] = useState(getActiveTier());
    if (!IS_DEV_MODE) return null;

    const handleReset = () => {
        resetTierForTesting();
        setTier(getActiveTier());
        // Reload without the dev param to get a clean re-init
        if (typeof window !== 'undefined') {
            window.location.href = window.location.pathname + '?dev=1';
        }
    };

    const handleSetPremium = () => {
        setActiveTier(TIER.PREMIUM);
        setTier(getActiveTier());
    };

    return (
        <View style={devStyles.banner}>
            <Text style={devStyles.label}>DEV · tier <Text style={devStyles.tier}>{tier}</Text></Text>
            <View style={devStyles.btnRow}>
                <TouchableOpacity style={devStyles.btn} onPress={handleReset}>
                    <Text style={devStyles.btnText}>Reset → FREE</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[devStyles.btn, { backgroundColor: Colors.primaryGreen }]} onPress={handleSetPremium}>
                    <Text style={devStyles.btnText}>Set PREMIUM</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

const devStyles = StyleSheet.create({
    banner: {
        backgroundColor: Colors.hudSurface,
        paddingTop: Platform.OS === 'web' ? 6 : 44,
        paddingBottom: 6,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        zIndex: 9999,
        gap: 8,
    },
    label:   { color: Colors.hudMuted, fontSize: 11, fontFamily: 'monospace' },
    tier:    { color: Colors.hudActive, fontWeight: '700' },
    btnRow:  { flexDirection: 'row', gap: 6 },
    btn:     { backgroundColor: Colors.dangerText, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3 },
    btnText: { color: Colors.textInverse, fontSize: 11, fontWeight: '700' },
});

function OfflineBanner() {
    const [offline, setOffline] = useState(
        Platform.OS === 'web' && typeof navigator !== 'undefined' ? !navigator.onLine : false
    );

    React.useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onOffline = () => setOffline(true);
        const onOnline = () => setOffline(false);
        window.addEventListener('offline', onOffline);
        window.addEventListener('online', onOnline);
        return () => {
            window.removeEventListener('offline', onOffline);
            window.removeEventListener('online', onOnline);
        };
    }, []);

    if (!offline) return null;
    return (
        <View style={offlineStyles.banner} accessibilityRole="alert">
            <Text style={offlineStyles.text}>Offline · Saved plans are available on this device.</Text>
        </View>
    );
}

const offlineStyles = StyleSheet.create({
    banner: {
        backgroundColor: Colors.warningBg,
        paddingVertical: 5,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9998,
    },
    text: {
        ...PlanType.caption, color: Colors.warningText,
    },
});

export default function App() {
    // Load bundled static faces without blocking initial render (safe system fallback on slow/failed load).
    useFonts({
        Fraunces_600SemiBold: require('./assets/fonts/Fraunces_600SemiBold.ttf'),
        PlusJakartaSans_400Regular: require('./assets/fonts/PlusJakartaSans_400Regular.ttf'),
        PlusJakartaSans_500Medium: require('./assets/fonts/PlusJakartaSans_500Medium.ttf'),
        PlusJakartaSans_600SemiBold: require('./assets/fonts/PlusJakartaSans_600SemiBold.ttf'),
        PlusJakartaSans_700Bold: require('./assets/fonts/PlusJakartaSans_700Bold.ttf'),
        // Self-hosted Feather font avoids Cloudflare Pages dropping node_modules/ paths
        feather: require('./assets/fonts/Feather.ttf'),
    });

    React.useEffect(() => {
        hydrateSeedPrices();
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.storage?.persist) {
            navigator.storage.persist().catch(() => {});
        }
    }, []);

    return (
        <ErrorBoundary>
            <SafeAreaProvider>
                <StatusBar style="light" />
                <DevResetBanner />
                <OfflineBanner />
                <AppNavigator />
            </SafeAreaProvider>
        </ErrorBoundary>
    );
}
