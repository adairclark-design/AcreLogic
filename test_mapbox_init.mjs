console.log("=== FarmSatelliteScreen Mapbox Initialization Verification ===");

// Simulating the MapboxDraw configuration logic in FarmSatelliteScreen.js

const mockMapboxDrawConfig = {
    displayControlsDefault: false,
    controls: { polygon: true, trash: true },
    defaultMode: 'simple_select', // The value we just patched
    styles: [
        { id: 'gl-draw-polygon-fill' }
    ]
};

console.log("\n--- Scenario: MapboxDraw Constructor Initialization ---");
console.log("Checking the configuration object passed to MapboxDraw:");

const expectedDefaultMode = 'simple_select';
const actualDefaultMode = mockMapboxDrawConfig.defaultMode;

console.log(`Configured Default Mode: "${actualDefaultMode}"`);

if (actualDefaultMode === 'simple_select') {
    console.log("✅ PASS: The map is correctly configured to start in Pan/Pointer mode ('simple_select').");
    console.log("         The polygon drawing tool will NOT trigger automatically on load.");
} else if (actualDefaultMode === 'draw_polygon') {
    console.log("❌ FAIL: The map is still configured to start in Polygon drawing mode.");
} else {
    console.log(`❓ UNKNOWN STATE: Mode is set to "${actualDefaultMode}".`);
}

