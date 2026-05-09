console.log("=== FarmSatelliteScreen Draw Create Intercept Logic Verification ===");

// 1. Setup mock environment
let stampDrawIdsRef = { current: {} };
let blocksSaved = [];
let drawnSqFt = 0;
let showPanel = false;
let activeFeatureId = null;

const planId = 'test_plan';
const loadBlocksForPlan = () => blocksSaved;
const generateBlockId = () => 'mock-id-123';
const saveBlock = (b) => blocksSaved.push(b);
const savePolygon = () => {};
const polygonAreaSqFt = () => 500;

let confirmResult = false;
let promptResult = null;

const windowMock = {
    confirm: (msg) => { console.log(`[Popup] confirm: "${msg}" -> User clicked ${confirmResult ? 'YES' : 'NO'}`); return confirmResult; },
    prompt: (msg, def) => { console.log(`[Popup] prompt: "${msg}" -> User entered "${promptResult}"`); return promptResult; },
    alert: (msg) => { console.log(`[Popup] alert: "${msg}"`); }
};

const promptForBlockName = (existingBlocks) => {
    let blockNum = 1;
    const usedNames = new Set(existingBlocks.map(b => b.name?.toLowerCase()));
    while (usedNames.has(`block ${blockNum}`)) blockNum++;
    let defaultName = `Block ${blockNum}`;
    while (true) {
        const input = windowMock.prompt('Name this new block:', defaultName);
        if (input === null) return null; // User cancelled
        const cleanName = input.trim();
        if (!cleanName) continue; // Prevent empty names
        const isDupe = existingBlocks.some(b => b.name.toLowerCase() === cleanName.toLowerCase());
        if (isDupe) {
            windowMock.alert(`The name "${cleanName}" is already in use on this farm. Please enter a unique name.`);
            defaultName = cleanName;
        } else {
            return cleanName;
        }
    }
};

const handleDrawUpdate = () => { console.log("=> handleDrawUpdate (Farm Boundary / default path) executed."); };

const triggerDrawCreate = (e) => {
    console.log(`\n--- Firing draw.create for feature ${e.features[0].id} ---`);
    if (!e.features || !e.features[0]) { handleDrawUpdate(); return; }
    const feat = e.features[0];

    if (!stampDrawIdsRef.current[feat.id]) {
        const wantsBlock = windowMock.confirm('Create A New Block?');
        if (wantsBlock) {
            const existingBlocks = loadBlocksForPlan(planId);
            const blockName = promptForBlockName(existingBlocks);
            if (blockName !== null) {
                const blockId = generateBlockId();
                stampDrawIdsRef.current = {
                    ...stampDrawIdsRef.current,
                    [feat.id]: { blockId, blockName },
                };
                const newBlock = { id: blockId, name: blockName };
                saveBlock(newBlock);
                savePolygon(blockId, feat.geometry);
                console.log("=> Stamp block creation path executed. Block saved and styled.");
                return;
            } else {
                console.log("=> User cancelled name prompt. Falling back to default boundary.");
            }
        }
    }

    if (feat.geometry?.coordinates) {
        const sqFt = polygonAreaSqFt(feat.geometry.coordinates[0]);
        activeFeatureId = feat.id;
        drawnSqFt = sqFt;
        showPanel = sqFt > 100;
    }
    handleDrawUpdate(e);
};


// --- Scenario 1: User says NO to "Create A New Block?" ---
confirmResult = false;
triggerDrawCreate({ features: [{ id: 'draw-feat-1', geometry: { coordinates: [[1,1]] } }] });
console.log(`Is Stamp: ${!!stampDrawIdsRef.current['draw-feat-1']}`); // Should be false
console.log(`Blocks Saved: ${blocksSaved.length}`); // Should be 0


// --- Scenario 2: User says YES, provides name ---
confirmResult = true;
promptResult = "My Custom Block";
triggerDrawCreate({ features: [{ id: 'draw-feat-2', geometry: { coordinates: [[1,1]] } }] });
console.log(`Is Stamp: ${!!stampDrawIdsRef.current['draw-feat-2']}`); // Should be true
console.log(`Blocks Saved: ${blocksSaved.length}`); // Should be 1
console.log(`Block Name: ${blocksSaved[0].name}`); // Should be "My Custom Block"


// --- Scenario 3: User says YES, but cancels the name prompt ---
confirmResult = true;
promptResult = null; // User hits Cancel on the prompt
triggerDrawCreate({ features: [{ id: 'draw-feat-3', geometry: { coordinates: [[1,1]] } }] });
console.log(`Is Stamp: ${!!stampDrawIdsRef.current['draw-feat-3']}`); // Should be false
console.log(`Blocks Saved: ${blocksSaved.length}`); // Should be 1 (still just the one from Scenario 2)


