import { DURATION } from '../theme';
import BotanicalIcon from './ui/BotanicalIcon';
/**
 * BedNoteModal
 * ════════════
 * A lightweight aux popup triggered by long-pressing any bed tile.
 * - Writes directly to the Field Journal via saveJournalEntry()
 * - Auto-stamps date, time, and GPS location (if available)
 * - Appears as an overlay card — doesn't navigate away from the current screen
 *
 * Usage:
 *   <BedNoteModal
 *     visible={!!noteBed}
 *     bedNum={noteBed}          // 1–8 or null
 *     onClose={() => setNoteBed(null)}
 *   />
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, StyleSheet,
    Modal, KeyboardAvoidingView, Platform, Animated, ActivityIndicator, ScrollView,
} from 'react-native';
import { Colors, Elevation, FontFamily, Shadows, Spacing, Radius, Typography, animateTiming, useReducedMotion } from '../theme';
import { saveJournalEntry } from '../services/persistence';

// ── Location helper ───────────────────────────────────────────────────────────
function getLocationString() {
    return new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            return resolve(null);
        }
        const timeout = setTimeout(() => resolve(null), 4000);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                clearTimeout(timeout);
                const lat = pos.coords.latitude.toFixed(5);
                const lon = pos.coords.longitude.toFixed(5);
                resolve(`${lat}, ${lon}`);
            },
            () => { clearTimeout(timeout); resolve(null); },
            { timeout: 3500, maximumAge: 60000 }
        );
    });
}

function formatNow() {
    const d = new Date();
    return d.toLocaleString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit',
    });
}

const OBSERVATION_CHIPS = ['Pest', 'Irrigation', 'Harvest', 'Frost', 'Weeding'];

// ─── Component ─────────────────────────────────────────────────────────────────
export default function BedNoteModal({ visible, planId, bedNum, blockName, onClose }) {
    const [text, setText] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [locationStr, setLocationStr] = useState(null);
    const [fetchingLoc, setFetchingLoc] = useState(false);
    const [keyboardOffset, setKeyboardOffset] = useState(0);

    const reducedMotion = useReducedMotion();
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 40)).current;
    const opacityAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const inputRef = useRef(null);

    // On web, listen to visualViewport resize/scroll so the bottom sheet stays above the soft keyboard
    useEffect(() => {
        if (!visible || Platform.OS !== 'web') {
            setKeyboardOffset(0);
            return;
        }
        const vv = typeof window !== 'undefined' ? window.visualViewport : null;
        if (!vv) return;
        const updateOffset = () => {
            const offset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
            setKeyboardOffset(offset);
        };
        updateOffset();
        vv.addEventListener('resize', updateOffset);
        vv.addEventListener('scroll', updateOffset);
        return () => {
            vv.removeEventListener('resize', updateOffset);
            vv.removeEventListener('scroll', updateOffset);
            setKeyboardOffset(0);
        };
    }, [visible]);

    const handleInsertChip = useCallback((chip) => {
        setText(prev => {
            const trimmedEnd = prev.trimEnd();
            const addition = `[${chip}] `;
            if (!trimmedEnd) return addition;
            if (trimmedEnd.endsWith(`[${chip}]`)) return prev;
            return `${trimmedEnd}\n${addition}`;
        });
        inputRef.current?.focus();
    }, []);

    // Fetch location and animate in when modal opens
    useEffect(() => {
        if (!visible) return;
        setText('');
        setSaved(false);
        setLocationStr(null);

        // Animate in
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.modal }, reducedMotion);
        animateTiming(opacityAnim, { toValue: 1, duration: DURATION.accordion }, reducedMotion, () => {
            setTimeout(() => inputRef.current?.focus(), 50);
        });

        // Grab location in background
        setFetchingLoc(true);
        getLocationString().then(loc => {
            setLocationStr(loc);
            setFetchingLoc(false);
        });
    }, [visible]);

    const animateOut = useCallback((afterCb) => {
        animateTiming(slideAnim, { toValue: 40, duration: DURATION.accordion }, reducedMotion);
        animateTiming(opacityAnim, { toValue: 0, duration: DURATION.sheet }, reducedMotion, () => {
            slideAnim.setValue(reducedMotion ? 0 : 40);
            opacityAnim.setValue(0);
            afterCb?.();
        });
    }, [reducedMotion, slideAnim, opacityAnim]);

    const handleClose = useCallback(() => {
        animateOut(onClose);
    }, [animateOut, onClose]);

    const handleSave = useCallback(async () => {
        const trimmed = text.trim();
        if (!trimmed || saving) return;
        setSaving(true);

        try {
            // Build note text with auto-stamp footer
            const stamp = [
                `${formatNow()}`,
                locationStr ? `${locationStr}` : null,
            ].filter(Boolean).join('  ·  ');

            const fullText = `${trimmed}\n\n${stamp}`;
            const bedTag = bedNum ? `${blockName ? blockName + ' — ' : ''}Bed ${bedNum}` : 'General';

            saveJournalEntry({ planId, bedTag, text: fullText });
            setSaved(true);

            // Brief success flash then close
            setTimeout(() => {
                animateOut(onClose);
            }, 900);
        } catch (e) {
            console.error('[BedNoteModal] save failed:', e);
        } finally {
            setSaving(false);
        }
    }, [text, saving, planId, blockName, bedNum, locationStr, animateOut, onClose]);

    if (!visible) return null;

    const bedLabel = bedNum ? `${blockName ? blockName + ' — ' : ''}Bed ${bedNum}` : 'General';

    return (
        <Modal
            transparent
            animationType="none"
            visible={visible}
            onRequestClose={handleClose}
            statusBarTranslucent
        >
            {/* Scrim */}
            <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={handleClose} />

            {/*
              * On web: KAV with behavior='height' collapses the container when keyboard appears,
              * pushing the card offscreen. Web browsers handle keyboard scrolling natively,
              * so we skip KAV entirely and anchor the card with position:fixed at the bottom.
              * On native: use behavior='padding' to lift the card above the keyboard.
              */}
            <KeyboardAvoidingView
                style={styles.positioner}
                behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
                enabled={Platform.OS !== 'web'}
                pointerEvents="box-none"
            >
                <Animated.View
                    style={[
                        styles.card,
                        Platform.OS === 'web' && styles.cardWeb,
                        Platform.OS === 'web' && keyboardOffset > 0 && { bottom: keyboardOffset },
                        Shadows.drawer,
                        { opacity: opacityAnim, transform: [{ translateY: slideAnim }] },
                    ]}
                >
                    {/* Handle */}
                    <View style={styles.handle} />

                    <ScrollView
                        style={styles.bodyScroll}
                        contentContainerStyle={styles.bodyScrollContent}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                    >
                        {/* Header */}
                        <View style={styles.header}>
                            <View style={styles.headerLeft}>
                                <BotanicalIcon name="book-open" color={Colors.primaryGreen} />
                                <View style={{flexShrink:1}}>
                                    <Text style={styles.headerTitle}>Field Note</Text>
                                    <Text style={styles.headerMeta}>
                                        {bedLabel}  ·  {formatNow()}
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity
                                style={styles.closeBtn} accessibilityLabel="Close field note" accessibilityRole="button"
                                onPress={handleClose}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <BotanicalIcon name="x" color={Colors.primaryGreen} />
                            </TouchableOpacity>
                        </View>

                        {/* Location stamp */}
                        <View style={styles.locationRow}>
                            <BotanicalIcon name="map-pin" color={Colors.primaryGreen} />
                            {fetchingLoc ? (
                                <ActivityIndicator size="small" color={Colors.primaryGreen} style={{ marginLeft: 4 }} />
                            ) : (
                                <Text style={styles.locationText}>
                                    {locationStr ?? 'Location unavailable'}
                                </Text>
                            )}
                        </View>

                        {/* Quick-tap observation chips */}
                        <View style={styles.chipRow}>
                            {OBSERVATION_CHIPS.map(chip => (
                                <TouchableOpacity
                                    key={chip}
                                    style={styles.chip}
                                    onPress={() => handleInsertChip(chip)}
                                    activeOpacity={0.75}
                                >
                                    <Text style={styles.chipText}>{chip}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {/* Text input */}
                        <TextInput
                            ref={inputRef} accessibilityLabel="Bed observation"
                            style={styles.input}
                            value={text}
                            onChangeText={setText}
                            placeholder="What did you observe? Pests, growth, soil notes, weather…"
                            placeholderTextColor={Colors.mutedText}
                            multiline
                            maxLength={600}
                            textAlignVertical="top"
                        />

                        {/* Actions */}
                        <View style={styles.actions}>
                            <TouchableOpacity style={styles.cancelBtn} onPress={handleClose}>
                                <Text style={styles.cancelText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.saveBtn,
                                    (!text.trim() || saving) && styles.saveBtnDisabled,
                                    saved && styles.saveBtnSaved,
                                ]}
                                onPress={handleSave}
                                disabled={!text.trim() || saving}
                            >
                                <Text style={styles.saveText}>
                                    {saved ? 'Saved to journal' : saving ? 'Saving…' : 'Save to journal'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </Animated.View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    scrim: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: Colors.scrim,
    },
    positioner: {
        flex: 1,
        justifyContent: 'flex-end',
        pointerEvents: 'box-none',
    },
    card: { width:"100%", maxWidth:640, alignSelf:"center",
        backgroundColor: Colors.surface,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: Spacing.lg,
        paddingBottom: Platform.OS === 'ios' ? 36 : 24,
        maxHeight: '85%',
        borderTopWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.modal,
    },
    // On web: hard-pinned to bottom of viewport using fixed positioning.
    // env(safe-area-inset-bottom) handles notch devices. Avoid static transform
    // here so it does not conflict with the Animated translateY transform.
    cardWeb: {
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        maxWidth: 640,
        maxHeight: '85dvh',
        marginHorizontal: 'auto',
        paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
        zIndex: 9999,
    },
    bodyScroll: {
        flexGrow: 0,
    },
    bodyScrollContent: {
        paddingBottom: 6,
    },
    handle: {
        width: 36, height: 4,
        backgroundColor: Colors.inset,
        borderRadius: 2, alignSelf: 'center',
        marginTop: 10, marginBottom: 14,
    },
    header: {
        flexDirection: 'row', alignItems: 'center',
        justifyContent: 'space-between', marginBottom: Spacing.sm,
    },
    headerLeft: { flex:1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    headerIcon: { fontSize: 22 },
    headerTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        color: Colors.primaryGreen,
    },
    headerMeta: { fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.textSecondary, marginTop: 1 },
    closeBtn: {
        width: 44, height: 44, borderRadius: 8,
        backgroundColor: Colors.inset,
        alignItems: 'center', justifyContent: 'center',
    },
    closeBtnText: { fontSize: 13, color: Colors.mutedText, fontWeight: Typography.bold },

    locationRow: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: Colors.inset,
        borderRadius: Radius.sm, paddingVertical: 6,
        paddingHorizontal: 10, marginBottom: Spacing.sm, gap: 4,
    },
    locationIcon: { fontSize: 11 },
    locationText: { fontSize: 12, color: Colors.mutedText, flex: 1 },

    chipRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginBottom: Spacing.sm,
    },
    chip: { minHeight:44, justifyContent:"center",
        paddingVertical: 6,
        paddingHorizontal: 11,
        borderRadius: Radius.full,
        backgroundColor: Colors.inset,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        minHeight: 32,
        justifyContent: 'center',
    },
    chipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },

    input: {
        borderWidth: 1.5, borderColor: Colors.borderControl,
        borderRadius: Radius.sm, padding: Spacing.sm + 2,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16, color: Colors.textPrimary,
        // Fixed height on web prevents the card from reflowing when keyboard opens,
        // which was causing the card to jump off the bottom of the screen.
        ...Platform.select({
            web: { height: 116 },
            default: { minHeight: 110, maxHeight: 180 },
        }),
        backgroundColor: Colors.surface, marginBottom: Spacing.sm,
    },

    actions: { flexDirection: 'row', gap: Spacing.sm },
    cancelBtn: { minHeight:44, justifyContent:"center",
        flex: 1, minHeight: 44, paddingVertical: 12, borderRadius: Radius.md,
        borderWidth: 1.5, borderColor: Colors.borderControl,
        alignItems: 'center', justifyContent: 'center',
    },
    cancelText: { fontFamily: FontFamily.sansSemiBold, color: Colors.textSecondary, fontSize: 14 },
    saveBtn: { minHeight:44, justifyContent:"center",
        flex: 2, minHeight: 44, paddingVertical: 12, borderRadius: Radius.md,
        backgroundColor: Colors.primaryGreen, alignItems: 'center', justifyContent: 'center',
    },
    saveBtnDisabled: { opacity: 0.4 },
    saveBtnSaved: { backgroundColor: Colors.successText },
    saveText: { fontFamily: FontFamily.sansBold, color: Colors.cream, fontSize: 14 },
});
