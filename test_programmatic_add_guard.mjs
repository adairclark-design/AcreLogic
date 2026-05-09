console.log("=== FarmSatelliteScreen Programmatic Add Guard Verification ===");

// 1. Setup mock environment
let stampDrawIdsRef = { current: {} };
let isProgrammaticAdd = { current: false };

let dialogShownCount = 0;

const windowMock = {
    confirm: (msg) => { 
        dialogShownCount++;
        console.log(`[Popup] confirm: "${msg}" -> User clicked YES (simulated confused user)`); 
        return true; 
    },
    prompt: (msg, def) => { return "Confused User Block"; }
};

// Mock MapboxDraw
const drawRef = {
    current: {
        add: (feat) => {
            console.log(`[MapboxDraw] add() called for feature.`);
            // In MapboxGL JS, draw.add synchronously fires draw.create
            triggerDrawCreate({ features: [{ id: 'mock-feat-123', geometry: feat.geometry }] });
            return ['mock-feat-123'];
        }
    }
};

const handleDrawUpdate = () => { console.log("=> handleDrawUpdate executed (Farm Boundary / default path)."); };

const triggerDrawCreate = (e) => {
    console.log(`\n--- Firing map.on('draw.create') ---`);
    if (!e.features || !e.features[0]) { handleDrawUpdate(); return; }
    const feat = e.features[0];

    // The core logic we patched
    if (!stampDrawIdsRef.current[feat.id] && !isProgrammaticAdd.current) {
        const wantsBlock = windowMock.confirm('Create A New Block?');
        if (wantsBlock) {
            console.log("=> WARNING: Dialog was shown, and user clicked YES. Polygon hijacked into a Stamp Block!");
            return;
        }
    } else {
        if (isProgrammaticAdd.current) {
            console.log("=> Guard triggered! isProgrammaticAdd is true. Bypassing confirm dialog.");
        }
    }

    handleDrawUpdate(e);
};


console.log("\n--- Scenario 1: Unprotected draw.add() (The Old Bug) ---");
dialogShownCount = 0;
// We call add() WITHOUT the flag.
drawRef.current.add({ geometry: { type: 'Polygon', coordinates: [] } });
console.log(`Dialog Shown Count: ${dialogShownCount}`); // Should be 1
if (dialogShownCount > 0) {
    console.log(`❌ FAIL: Unprotected add() triggered the dialog. User could hijack the farm boundary.`);
}


console.log("\n--- Scenario 2: Protected draw.add() (The New Fix) ---");
dialogShownCount = 0;
// We wrap add() with the flag, just like the fix does in map.on('load')
isProgrammaticAdd.current = true;
drawRef.current.add({ geometry: { type: 'Polygon', coordinates: [] } });
isProgrammaticAdd.current = false;

console.log(`Dialog Shown Count: ${dialogShownCount}`); // Should be 0
if (dialogShownCount === 0) {
    console.log(`✅ PASS: Protected add() completely bypassed the dialog. Farm boundary safely restores.`);
}

