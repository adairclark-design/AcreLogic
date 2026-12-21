import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Colors, PlanType } from '../theme';

/**
 * Global ErrorBoundary to catch rendering crashes and prevent
 * the application from resulting in a blank white screen.
 */
export default class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error) {
        // Update state so the next render will show the fallback UI.
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        // You can also log the error to an error reporting service like Sentry here
        console.error("ErrorBoundary caught an error", error, errorInfo);
        this.setState({ errorInfo });
    }

    handleReset = () => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem('acrelogic_nav_state');
            }
        } catch {}
        this.setState({ hasError: false, error: null, errorInfo: null });
        if (this.props.onReset) {
            this.props.onReset();
        }
    }

    render() {
        if (this.state.hasError) {
            return (
                <ScrollView style={styles.page} contentContainerStyle={styles.center}>
                    <View style={styles.card}>
                        <Text accessibilityRole="alert" style={styles.title}>This view couldn’t load</Text>
                        <Text style={styles.body}>Return to the start to reopen your plan. This clears the last screen you visited and keeps your saved plans.</Text>
                        {typeof __DEV__ !== 'undefined' && __DEV__ && (
                            <Text selectable style={styles.details}>{String(this.state.error)}{this.state.errorInfo?.componentStack}</Text>
                        )}
                        <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={this.handleReset}>
                            <Text style={styles.label}>Return to start</Text>
                        </TouchableOpacity>
                    </View>
                </ScrollView>
            );
        }
        return this.props.children;
    }
}

const styles = StyleSheet.create({
    page: { flex:1, backgroundColor:Colors.canvas },
    center: { flexGrow:1, padding:24, alignItems:'center', justifyContent:'center' },
    card: { width:'100%', maxWidth:480, padding:24, borderRadius:12, gap:16,
        borderColor:Colors.borderDecorative, borderWidth:1, backgroundColor:Colors.surface },
    title: { ...PlanType.title, color:Colors.textPrimary },
    body: { ...PlanType.body, color:Colors.textSecondary },
    details: { ...PlanType.caption, color:Colors.dangerText },
    button: { minHeight:48, alignItems:'center', justifyContent:'center', borderRadius:8, backgroundColor:Colors.primaryGreen },
    label: { ...PlanType.action, color:Colors.textInverse },
});
