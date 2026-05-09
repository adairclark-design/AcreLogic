import fs from 'fs';
import { calculateGardenPlan } from './src/services/homeGardenCalculator.js';

const cropsData = JSON.parse(fs.readFileSync('./src/data/crops.json', 'utf8'));
const allCrops = cropsData.crops;

const testCrops = allCrops.filter(c => ['tomato_heirloom_beefsteak', 'tomato_sun_sugar', 'tomato_brads_atomic_grape'].includes(c.id));
const plan = calculateGardenPlan(testCrops, 5, null);

console.log(JSON.stringify(plan.items, null, 2));
