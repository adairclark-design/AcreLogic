// AcreLogic Design System — Subtle & Refined Motion Helpers
// Never uses LayoutAnimation. Always respects AccessibilityInfo reduced motion.
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';

export const DURATION = {
    press: 90,
    reveal: 140,
    sheet: 160,
    select: 140,
    accordion: 180,
    modal: 200,
    screen: 200,
    hero: 380,
};

export const EASING = {
    standard: Easing.bezier(0.22, 1, 0.36, 1),
    exit: Easing.bezier(0.4, 0, 1, 1),
};

export const NATIVE_DRIVER = Platform.OS !== 'web';

export function useReducedMotion() {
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

    return reducedMotion;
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
