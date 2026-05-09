console.log("=== FarmSatelliteScreen Undo/Redo Logic Verification ===");

// 1. Setup mock environment
let historyStack = [];
let futureStack = [];

// Mock state
let farmBoundaryRef = { current: null };
let stampDrawIdsRef = { current: {} };
let blocksRef = { current: [] };

// Mock MapboxDraw
const drawMockState = {
    features: {},
    get: function(id) { return this.features[id]; },
    add: function(f) { this.features[f.id] = f; },
    delete: function(id) { delete this.features[id]; },
    getAll: function() { return { features: Object.values(this.features) }; }
};

// Functions replicating the React component logic
const pushHistory = () => {
    const snap = {
        farmGeometry: farmBoundaryRef.current?.geometry ?? null,
        stamps: Object.fromEntries(
            Object.entries(stampDrawIdsRef.current).map(([drawId, meta]) => {
                const feat = drawMockState.get(drawId);
                return [meta.blockId, feat?.geometry ?? null];
            })
        ),
    };
    historyStack.push(snap);
    futureStack = []; // clear redo on new action
};

const applySnapshot = (snap) => {
    // Restore farm boundary
    if (snap.farmGeometry) {
        farmBoundaryRef.current = { type: 'Feature', properties: {}, geometry: snap.farmGeometry };
        // In real app, this also calls draw.add and savePolygon
    } else {
        farmBoundaryRef.current = null;
    }
    // Restore stamps
    Object.entries(snap.stamps).forEach(([blockId, geo]) => {
        const drawId = Object.keys(stampDrawIdsRef.current).find(id => stampDrawIdsRef.current[id].blockId === blockId);
        if (drawId && geo) {
            drawMockState.add({ id: drawId, type: 'Feature', properties: {}, geometry: geo });
        }
    });
};

const handleUndo = () => {
    if (historyStack.length === 0) return;
    
    // Snapshot current state into future before rewinding
    const currentSnap = {
        farmGeometry: farmBoundaryRef.current?.geometry ?? null,
        stamps: Object.fromEntries(
            Object.entries(stampDrawIdsRef.current).map(([drawId, meta]) => {
                const feat = drawMockState.get(drawId);
                return [meta.blockId, feat?.geometry ?? null];
            })
        ),
    };
    futureStack.unshift(currentSnap);
    
    // Pop history and apply
    const prev = historyStack.pop();
    applySnapshot(prev);
};

const handleRedo = () => {
    if (futureStack.length === 0) return;
    
    // Snapshot current state into history before rewinding forward
    const currentSnap = {
        farmGeometry: farmBoundaryRef.current?.geometry ?? null,
        stamps: Object.fromEntries(
            Object.entries(stampDrawIdsRef.current).map(([drawId, meta]) => {
                const feat = drawMockState.get(drawId);
                return [meta.blockId, feat?.geometry ?? null];
            })
        ),
    };
    historyStack.push(currentSnap);
    
    // Pop future and apply
    const next = futureStack.shift();
    applySnapshot(next);
};

// --- Execution ---

console.log("\n--- Scenario 1: Initial Draw ---");
// 1. User starts with empty map. They draw a farm boundary.
pushHistory(); // Triggered by draw.create
const initialFarmGeo = { type: 'Polygon', coordinates: [[[0,0], [10,0], [10,10], [0,10], [0,0]]] };
farmBoundaryRef.current = { type: 'Feature', geometry: initialFarmGeo };
console.log(`History Stack Size: ${historyStack.length}`);
console.log(`Farm Boundary Exists: ${farmBoundaryRef.current !== null}`);


console.log("\n--- Scenario 2: Edit Farm Boundary ---");
// 2. User edits farm boundary.
pushHistory(); // Triggered by draw.update
const editedFarmGeo = { type: 'Polygon', coordinates: [[[0,0], [20,0], [20,20], [0,20], [0,0]]] };
farmBoundaryRef.current = { type: 'Feature', geometry: editedFarmGeo };
console.log(`History Stack Size: ${historyStack.length}`);
console.log(`Farm Boundary Width: ${farmBoundaryRef.current.geometry.coordinates[0][1][0]}`); // Should be 20

console.log("\n--- Scenario 3: Undo the Edit ---");
// 3. User hits Undo. Should restore to initialFarmGeo
handleUndo();
console.log(`History Stack Size: ${historyStack.length}`);
console.log(`Future Stack (Redo) Size: ${futureStack.length}`);
console.log(`Restored Farm Boundary Width: ${farmBoundaryRef.current.geometry.coordinates[0][1][0]}`); // Should be 10

console.log("\n--- Scenario 4: Redo the Edit ---");
// 4. User hits Redo. Should restore to editedFarmGeo
handleRedo();
console.log(`History Stack Size: ${historyStack.length}`);
console.log(`Future Stack (Redo) Size: ${futureStack.length}`);
console.log(`Redone Farm Boundary Width: ${farmBoundaryRef.current.geometry.coordinates[0][1][0]}`); // Should be 20

console.log("\n--- Scenario 5: Stamp Block Drag ---");
// 5. User places a stamp block and drags it
const blockId = 'block1';
const drawId = 'draw1';
stampDrawIdsRef.current[drawId] = { blockId };
const stampGeo = { type: 'Polygon', coordinates: [[[5,5], [6,5], [6,6], [5,6], [5,5]]] };
drawMockState.add({ id: drawId, type: 'Feature', geometry: stampGeo });

pushHistory(); // Triggered by draw.update on drag
const draggedGeo = { type: 'Polygon', coordinates: [[[7,7], [8,7], [8,8], [7,8], [7,7]]] };
drawMockState.add({ id: drawId, type: 'Feature', geometry: draggedGeo });
console.log(`Stamp Geometry X: ${drawMockState.get(drawId).geometry.coordinates[0][0][0]}`); // Should be 7

console.log("\n--- Scenario 6: Undo the Stamp Drag ---");
handleUndo();
console.log(`Restored Stamp Geometry X: ${drawMockState.get(drawId).geometry.coordinates[0][0][0]}`); // Should be 5

