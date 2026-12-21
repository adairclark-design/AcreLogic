import { useIsFocused } from '@react-navigation/native';
import { DURATION, EASING, NATIVE_DRIVER } from '../theme';
/**
 * AIAdvisorWidget
 * ================
 * A floating "Max" chat button that expands into a full chat panel.
 * Context-aware: knows the user's current crops, frost dates, and bed plan.
 *
 * Usage:
 *   <AIAdvisorWidget farmProfile={farmProfile} selectedCrops={crops} bedSuccessions={beds} />
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, TextInput, Animated,
    ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform,
    useWindowDimensions,
} from 'react-native';
import { Colors, Elevation, FontFamily, Spacing, Radius, animateTiming, useReducedMotion } from '../theme';
import { BotanicalIcon } from './ui';
import { askAdvisor, getStarterQuestions, askAdvisorWithImage } from '../services/aiAdvisorService';

// ─── Message Bubble ───────────────────────────────────────────────────────────
const MessageBubble = ({ message }) => {
    const isUser = message.role === 'user';
    return (
        <View style={[styles.bubbleRow, isUser && styles.bubbleRowUser]}>
            {!isUser && <BotanicalIcon name="message-circle" color={Colors.primaryGreen} />}
            <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleMax]}>
                <Text style={[styles.bubbleText, isUser && styles.bubbleTextUser]}>
                    {message.content}
                </Text>
            </View>
        </View>
    );
};

// ─── Typing Indicator ─────────────────────────────────────────────────────────
const TypingIndicator = () => {
    const reduced = useReducedMotion();
    const focused = useIsFocused();
    const dot1 = useRef(new Animated.Value(0)).current;
    const dot2 = useRef(new Animated.Value(0)).current;
    const dot3 = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (reduced || !focused) return;
        const pulse = (dot, delay) =>
            Animated.loop(
                Animated.sequence([
                    Animated.delay(delay),
                    Animated.timing(dot, { toValue: -5, duration: DURATION.typing, useNativeDriver: NATIVE_DRIVER, easing: EASING.standard }),
                    Animated.timing(dot, { toValue: 0, duration: DURATION.typing, useNativeDriver: NATIVE_DRIVER, easing: EASING.standard }),
                    Animated.delay(DURATION.pause),
                ])
            );
        const dots = [dot1, dot2, dot3];
        const loops = dots.map((dot, i) => pulse(dot, DURATION.stagger * i));
        loops.forEach(loop => loop.start());
        return () => {
            loops.forEach(loop => loop.stop());
            dots.forEach(dot => dot.setValue(0));
        };
    }, [dot1, dot2, dot3, reduced, focused]);

    return (
        <View style={styles.bubbleRow}>
            <BotanicalIcon name="message-circle" color={Colors.primaryGreen} />
            <View style={styles.bubbleMax}>
                <View style={styles.typingDots}>
                    {[dot1, dot2, dot3].map((dot, i) => (
                        <Animated.View key={i} style={[styles.typingDot, { transform: [{ translateY: dot }] }]} />
                    ))}
                </View>
            </View>
        </View>
    );
};

// ─── Main Widget ──────────────────────────────────────────────────────────────
export default function AIAdvisorWidget({ triggerRef, farmProfile = {}, selectedCrops = [], bedSuccessions = {} }) {
    const { width: screenW, height: screenH } = useWindowDimensions();
    const isPhone = screenW < 600;
    const reducedMotion = useReducedMotion();
    const panelW = Math.min(screenW * 0.9, 400);
    const [isOpen, setIsOpen] = useState(false);
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [isThinking, setIsThinking] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const fileInputRef = useRef(null);
    const [starters, setStarters] = useState([]);

    const panelAnim = useRef(new Animated.Value(0)).current;
    const fabAnim = useRef(new Animated.Value(1)).current;
    const scrollRef = useRef(null);

    const safeProfile = farmProfile && typeof farmProfile === 'object' ? farmProfile : {};
    const farmContext = {
        farmProfile: safeProfile,
        selectedCrops: Array.isArray(selectedCrops) ? selectedCrops : [],
        bedSuccessions,
        bedCount: 8,
    };

    useEffect(() => {
        setStarters(getStarterQuestions(farmContext));
    }, [selectedCrops]);

    useEffect(() => {
        if (messages.length > 0) {
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
        }
    }, [messages, isThinking]);

    const openPanel = () => {
        setIsOpen(true);
        // Animate greeting if first open
        if (messages.length === 0) {
            setTimeout(() => {
                setMessages([{
                    role: 'assistant',
                    content: `Hi! I'm Max, your farming advisor. I can see your current plan — ask me anything about your crops, timing, soil, or pests.`,
                }]);
            }, 300);
        }
        animateTiming(panelAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
        animateTiming(fabAnim, { toValue: 0, duration: DURATION.sheet }, reducedMotion);
    };

    React.useImperativeHandle(triggerRef, () => ({ open: openPanel }));

    const closePanel = () => {
        animateTiming(panelAnim, { toValue: 0, duration: DURATION.accordion }, reducedMotion);
        animateTiming(fabAnim, { toValue: 1, duration: DURATION.accordion }, reducedMotion, () => setIsOpen(false));
    };

    const sendMessage = useCallback(async (text) => {
        const content = (text ?? input).trim();
        if (!content || isThinking) return;

        const userMsg = { role: 'user', content };
        const nextMessages = [...messages, userMsg];
        setMessages(nextMessages);
        setInput('');
        setIsThinking(true);

        try {
            const reply = await askAdvisor(nextMessages, farmContext);
            setMessages(prev => [...prev, { role: 'assistant', content: reply }]);
        } catch (err) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: `Sorry, I'm having trouble connecting right now. Check your internet connection and try again.`,
            }]);
        } finally {
            setIsThinking(false);
        }
    }, [input, messages, isThinking, farmContext]);

    // Web-only: open file picker → convert to base64 → send to Gemini Vision
    const handleScanPhoto = useCallback(() => {
        if (Platform.OS !== 'web') return;
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    }, []);

    const handleFileChange = useCallback(async (event) => {
        const file = event?.target?.files?.[0];
        if (!file) return;

        setIsScanning(true);
        const userMsg = { role: 'user', content: `Scanning photo "${file.name}" — diagnosing…` };
        setMessages(prev => [...prev, userMsg]);
        setIsThinking(true);

        try {
            const readAsDataUrl = (f) => new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target.result);
                reader.onerror = reject;
                reader.readAsDataURL(f);
            });

            const compressImageWeb = async (f, maxDimension = 1200, quality = 0.82) => {
                const dataUrl = await readAsDataUrl(f);
                if (typeof document === 'undefined' || typeof window === 'undefined') {
                    return { base64: dataUrl.split(',')[1], mimeType: f.type || 'image/jpeg' };
                }
                try {
                    const img = await new Promise((resolve, reject) => {
                        const el = new window.Image();
                        el.onload = () => resolve(el);
                        el.onerror = reject;
                        el.src = dataUrl;
                    });
                    const origW = img.naturalWidth || img.width;
                    const origH = img.naturalHeight || img.height;
                    if (!origW || !origH) {
                        return { base64: dataUrl.split(',')[1], mimeType: f.type || 'image/jpeg' };
                    }
                    const scale = Math.min(1, maxDimension / Math.max(origW, origH));
                    const targetW = Math.max(1, Math.round(origW * scale));
                    const targetH = Math.max(1, Math.round(origH * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = targetW;
                    canvas.height = targetH;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                        return { base64: dataUrl.split(',')[1], mimeType: f.type || 'image/jpeg' };
                    }
                    ctx.drawImage(img, 0, 0, targetW, targetH);
                    const compressedUrl = canvas.toDataURL('image/jpeg', quality);
                    return { base64: compressedUrl.split(',')[1], mimeType: 'image/jpeg' };
                } catch {
                    return { base64: dataUrl.split(',')[1], mimeType: f.type || 'image/jpeg' };
                }
            };

            const { base64, mimeType } = await compressImageWeb(file, 1200, 0.82);

            const cropNames = (Array.isArray(selectedCrops) ? selectedCrops : []).map(c =>
                typeof c === 'string' ? c : c?.crop_name ?? c?.name ?? ''
            ).filter(Boolean);

            const diagnosis = await askAdvisorWithImage(base64, mimeType, {
                cropNames,
                location: safeProfile?.address ?? safeProfile?.usda_zone ?? 'unknown',
                farmProfile: safeProfile,
            });

            setMessages(prev => [...prev, { role: 'assistant', content: diagnosis }]);
        } catch (err) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: `Sorry, I couldn't analyze the photo. ${err.message}`,
            }]);
        } finally {
            setIsThinking(false);
            setIsScanning(false);
            // Reset file input so same file can be selected again
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    }, [farmProfile, selectedCrops]);

    const panelTranslateY = panelAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [300, 0],
    });

    return (
        <View
            style={[
                styles.container,
                isPhone && styles.containerPhone,
                isPhone && !isOpen && styles.containerPhoneClosed,
                Platform.OS === 'web' && isPhone && {
                    paddingBottom: 'max(74px, calc(env(safe-area-inset-bottom, 0px) + 74px))',
                },
            ]}
            pointerEvents="box-none"
        >

            {/* ── Chat Panel ── */}
            {isOpen && (
                <Animated.View style={[
                    styles.panel,
                    { width: panelW, maxHeight: screenH * 0.65, opacity: panelAnim, transform: [{ translateY: panelTranslateY }] },
                ]}>
                    {/* Header */}
                    <View style={styles.panelHeader}>
                        <View style={styles.panelHeaderLeft}>
                            <View style={styles.panelAvatar}><BotanicalIcon name="message-circle" color={Colors.textPrimary} /></View>
                            <View>
                                <Text style={styles.panelName}>Max</Text>
                                <Text style={styles.panelSubtitle}>Your farming advisor</Text>
                            </View>
                        </View>
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close advisor" onPress={closePanel} style={styles.closeBtn}>
                            <BotanicalIcon name="x" color={Colors.textPrimary} />
                        </TouchableOpacity>
                    </View>

                    {/* Messages */}
                    <ScrollView
                        ref={scrollRef}
                        style={styles.messages}
                        contentContainerStyle={styles.messagesContent}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                    >
                        {messages.map((msg, i) => <MessageBubble key={i} message={msg} />)}
                        {isThinking && <TypingIndicator />}

                        {/* Starter questions — show only if just the greeting is visible */}
                        {messages.length === 1 && !isThinking && starters.length > 0 && (
                            <View style={styles.starters}>
                                {starters.map((q, i) => (
                                    <TouchableOpacity
                                        key={i}
                                        style={styles.starterChip}
                                        onPress={() => sendMessage(q)}
                                        activeOpacity={0.75}
                                    >
                                        <Text style={styles.starterText}>{q}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}
                    </ScrollView>

                    {/* Input */}
                    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                        <View style={styles.inputRow}>
                            {/* Web file input — hidden */}
                            {Platform.OS === 'web' && (
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    style={{ display: 'none' }}
                                    onChange={handleFileChange}
                                />
                            )}
                            {/* Camera scan button */}
                            {Platform.OS === 'web' && (
                                <TouchableOpacity
                                    style={[styles.cameraBtn, isThinking && styles.sendBtnDisabled]}
                                    accessibilityRole="button" accessibilityLabel="Scan a photo" onPress={handleScanPhoto}
                                    disabled={isThinking}
                                    activeOpacity={0.8}
                                >
                                    <BotanicalIcon name="camera" color={Colors.primaryGreen} />
                                </TouchableOpacity>
                            )}
                            <TextInput
                                style={styles.input}
                                value={input}
                                onChangeText={setInput}
                                placeholder="Ask about your garden"
                                placeholderTextColor={Colors.mutedText}
                                multiline
                                maxLength={500}
                                returnKeyType="send"
                                onSubmitEditing={() => sendMessage()}
                                editable={!isThinking}
                            />
                            <TouchableOpacity
                                style={[styles.sendBtn, (!input.trim() || isThinking) && styles.sendBtnDisabled]}
                                accessibilityRole="button" accessibilityLabel="Send message" onPress={() => sendMessage()}
                                disabled={!input.trim() || isThinking}
                                activeOpacity={0.8}
                            >
                                {isThinking
                                    ? <ActivityIndicator size="small" color={Colors.textInverse} />
                                    : <BotanicalIcon name="arrow-up" color={Colors.textInverse} />
                                }
                            </TouchableOpacity>
                        </View>
                    </KeyboardAvoidingView>
                </Animated.View>
            )}

            {/* ── FAB ── */}
            {!triggerRef && <Animated.View style={[styles.fab, { opacity: fabAnim, transform: [{ scale: fabAnim }] }]}>
                <TouchableOpacity
                    style={[styles.fabButton, isPhone && styles.fabButtonPhone]}
                    onPress={openPanel}
                    activeOpacity={0.88}
                    accessibilityLabel="Ask Max farming advisor"
                >
                    <BotanicalIcon name="message-circle" size={isPhone ? 20 : 18} color={Colors.textPrimary} />
                    {!isPhone && <Text style={styles.fabLabel}>Ask Max</Text>}
                </TouchableOpacity>
            </Animated.View>}

        </View>
    );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        position: 'absolute', bottom: 0, right: 0, left: 0, top: 0,
        justifyContent: 'flex-end', alignItems: 'flex-end',
        paddingBottom: Platform.OS === 'ios' ? 100 : 80,
        paddingRight: Spacing.md,
        zIndex: 999,
    },
    containerPhone: {
        paddingBottom: Platform.OS === 'web' ? 74 : (Platform.OS === 'ios' ? 92 : 76),
        paddingRight: 14,
    },
    containerPhoneClosed: {
        zIndex: 9,
    },

    // ── Panel ──────────────────────────────────────────────────────────────────
    panel: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.xl,
        overflow: 'hidden',
        marginBottom: Spacing.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.modal,
    },
    panelHeader: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        backgroundColor: Colors.deepForest,
        paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.md,
    },
    panelHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    panelAvatar: {
        width: 34, height: 34, borderRadius: 17,
        backgroundColor: Colors.hudRaised,
        alignItems: 'center', justifyContent: 'center',
    },
    panelName: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.textPrimary },
    panelSubtitle: { fontFamily: FontFamily.sansRegular, fontSize: 11, color: Colors.warmTan },
    closeBtn: { width:44,height:44,alignItems:'center',justifyContent:'center' },

    // ── Messages ───────────────────────────────────────────────────────────────
    messages: { flex: 1 },
    messagesContent: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.sm },
    bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.xs },
    bubbleRowUser: { justifyContent: 'flex-end' },
    bubble: { maxWidth: '78%', borderRadius: 16, padding: Spacing.sm + 2 },
    bubbleMax: { backgroundColor: Colors.canvas, borderWidth: 1, borderColor: Colors.borderDecorative },
    bubbleUser: { backgroundColor: Colors.primaryGreen },
    bubbleText: { fontFamily: FontFamily.sansRegular, fontSize: 13.5, color: Colors.textPrimary, lineHeight: 20 },
    bubbleTextUser: { color: Colors.textInverse },

    // ── Typing ─────────────────────────────────────────────────────────────────
    typingDots: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
    typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.primaryGreen, opacity: 0.6 },

    // ── Starters ───────────────────────────────────────────────────────────────
    starters: { gap: 6, marginTop: Spacing.xs },
    starterChip: { minHeight:44, justifyContent:'center',
        backgroundColor: Colors.canvas, borderRadius: Radius.md,
        paddingVertical: 8, paddingHorizontal: Spacing.sm + 2,
        borderWidth: 1, borderColor: Colors.borderDecorative,
    },
    starterText: { fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.primaryGreen },

    // ── Input ──────────────────────────────────────────────────────────────────
    inputRow: {
        flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.xs,
        borderTopWidth: 1, borderTopColor: Colors.borderDecorative,
        padding: Spacing.sm,
        backgroundColor: Colors.surface,
    },
    input: {
        flex: 1, fontFamily: FontFamily.sansRegular, fontSize: 16, color: Colors.textPrimary,
        backgroundColor: Colors.surface, minHeight:44, borderRadius: Radius.md,
        paddingHorizontal: Spacing.sm + 2, paddingVertical: 8,
        maxHeight: 80, borderWidth: 1, borderColor: Colors.borderControl,
    },
    sendBtn: {
        width: 44, height: 44, borderRadius: 12,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center', justifyContent: 'center',
    },
    sendBtnDisabled: { opacity: 0.4 },
    cameraBtn: {
        width: 44, height: 44, borderRadius: 12,
        backgroundColor: Colors.inset,
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: Colors.borderDecorative,
    },

    // ── FAB ───────────────────────────────────────────────────────────────────
    fab: {},
    fabButton: {
        flexDirection: 'row', alignItems: 'center', gap: 7,
        backgroundColor: Colors.deepForest,
        paddingVertical: 12, paddingHorizontal: 18,
        borderRadius: 30,
        borderWidth: 1, borderColor: Colors.hudBorder,
        ...Elevation.lifted,
    },
    fabButtonPhone: {
        width: 48,
        height: 48,
        paddingVertical: 0,
        paddingHorizontal: 0,
        borderRadius: 24,
        justifyContent: 'center',
        alignItems: 'center',
    },
    fabLabel: { fontFamily: FontFamily.sansBold, color: Colors.textPrimary, fontSize: 13.5, letterSpacing: 0.3 },
});
