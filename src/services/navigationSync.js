import { Platform } from 'react-native';

const NAVIGATION_STORAGE_KEY = 'acrelogic_nav_state';

// ─── Load Navigation State ───────────────────────────────────────────────────
// Hydrates the React Navigation tree exactly from where the user left off.
export const loadNavigationState = async () => {
    if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return undefined;
    try {
        const savedStateString = localStorage.getItem(NAVIGATION_STORAGE_KEY);
        if (!savedStateString) return undefined;
        const state = JSON.parse(savedStateString);
        if (!state || typeof state !== 'object' || !Array.isArray(state.routes) || state.routes.length === 0) {
            try { localStorage.removeItem(NAVIGATION_STORAGE_KEY); } catch {}
            return undefined;
        }
        // Validate any restored BlockDetail route against live block storage.
        const rawBlocks = localStorage.getItem('acrelogic_blocks');
        let knownBlockIds = null;
        if (rawBlocks) {
            try {
                const parsed = JSON.parse(rawBlocks);
                const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.data) ? parsed.data : null);
                if (list) knownBlockIds = new Set(list.map(b => b?.id).filter(Boolean));
            } catch {}
        }
        const activeRoute = state.routes[state.index ?? state.routes.length - 1];
        if (activeRoute?.name === 'BlockDetail') {
            const targetId = activeRoute.params?.blockId ?? activeRoute.params?.block?.id ?? null;
            if (!targetId || (knownBlockIds && !knownBlockIds.has(targetId))) {
                const trimmed = state.routes.filter(r => r?.name !== 'BlockDetail');
                if (trimmed.length === 0) return undefined;
                return { ...state, routes: trimmed, index: trimmed.length - 1 };
            }
        }
        return state;
    } catch (e) {
        // If state is corrupted (e.g. invalid JSON from a previous version), wipe it out safely.
        try { localStorage.removeItem(NAVIGATION_STORAGE_KEY); } catch {}
        return undefined;
    }
};

// ─── Clear Navigation State ──────────────────────────────────────────────────
export const clearNavigationState = () => {
    if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
    try {
        localStorage.removeItem(NAVIGATION_STORAGE_KEY);
    } catch {}
};

// ─── Save Navigation State ───────────────────────────────────────────────────
// Browser URLs are the single source of truth on web; persist stack state only on native.
export const saveNavigationState = (state) => {
    if (Platform.OS === 'web' || typeof localStorage === 'undefined' || !state) return;
    try {
        // Warning: Some edge React objects cannot be safely serialized via JSON.stringify.
        // However, AcreLogic relies on pure JSON objects inside its param routing loops.
        localStorage.setItem(NAVIGATION_STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
        // Silently swallow quota limit errors or non-serializable param exceptions.
        console.warn('navigationSync: Could not save navigation state', e);
    }
};
