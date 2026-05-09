import * as turf from '@turf/turf';

console.log("=== FarmSatelliteScreen Overlap Fix Verification ===");

// 1. Simulate Farm Boundary
// A simple 100x100 square
const farmBoundary = turf.polygon([[
    [0, 0], [100, 0], [100, 100], [0, 100], [0, 0]
]]);

// 2. Simulate Block A (Inside, but touching the left edge exactly)
const blockATouchingEdge = turf.polygon([[
    [0, 10], [10, 10], [10, 20], [0, 20], [0, 10]
]]);

console.log("\n--- Scenario 1: Block touching farm boundary edge ---");
const oldLogic1 = !turf.booleanContains(farmBoundary, blockATouchingEdge);
console.log(`[OLD LOGIC] turf.booleanContains thinks block is outside? ${oldLogic1 ? "YES (FALSE POSITIVE ALERT)" : "NO"}`);

const blockACoords = blockATouchingEdge.geometry.coordinates[0];
const newLogic1_anyVertexOutside = blockACoords.some(coord => !turf.booleanPointInPolygon(turf.point(coord), farmBoundary));
console.log(`[NEW LOGIC] Any vertex strictly outside farm boundary? ${newLogic1_anyVertexOutside ? "YES" : "NO (PASS - ALLOWED TO MOVE)"}`);

// 3. Simulate Block B (Fully outside)
const blockBOutside = turf.polygon([[
    [-10, 10], [-5, 10], [-5, 20], [-10, 20], [-10, 10]
]]);
console.log("\n--- Scenario 2: Block actually outside farm boundary ---");
const newLogic2_anyVertexOutside = blockBOutside.geometry.coordinates[0].some(coord => !turf.booleanPointInPolygon(turf.point(coord), farmBoundary));
console.log(`[NEW LOGIC] Any vertex strictly outside farm boundary? ${newLogic2_anyVertexOutside ? "YES (CORRECT - TRIGGER ALERT)" : "NO"}`);


// 4. Simulate Block C and Block D (Adjacent, sharing exactly one edge, area of intersection is 0)
const blockC = turf.polygon([[
    [50, 50], [60, 50], [60, 60], [50, 60], [50, 50]
]]);
const blockDTouchingC = turf.polygon([[
    [60, 50], [70, 50], [70, 60], [60, 60], [60, 50]
]]);

console.log("\n--- Scenario 3: Two blocks touching exactly at their edges (no true overlap) ---");
const intersection = turf.intersect(turf.featureCollection([blockC, blockDTouchingC]));
// Note: turf.intersect signature: turf.intersect(poly1, poly2) for older versions, or featureCollection for newer. 
// AcreLogic uses: turf.intersect(proposed, { type: 'Feature', properties: {}, geometry: block.geometry })
const oldLogic3 = !!turf.intersect(turf.featureCollection([blockC, blockDTouchingC]));
console.log(`[OLD LOGIC] turf.intersect is truthy? ${oldLogic3 ? "YES (FALSE POSITIVE ALERT)" : "NO"}`);

const newLogic3 = intersection && turf.area(intersection) > 0.01;
console.log(`[NEW LOGIC] intersection area > 0.01? ${newLogic3 ? "YES" : "NO (PASS - ALLOWED TO SNAP/TOUCH)"}`);

// 5. Simulate Block E overlapping Block C
const blockEOverlapping = turf.polygon([[
    [55, 55], [65, 55], [65, 65], [55, 65], [55, 55]
]]);
console.log("\n--- Scenario 4: Two blocks actually overlapping ---");
const intersection2 = turf.intersect(turf.featureCollection([blockC, blockEOverlapping]));
const newLogic4 = intersection2 && turf.area(intersection2) > 0.01;
console.log(`[NEW LOGIC] intersection area > 0.01? ${newLogic4 ? "YES (CORRECT - TRIGGER ALERT)" : "NO"}`);

