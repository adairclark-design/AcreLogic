// AcreLogic Design System — Subtle & Refined Motion Helpers
// Never uses LayoutAnimation. Always respects AccessibilityInfo reduced motion.
import { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { AccessibilityInfo, AppState, Animated, Easing, Platform } from 'react-native';

export const DURATION = {
    press: 90,
    reveal: 140,
    sheet: 160,
    select: 140,
    accordion: 180,
    modal: 200,
    screen: 200,
    hero: 380,
    lens: 4400,
    dissolve: 420,
    stageHold: 1250,
    scout: 450,
    enter: 220,
    timeline: 580,
    check: 240,
    yieldBar: 270,
    dismiss: 120,
    drawer: 280,
    fade: 250,
    stagger: 150,
    typing: 300,
    pause: 600,
    pulse: 700,
};

export const EASING = {
    standard: Easing.bezier(0.22, 1, 0.36, 1),
    exit: Easing.bezier(0.4, 0, 1, 1),
};

export const NATIVE_DRIVER = Platform.OS !== 'web';

export function useReducedMotion() {
    const [inactive, setInactive] = useState(false);
    const [reducedMotion, setReducedMotion] = useState(() => {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            try {
                return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            } catch {
                return false;
            }
        }
        return false;
    });

    useEffect(() => {
        let mounted = true;
        let mq = null;
        const app = AppState.addEventListener('change', state => setInactive(state !== 'active'));

        const handleChange = (enabled) => {
            if (mounted) setReducedMotion(Boolean(enabled));
        };

        if (AccessibilityInfo?.isReduceMotionEnabled) {
            AccessibilityInfo.isReduceMotionEnabled()
                .then(handleChange)
                .catch(() => {});
        }

        const sub = AccessibilityInfo?.addEventListener?.('reduceMotionChanged', handleChange);

        const handleWebChange = (e) => handleChange(e?.matches);
        if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            try {
                mq = window.matchMedia('(prefers-reduced-motion: reduce)');
                handleChange(mq.matches);
                if (typeof mq.addEventListener === 'function') {
                    mq.addEventListener('change', handleWebChange);
                } else if (typeof mq.addListener === 'function') {
                    mq.addListener(handleWebChange);
                }
            } catch {}
        }

        return () => {
            mounted = false;
            app.remove();
            sub?.remove?.();
            if (mq) {
                if (typeof mq.removeEventListener === 'function') {
                    mq.removeEventListener('change', handleWebChange);
                } else if (typeof mq.removeListener === 'function') {
                    mq.removeListener(handleWebChange);
                }
            }
        };
    }, []);

    return inactive || reducedMotion;
}

export function animateTiming(animValue, config, reducedMotion, onComplete) {
    if (reducedMotion) {
        animValue.setValue(config.toValue);
        onComplete?.({ finished: true });
        return null;
    }
    const animation = Animated.timing(animValue, {
        easing: EASING.standard,
        duration: DURATION.modal,
        ...config,
        useNativeDriver: NATIVE_DRIVER,
    });
    animation.start(onComplete);
    return animation;
}

// Animate a target change once. Blur, edits and reduced motion settle immediately.
// Refocusing never replays an entrance or an interrupted confirmation.
export function useMotionValue(target, duration, initial = 0, editing = false) {
    const reduced = useReducedMotion();
    const focused = useIsFocused();
    const value = useRef(new Animated.Value(reduced || !focused || editing ? target : initial)).current;
    const previous = useRef(null);
    useEffect(() => {
        const skip = reduced || !focused || editing || previous.current === target;
        previous.current = target;
        const transition = animateTiming(value, { toValue: target, duration }, skip);
        return () => transition?.stop();
    }, [value, target, duration, reduced, focused, editing]);
    return value;
}
