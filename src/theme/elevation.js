import { Colors } from './colors';

const flat = { elevation: 0, shadowOpacity: 0 };
const overlay = (height, radius, opacity, elevation) => ({
    shadowColor: Colors.textPrimary, shadowOffset: { width: 0, height },
    shadowRadius: radius, shadowOpacity: opacity, elevation,
});

export const Elevation = {
    flat, subtle: flat, card: flat,
    popover: overlay(6, 12, 0.12, 4),
    lifted: overlay(8, 16, 0.14, 6),
    modal: overlay(12, 24, 0.18, 12),
};
export const Shadows = { card: flat, button: flat, drawer: overlay(-4, 16, 0.16, 12) };
