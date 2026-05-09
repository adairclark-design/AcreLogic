console.log("=== FarmSatelliteScreen Block Naming Logic Verification ===");

// Simulating the existing blocks in localStorage
const existingBlocks = [
    { name: 'Block 1' },
    { name: 'Block 2' },
    { name: 'Farm Area' }, // A block with a non-standard name
    { name: 'block 4' }    // Testing case insensitivity
];

// The logic from the app
const getNextBlockName = (blocks) => {
    let blockNum = 1;
    const usedNames = new Set(blocks.map(b => b.name?.toLowerCase()));
    while (usedNames.has(`block ${blockNum}`)) blockNum++;
    return `Block ${blockNum}`;
};

console.log("\n--- Scenario 1: Finding the next sequential number with a gap ---");
// Blocks 1, 2, and 4 exist. Block 3 is missing.
// Expectation: The logic should fill the gap and suggest "Block 3".
const nextName1 = getNextBlockName(existingBlocks);
console.log(`Current Blocks: ${existingBlocks.map(b => b.name).join(', ')}`);
console.log(`Suggested Name: ${nextName1}`);
console.log(`PASS? ${nextName1 === 'Block 3' ? 'YES ✅' : 'NO ❌'}`);

console.log("\n--- Scenario 2: Sequential numbering with no gaps ---");
// Add Block 3 to fill the gap.
existingBlocks.push({ name: 'Block 3' });
// Expectation: The logic should find 1, 2, 3, 4 are taken, and suggest "Block 5".
const nextName2 = getNextBlockName(existingBlocks);
console.log(`Current Blocks: ${existingBlocks.map(b => b.name).join(', ')}`);
console.log(`Suggested Name: ${nextName2}`);
console.log(`PASS? ${nextName2 === 'Block 5' ? 'YES ✅' : 'NO ❌'}`);

console.log("\n--- Scenario 3: Empty existing blocks array ---");
// The user starts fresh with no blocks.
const emptyBlocks = [];
// Expectation: The logic should start at "Block 1".
const nextName3 = getNextBlockName(emptyBlocks);
console.log(`Current Blocks: (none)`);
console.log(`Suggested Name: ${nextName3}`);
console.log(`PASS? ${nextName3 === 'Block 1' ? 'YES ✅' : 'NO ❌'}`);

