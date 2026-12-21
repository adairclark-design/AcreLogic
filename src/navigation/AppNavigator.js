import React, { useState, useEffect } from 'react';
import { Platform, ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { loadNavigationState, saveNavigationState } from '../services/navigationSync';
import { Colors, DURATION, EASING, useReducedMotion } from '../theme';

import HeroScreen from '../screens/HeroScreen';
import LocationScreen from '../screens/LocationScreen';
import VegetableGridScreen from '../screens/VegetableGridScreen';
import BedWorkspaceScreen from '../screens/BedWorkspaceScreen';
import CropCalendarScreen from '../screens/CropCalendarScreen';
import YieldSummaryScreen from '../screens/YieldSummaryScreen';
import BedMapScreen from '../screens/BedMapScreen';
import HarvestForecastScreen from '../screens/HarvestForecastScreen';
import FieldJournalScreen from '../screens/FieldJournalScreen';
import FarmDesignerScreen from '../screens/FarmDesignerScreen';
import FarmCanvasScreen from '../screens/FarmCanvasScreen';
import FarmSatelliteScreen from '../screens/FarmSatelliteScreen';
import BlockSetupWizard from '../screens/BlockSetupWizard';
import BlockDetailScreen from '../screens/BlockDetailScreen';
import ModeSelectScreen from '../screens/ModeSelectScreen';
import RoleSelectScreen from '../screens/RoleSelectScreen';
import MarketModeSelectScreen from '../screens/MarketModeSelectScreen';
import RevenuePlannerScreen from '../screens/RevenuePlannerScreen';
import FarmPlanListScreen from '../screens/FarmPlanListScreen';
import FamilyPlannerScreen from '../screens/FamilyPlannerScreen';
import GardenSpacePlannerScreen from '../screens/GardenSpacePlannerScreen';
import PricingScreen from '../screens/PricingScreen';
import SuccessScreen from '../screens/SuccessScreen';
import SeedOrderScreen from '../screens/SeedOrderScreen';
import VisualBedLayoutScreen from '../screens/VisualBedLayoutScreen';
import BedDesignerSetupScreen from '../screens/BedDesignerSetupScreen';
import DashboardScreen from '../screens/DashboardScreen';
import GardenHealthScreen from '../screens/GardenHealthScreen';
import EditFarmProfileScreen from '../screens/EditFarmProfileScreen';

const Stack = createStackNavigator();

// ─── Initial route helper ────────────────────────────────────────────────────
// Client-side `?tier=` params and `acrelogic_pending_tier` no longer auto-route
// to SuccessScreen or grant entitlements. Clear any stale legacy flag safely.
function getInitialRoute() {
    if (Platform.OS !== 'web') return 'Hero';
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('acrelogic_pending_tier');
        }
    } catch {}
    return 'Hero';
}

function isStripeReturn() {
    return false;
}

const INITIAL_ROUTE = getInitialRoute();

const LINKING_CONFIG = {
    prefixes: ['https://acrelogic.pages.dev', 'acrelogic://'],
    config: {
        screens: {
            Hero: '',
            RoleSelector: 'role',
            MarketModeSelector: 'market-mode',
            ModeSelector: 'mode',
            Location: 'location',
            FarmPlanList: 'plans',
            Dashboard: 'overview',
            FarmDesigner: 'farm',
            FarmSatellite: 'satellite',
            FarmCanvas: 'canvas',
            BlockSetupWizard: 'block-setup',
            BlockDetail: 'block',
            BedWorkspace: 'bed',
            BedMap: 'bed-map',
            VisualBedLayout: 'bed-layout',
            BedDesignerSetup: 'bed-designer',
            VegetableGrid: 'crops',
            GardenHealth: 'garden-health',
            SeedOrder: 'seeds',
            CropCalendar: 'calendar',
            FieldJournal: 'journal',
            YieldSummary: 'yield',
            HarvestForecast: 'forecast',
            RevenuePlanner: 'revenue',
            FamilyPlanner: 'family',
            GardenSpacePlanner: 'garden-space',
            Pricing: 'pricing',
            Success: 'success',
            EditFarmProfile: 'profile',
        },
    },
};

export default function AppNavigator() {
    const [isReady, setIsReady] = useState(false);
    const [initialState, setInitialState] = useState(undefined);
    const reducedMotion = useReducedMotion();

    useEffect(() => {
        const restoreState = async () => {
            try {
                // Skip restoring saved nav state on Stripe return.
                // If we did restore it, the old PricingScreen stack would render
                // on top of SuccessScreen, pushing the user back to where they came from.
                if (!isStripeReturn()) {
                    const state = await loadNavigationState();
                    if (state) setInitialState(state);
                }
            } finally {
                setIsReady(true);
            }
        };
        restoreState();
    }, []);

    if (!isReady) {
        return (
            <View style={{ flex: 1, backgroundColor: Colors.canvas, justifyContent: 'center', alignItems: 'center' }}>
                <ActivityIndicator size="large" color={Colors.primaryGreen} accessibilityLabel="Loading AcreLogic" />
            </View>
        );
    }

    return (
        <NavigationContainer
            linking={LINKING_CONFIG}
            initialState={initialState}
            onStateChange={saveNavigationState}
        >
            <Stack.Navigator
                initialRouteName={INITIAL_ROUTE}
                screenOptions={{
                    headerShown: false,
                    cardStyle: { backgroundColor: Colors.canvas },
                    animationEnabled: !reducedMotion,
                    transitionSpec: {
                        open: {
                            animation: 'timing',
                            config: {
                                duration: reducedMotion ? 0 : DURATION.screen,
                                easing: EASING.standard,
                            },
                        },
                        close: {
                            animation: 'timing',
                            config: {
                                duration: reducedMotion ? 0 : DURATION.screen,
                                easing: EASING.exit,
                            },
                        },
                    },
                    cardStyleInterpolator: ({ current }) => ({
                        cardStyle: reducedMotion
                            ? { opacity: 1 }
                            : {
                                opacity: current.progress,
                                transform: [
                                    {
                                        translateX: current.progress.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: [24, 0],
                                        }),
                                    },
                                ],
                            },
                    }),
                    gestureEnabled: true,
                    gestureDirection: 'horizontal',
                }}
            >
                <Stack.Screen name="Hero" component={HeroScreen} />
                <Stack.Screen name="RoleSelector" component={RoleSelectScreen} />
                <Stack.Screen name="MarketModeSelector" component={MarketModeSelectScreen} />
                <Stack.Screen name="RevenuePlanner" component={RevenuePlannerScreen} />
                <Stack.Screen name="FarmPlanList" component={FarmPlanListScreen} />
                <Stack.Screen name="ModeSelector" component={ModeSelectScreen} />
                <Stack.Screen name="FamilyPlanner" component={FamilyPlannerScreen} />
                <Stack.Screen name="GardenSpacePlanner" component={GardenSpacePlannerScreen} />
                <Stack.Screen name="Pricing" component={PricingScreen} />
                <Stack.Screen name="Success" component={SuccessScreen} />
                <Stack.Screen name="Location" component={LocationScreen} />
                <Stack.Screen name="VegetableGrid" component={VegetableGridScreen} />
                <Stack.Screen name="BedWorkspace" component={BedWorkspaceScreen} />
                <Stack.Screen name="CropCalendar" component={CropCalendarScreen} />
                <Stack.Screen name="YieldSummary" component={YieldSummaryScreen} />
                <Stack.Screen name="BedMap" component={BedMapScreen} />
                <Stack.Screen name="HarvestForecast" component={HarvestForecastScreen} />
                <Stack.Screen name="FieldJournal" component={FieldJournalScreen} />
                <Stack.Screen name="FarmDesigner" component={FarmDesignerScreen} />
                <Stack.Screen name="FarmCanvas" component={FarmCanvasScreen} />
                <Stack.Screen name="FarmSatellite" component={FarmSatelliteScreen} />
                <Stack.Screen name="BlockSetupWizard" component={BlockSetupWizard} />
                <Stack.Screen name="BlockDetail" component={BlockDetailScreen} />
                <Stack.Screen name="SeedOrder" component={SeedOrderScreen} />
                <Stack.Screen name="VisualBedLayout" component={VisualBedLayoutScreen} />
                <Stack.Screen name="BedDesignerSetup" component={BedDesignerSetupScreen} />
                <Stack.Screen name="Dashboard" component={DashboardScreen} />
                <Stack.Screen name="GardenHealth" component={GardenHealthScreen} />
                <Stack.Screen name="EditFarmProfile" component={EditFarmProfileScreen} />
            </Stack.Navigator>
        </NavigationContainer>

    );
}
