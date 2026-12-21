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
            {!isUser && <Text style={styles.avatarLabel}>🌱</Text>}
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
    const dot1 = useRef(new Animated.Value(0)).current;
    const dot2 = useRef(new Animated.Value(0)).current;
    const dot3 = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const pulse = (dot, delay) =>
            Animated.loop(
                Animated.sequence([
                    Animated.delay(delay),
                    Animated.timing(dot, { toValue: -5, duration: 300, useNativeDriver: true }),
                    Animated.timing(dot, { toValue: 0, duration: 300, useNativeDriver: true }),
                    Animated.delay(600),
                ])
            ).start();
        pulse(dot1, 0);
        pulse(dot2, 150);
        pulse(dot3, 300);
    }, []);

    return (
        <View style={styles.bubbleRow}>
            <Text style={styles.avatarLabel}>🌱</Text>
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
export default function AIAdvisorWidget({ farmProfile = {}, selectedCrops = [], bedSuccessions = {} }) {
    const { width: screenW, height: screenH } = useWindowDimensions();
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
                    content: `Hi! I'm Max, your farming advisor 🌱 I can see your current plan — ask me anything about your crops, timing, soil, or pests.`,
                }]);
            }, 300);
        }
        animateTiming(panelAnim, { toValue: 1, duration: 200 }, reducedMotion);
        animateTiming(fabAnim, { toValue: 0, duration: 160 }, reducedMotion);
    };

    const closePanel = () => {
        animateTiming(panelAnim, { toValue: 0, duration: 180 }, reducedMotion);
        animateTiming(fabAnim, { toValue: 1, duration: 180 }, reducedMotion, () => setIsOpen(false));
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
        const userMsg = { role: 'user', content: `📸 Scanning photo: "${file.name}" — diagnosing…` };
        setMessages(prev => [...prev, userMsg]);
        setIsThinking(true);

        try {
            const reader = new FileReader();
            const base64 = await new Promise((resolve, reject) => {
                reader.onload = (e) => resolve(e.target.result.split(',')[1]);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });

            const cropNames = (Array.isArray(selectedCrops) ? selectedCrops : []).map(c =>
                typeof c === 'string' ? c : c?.crop_name ?? c?.name ?? ''
            ).filter(Boolean);

            const diagnosis = await askAdvisorWithImage(base64, file.type, {
                cropNames,
                location: farmProfile?.address ?? farmProfile?.usda_zone ?? 'unknown',
                farmProfile,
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
        <View style={styles.container} pointerEvents="box-none">

            {/* ── Chat Panel ── */}
            {isOpen && (
                <Animated.View style={[
                    styles.panel,
                    { width: panelW, maxHeight: screenH * 0.65, opacity: panelAnim, transform: [{ translateY: panelTranslateY }] },
                ]}>
                    {/* Header */}
                    <View style={styles.panelHeader}>
                        <View style={styles.panelHeaderLeft}>
                            <View style={styles.panelAvatar}><Text style={styles.panelAvatarText}>🌱</Text></View>
                            <View>
                                <Text style={styles.panelName}>Max</Text>
                                <Text style={styles.panelSubtitle}>Your farming advisor</Text>
                            </View>
                        </View>
                        <TouchableOpacity onPress={closePanel} style={styles.closeBtn}>
                            <Text style={styles.closeBtnText}>✕</Text>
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
                                    onPress={handleScanPhoto}
                                    disabled={isThinking}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.cameraBtnText}>📸</Text>
                                </TouchableOpacity>
                            )}
                            <TextInput
                                style={styles.input}
                                value={input}
                                onChangeText={setInput}
                                placeholder="Ask about crops, pests, soil… or 📸 scan a leaf"
                                placeholderTextColor={Colors.mutedText}
                                multiline
                                maxLength={500}
                                returnKeyType="send"
                                onSubmitEditing={() => sendMessage()}
                                editable={!isThinking}
                            />
                            <TouchableOpacity
                                style={[styles.sendBtn, (!input.trim() || isThinking) && styles.sendBtnDisabled]}
                                onPress={() => sendMessage()}
                                disabled={!input.trim() || isThinking}
                                activeOpacity={0.8}
                            >
                                {isThinking
                                    ? <ActivityIndicator size="small" color={Colors.cream} />
                                    : <Text style={styles.sendBtnText}>↑</Text>
                                }
                            </TouchableOpacity>
                        </View>
                    </KeyboardAvoidingView>
                </Animated.View>
            )}

            {/* ── FAB ── */}
            <Animated.View style={[styles.fab, { opacity: fabAnim, transform: [{ scale: fabAnim }] }]}>
                <TouchableOpacity
                    style={styles.fabButton}
                    onPress={openPanel}
                    activeOpacity={0.88}
                >
                    <BotanicalIcon name="message-circle" size={18} color={Colors.cream} />
                    <Text style={styles.fabLabel}>Ask Max</Text>
                </TouchableOpacity>
            </Animated.View>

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
        backgroundColor: 'rgba(245,245,220,0.14)',
        alignItems: 'center', justifyContent: 'center',
    },
    panelAvatarText: { fontSize: 18 },
    panelName: { fontFamily: FontFamily.sansBold, fontSize: 14, color: Colors.cream },
    panelSubtitle: { fontFamily: FontFamily.sansRegular, fontSize: 11, color: Colors.warmTan },
    closeBtn: { padding: 6 },
    closeBtnText: { color: Colors.cream, fontSize: 14, opacity: 0.9 },

    // ── Messages ───────────────────────────────────────────────────────────────
    messages: { flex: 1 },
    messagesContent: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.sm },
    bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.xs },
    bubbleRowUser: { justifyContent: 'flex-end' },
    avatarLabel: { fontSize: 18, marginBottom: 2 },
    bubble: { maxWidth: '78%', borderRadius: 16, padding: Spacing.sm + 2 },
    bubbleMax: { backgroundColor: Colors.canvas, borderWidth: 1, borderColor: Colors.borderDecorative },
    bubbleUser: { backgroundColor: Colors.primaryGreen },
    bubbleText: { fontFamily: FontFamily.sansRegular, fontSize: 13.5, color: Colors.textPrimary, lineHeight: 20 },
    bubbleTextUser: { color: Colors.cream },

    // ── Typing ─────────────────────────────────────────────────────────────────
    typingDots: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
    typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.primaryGreen, opacity: 0.6 },

    // ── Starters ───────────────────────────────────────────────────────────────
    starters: { gap: 6, marginTop: Spacing.xs },
    starterChip: {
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
        flex: 1, fontFamily: FontFamily.sansRegular, fontSize: 13.5, color: Colors.textPrimary,
        backgroundColor: '#FFFFFF', borderRadius: Radius.md,
        paddingHorizontal: Spacing.sm + 2, paddingVertical: 8,
        maxHeight: 80, borderWidth: 1, borderColor: Colors.borderControl,
    },
    sendBtn: {
        width: 36, height: 36, borderRadius: 18,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center', justifyContent: 'center',
    },
    sendBtnDisabled: { opacity: 0.4 },
    cameraBtn: {
        width: 36, height: 36, borderRadius: 18,
        backgroundColor: Colors.inset,
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: Colors.borderDecorative,
    },
    cameraBtnText: { fontSize: 18 },
    sendBtnText: { color: Colors.cream, fontSize: 16, fontFamily: FontFamily.sansBold },

    // ── FAB ───────────────────────────────────────────────────────────────────
    fab: {},
    fabButton: {
        flexDirection: 'row', alignItems: 'center', gap: 7,
        backgroundColor: Colors.deepForest,
        paddingVertical: 12, paddingHorizontal: 18,
        borderRadius: 30,
        borderWidth: 1, borderColor: 'rgba(210,180,140,0.3)',
        ...Elevation.lifted,
    },
    fabLabel: { fontFamily: FontFamily.sansBold, color: Colors.cream, fontSize: 13.5, letterSpacing: 0.3 },
});
