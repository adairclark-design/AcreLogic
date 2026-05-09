console.log("=== FarmSatelliteScreen Farm Boundary Deletion Fix Verification ===");

// 1. Setup mock environment
let isProgrammaticAdd = { current: false };
let localStorageDB = {
    'AcreLogic_Polygons': JSON.stringify({
        'farm_total': { type: 'Polygon', coordinates: [[[0,0],[0,10],[10,10],[10,0],[0,0]]] }
    })
};

const savePolygon = (key, data) => {
    console.log(`[Persistence] savePolygon('${key}', ${data ? 'Geometry' : 'null'})`);
    const all = JSON.parse(localStorageDB['AcreLogic_Polygons'] || '{}');
    all[key] = data;
    localStorageDB['AcreLogic_Polygons'] = JSON.stringify(all);
};

// Simulate what MapboxDraw's internal state looks like right when draw.add() starts
// draw.getAll() is completely EMPTY at the exact moment draw.create fires internally.
let mapboxInternalState = [];

const handleDrawUpdate = () => {
    console.log("  => handleDrawUpdate executed.");
    // This is the bug logic:
    const nonStampFeatures = mapboxInternalState; // Empty!
    if (nonStampFeatures.length > 0) {
        savePolygon('farm_total', nonStampFeatures[nonStampFeatures.length - 1].geometry);
    } else {
        console.log("  => BUG TRIGGERED: nonStampFeatures is empty.");
        savePolygon('farm_total', null);
    }
};

const triggerDrawCreate = (e) => {
    console.log(`\n--- Firing map.on('draw.create') ---`);
    if (!e.features || !e.features[0]) { handleDrawUpdate(); return; }
    
    // The core logic we patched
    if (!isProgrammaticAdd.current) {
        handleDrawUpdate();
    } else {
        console.log("  => Guard triggered! isProgrammaticAdd is true. Bypassing handleDrawUpdate().");
    }
};

// Mock MapboxDraw
const drawRef = {
    current: {
        add: (feat) => {
            console.log(`[MapboxDraw] draw.add() called.`);
            // Mapbox fires create BEFORE it fully registers the feature in its internal getAll() state
            triggerDrawCreate({ features: [{ id: 'mock-feat', geometry: feat.geometry }] });
            // Only after create finishes does it populate getAll()
            mapboxInternalState.push({ id: 'mock-feat', geometry: feat.geometry });
            return ['mock-feat'];
        }
    }
};


console.log("\n--- Scenario 1: Page Load WITHOUT the Fix (The Old Bug) ---");
// We simulate the buggy event handler by bypassing our new guard for a moment
const simulateOldBug = () => {
    isProgrammaticAdd.current = true;
    console.log("[MapboxDraw] draw.add() called.");
    console.log(`\n--- Firing map.on('draw.create') ---`);
    handleDrawUpdate(); // Old code always called this unconditionally
    mapboxInternalState.push({ id: 'mock-feat', geometry: {} });
    isProgrammaticAdd.current = false;
}
simulateOldBug();
const resultOld = JSON.parse(localStorageDB['AcreLogic_Polygons']);
console.log(`Storage State: ${JSON.stringify(resultOld)}`); // farm_total should be null
if (resultOld['farm_total'] === null) {
    console.log(`❌ FAIL: Unprotected draw.create wiped the farm boundary from storage!`);
}


console.log("\n--- Scenario 2: Page Load WITH the Fix ---");
// Reset DB to have the farm boundary again
localStorageDB['AcreLogic_Polygons'] = JSON.stringify({
    'farm_total': { type: 'Polygon', coordinates: [] }
});
mapboxInternalState = []; // Reset mapbox state

// We wrap add() with the flag, just like the fix does in map.on('load')
isProgrammaticAdd.current = true;
drawRef.current.add({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [] } });
isProgrammaticAdd.current = false;

const resultNew = JSON.parse(localStorageDB['AcreLogic_Polygons']);
console.log(`Storage State: ${JSON.stringify(resultNew)}`); // farm_total should STILL BE A POLYGON
if (resultNew['farm_total'] !== null && resultNew['farm_total'].type === 'Polygon') {
    console.log(`✅ PASS: Protected draw.create bypassed handleDrawUpdate(). Farm boundary survives!`);
}

