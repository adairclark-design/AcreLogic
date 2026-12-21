import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, Linking, Platform, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Elevation, FontFamily, Radius, Spacing, TypeScale } from '../theme';
import { BotanicalIcon } from './ui';
import { buildCartUrl } from '../services/seedCostOptimizer';

const VENDOR_COLORS = {
    Johnnys: Colors.sun,
    BakerCreek: Colors.buy,
    Territorial: Colors.primaryGreen,
};

const VENDOR_NAMES = {
    Johnnys: "Johnny's Seeds",
    BakerCreek: 'Baker Creek',
    Territorial: 'Territorial Seed',
};

export default function QuickShopModal({ visible, cropName, priceData, onClose }) {
    const insets = useSafeAreaInsets();
    if (!visible || !priceData) return null;

    const handleBuy = (vendor) => {
        const url = buildCartUrl(vendor, [priceData.cropId]);
        if (Platform.OS === 'web') {
            window.open(url, '_blank', 'noopener,noreferrer');
        } else {
            Linking.openURL(url);
        }
        onClose();
    };

    return (
        <Modal
            visible={visible}
            transparent={true}
            animationType="none"
            onRequestClose={onClose}
        >
            <View style={styles.overlay}>
                <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
                <View
                    style={[
                        styles.panel,
                        {
                            paddingBottom: Math.max(insets.bottom + 16, Platform.OS === 'web' ? 32 : 40),
                            paddingLeft: Math.max(Spacing.xl, insets.left),
                            paddingRight: Math.max(Spacing.xl, insets.right),
                        },
                    ]}
                >
                    <View style={styles.dragHandle} />
                    <ScrollView
                        style={styles.panelScroll}
                        contentContainerStyle={styles.panelScrollContent}
                        showsVerticalScrollIndicator={false}
                    >
                        <View style={styles.titleRow}>
                            <BotanicalIcon name="shopping-bag" size={20} color={Colors.primaryGreen} />
                            <Text style={styles.title}>Shop {cropName} Seeds</Text>
                        </View>
                        <Text style={styles.subtitle}>Direct vendor links open securely in a new tab.</Text>

                        <View style={styles.vendorList}>
                            {['Johnnys', 'BakerCreek', 'Territorial'].map(vendor => {
                                const vData = priceData.vendors[vendor];
                                if (!vData) return null;

                                const isOOS = !vData.stock;
                                const hasPrice = vData.price > 0;

                                return (
                                    <View key={vendor} style={styles.vendorRow}>
                                        <View style={styles.vendorInfo}>
                                            <View style={[styles.vendorDot, { backgroundColor: VENDOR_COLORS[vendor] }]} />
                                            <Text style={styles.vendorName}>{VENDOR_NAMES[vendor]}</Text>
                                        </View>

                                        <View style={styles.vendorAction}>
                                            {!hasPrice ? (
                                                <Text style={styles.oosText}>Unavailable</Text>
                                            ) : isOOS ? (
                                                <Text style={styles.oosText}>Out of Stock</Text>
                                            ) : (
                                                <TouchableOpacity
                                                    style={[styles.buyBtn, { backgroundColor: VENDOR_COLORS[vendor] }]}
                                                    onPress={() => handleBuy(vendor)}
                                                    activeOpacity={0.85}
                                                >
                                                    <Text style={[
                                                        styles.buyBtnText,
                                                        vendor === 'Johnnys' && { color: Colors.textPrimary },
                                                    ]}>
                                                        Buy ~${vData.price.toFixed(2)}
                                                    </Text>
                                                </TouchableOpacity>
                                            )}
                                        </View>
                                    </View>
                                );
                            })}
                        </View>

                        <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                            <Text style={styles.closeBtnText}>Cancel</Text>
                        </TouchableOpacity>

                        <Text style={styles.disclaimerText}>
                            * Prices shown are approximate categorical market averages.
                        </Text>
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    backdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: Colors.scrim,
    },
    panel: { width:"100%", maxWidth:540, alignSelf:"center",
        backgroundColor: Colors.surface,
        borderTopLeftRadius: Radius.xl,
        borderTopRightRadius: Radius.xl,
        paddingTop: Spacing.lg,
        maxHeight: Platform.OS === 'web' ? '90dvh' : '90%',
        alignItems: 'center',
        borderTopWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.modal,
    },
    panelScroll: {
        width: '100%',
    },
    panelScrollContent: {
        alignItems: 'center',
        paddingBottom: Spacing.xs,
    },
    dragHandle: {
        width: 40,
        height: 4,
        backgroundColor: Colors.borderDecorative,
        borderRadius: 2,
        marginBottom: Spacing.lg,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 4,
    },
    title: {
        ...TypeScale.sectionHeading,
        fontFamily: FontFamily.display,
        fontSize: 22,
        color: Colors.primaryGreen,
    },
    subtitle: {
        ...TypeScale.meta,
        color: Colors.textSecondary,
        marginBottom: Spacing.xl,
    },
    vendorList: {
        width: '100%',
        maxWidth: 460,
        gap: Spacing.sm + 2,
        marginBottom: Spacing.lg,
    },
    vendorRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: Spacing.md,
        backgroundColor: Colors.canvas,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    vendorInfo: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    vendorDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
    },
    vendorName: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 15,
        color: Colors.textPrimary,
    },
    vendorAction: {
        minWidth: 100,
        alignItems: 'flex-end',
    },
    oosText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 13,
        color: Colors.textSecondary,
        fontStyle: 'italic',
        paddingVertical: 8,
    },
    buyBtn: { minHeight:44, justifyContent:"center",
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: Radius.full,
    },
    buyBtnText: {
        fontFamily: FontFamily.sansBold,
        color: Colors.textInverse,
        fontSize: 13,
        fontVariant: ['tabular-nums'],
    },
    closeBtn: { minHeight:44, justifyContent:"center",
        paddingVertical: 10,
        paddingHorizontal: 24,
    },
    closeBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        color: Colors.textSecondary,
        fontSize: 14,
    },
    disclaimerText: {
        fontSize: 11,
        fontFamily: FontFamily.sansRegular,
        color: Colors.textSecondary,
        textAlign: 'center',
        marginTop: 8,
    },
});
