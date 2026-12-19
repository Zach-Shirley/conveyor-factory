// Static game data: items, recipes, machines, tech shop, contracts, achievements.

export const GAME_ID = 'conveyor-factory';

// shape: 0 round ore, 1 square plate, 2 cog, 3 coil, 4 chip, 5 diamond, 6 hex, 7 star
export const ITEMS = {
  ore_iron:    { name: 'Iron ore',     color: '#9aa3ad', shape: 0, value: 1 },
  ore_copper:  { name: 'Copper ore',   color: '#e0864a', shape: 0, value: 1 },
  stone:       { name: 'Stone',        color: '#b8ad98', shape: 0, value: 1 },
  coal:        { name: 'Coal',         color: '#3b3d44', shape: 0, value: 1.5 },
  quartz:      { name: 'Quartz',       color: '#e9d7f5', shape: 0, value: 2 },
  plate_iron:  { name: 'Iron plate',   color: '#c9d2dc', shape: 1, value: 3 },
  plate_copper:{ name: 'Copper plate', color: '#f09a5c', shape: 1, value: 3 },
  brick:       { name: 'Brick',        color: '#c0573f', shape: 1, value: 3 },
  glass:       { name: 'Glass',        color: '#9fe7ff', shape: 5, value: 5 },
  gear:        { name: 'Gear',         color: '#d9dee5', shape: 2, value: 8 },
  wire:        { name: 'Wire',         color: '#ffb36b', shape: 3, value: 2.5 },
  steel:       { name: 'Steel',        color: '#7f8ea3', shape: 1, value: 12 },
  circuit:     { name: 'Circuit',      color: '#4fd18b', shape: 4, value: 16 },
  battery:     { name: 'Battery',      color: '#ffd34d', shape: 6, value: 11 },
  motor:       { name: 'Motor',        color: '#6aa8ff', shape: 2, value: 70 },
  frame:       { name: 'Frame',        color: '#a38a7a', shape: 6, value: 55 },
  processor:   { name: 'Processor',    color: '#3ce0c6', shape: 4, value: 75 },
  robot_arm:   { name: 'Robot arm',    color: '#ff6b6b', shape: 7, value: 330 },
  drone:       { name: 'Drone',        color: '#c77dff', shape: 7, value: 750 },
  satellite:   { name: 'Satellite',    color: '#fff3b0', shape: 7, value: 5200 },
  quantum_chip:{ name: 'Quantum chip', color: '#b388ff', shape: 4, value: 260 },
  station:     { name: 'Space station',color: '#7df9ff', shape: 6, value: 20000 },
};

export const ORES = ['ore_iron', 'ore_copper', 'stone', 'coal', 'quartz'];

// machine: which machine type crafts it. tier: contract tier needed to select it.
export const RECIPES = {
  plate_iron:   { machine: 'smelter', in: { ore_iron: 1 }, out: 1, time: 2, tier: 0 },
  plate_copper: { machine: 'smelter', in: { ore_copper: 1 }, out: 1, time: 2, tier: 0 },
  brick:        { machine: 'smelter', in: { stone: 2 }, out: 1, time: 2.5, tier: 0 },
  glass:        { machine: 'smelter', in: { quartz: 1 }, out: 1, time: 2.5, tier: 4 },
  gear:         { machine: 'assembler', in: { plate_iron: 2 }, out: 1, time: 2, tier: 0 },
  wire:         { machine: 'assembler', in: { plate_copper: 1 }, out: 2, time: 1.5, tier: 0 },
  circuit:      { machine: 'assembler', in: { plate_iron: 1, wire: 3 }, out: 1, time: 3, tier: 3 },
  motor:        { machine: 'assembler', in: { steel: 1, gear: 2, circuit: 1 }, out: 1, time: 5, tier: 4 },
  frame:        { machine: 'assembler', in: { steel: 2, brick: 3 }, out: 1, time: 4, tier: 4 },
  processor:    { machine: 'assembler', in: { circuit: 2, glass: 1, wire: 2 }, out: 1, time: 6, tier: 5 },
  steel:        { machine: 'forge', in: { plate_iron: 2, coal: 1 }, out: 1, time: 3, tier: 0 },
  battery:      { machine: 'forge', in: { plate_copper: 1, coal: 2 }, out: 1, time: 3, tier: 5 },
  robot_arm:    { machine: 'fabricator', in: { motor: 1, processor: 1, frame: 1 }, out: 1, time: 8, tier: 0 },
  drone:        { machine: 'fabricator', in: { robot_arm: 1, battery: 2, processor: 1 }, out: 1, time: 10, tier: 6 },
  satellite:    { machine: 'fabricator', in: { drone: 4, frame: 4, processor: 4 }, out: 1, time: 20, tier: 7 },
  quantum_chip: { machine: 'assembler', in: { processor: 2, glass: 2, battery: 1 }, out: 1, time: 8, tier: 8 },
  station:      { machine: 'fabricator', in: { satellite: 2, quantum_chip: 4, frame: 8 }, out: 1, time: 40, tier: 8 },
};

// size is always 1x1 except the hub.
export const MACHINES = {
  belt:       { name: 'Belt',        cost: 2,    color: '#3a3f4a', key: '1', desc: 'Moves items. Drag to draw a line.' },
  extractor:  { name: 'Extractor',   cost: 20,   color: '#d4a017', key: '2', desc: 'Place on an ore patch. Mines ore out of its arrow side.' },
  smelter:    { name: 'Smelter',     cost: 60,   color: '#d9534f', key: '3', desc: 'Ore in, plates out. Picks its recipe from what it is fed.', tech: 'smelter' },
  splitter:   { name: 'Splitter',    cost: 40,   color: '#5bc0de', key: '4', desc: 'Takes items from behind; deals them left, ahead and right in turn.', tech: 'splitter' },
  assembler:  { name: 'Assembler',   cost: 200,  color: '#5c9dff', key: '5', desc: 'Combines parts. Tap it with the hand to pick a recipe.', tech: 'assembler' },
  sorter:     { name: 'Sorter',      cost: 150,  color: '#9b6bff', key: '6', desc: 'Chosen item goes left, everything else goes ahead.', tech: 'sorter' },
  forge:      { name: 'Forge',       cost: 500,  color: '#ff8a3d', key: '7', desc: 'Hot recipes that burn coal: steel and batteries.', tech: 'forge' },
  bridge:     { name: 'Bridge',      cost: 80,   color: '#6c7a89', key: '8', desc: 'Carries items over up to 4 tiles to the next bridge ahead.', tech: 'bridge' },
  fabricator: { name: 'Fabricator',  cost: 3000, color: '#e0479e', key: '9', desc: 'Builds the big stuff: robot arms, drones, satellites.', tech: 'fabricator' },
};
export const TOOL_ORDER = ['belt', 'extractor', 'smelter', 'splitter', 'assembler', 'sorter', 'forge', 'bridge', 'fabricator'];

// Extractors get pricier as you build more of them; everything else is flat.
export function machineCost(type, count) {
  const base = MACHINES[type].cost;
  if (type === 'extractor') return Math.round(base * Math.pow(1 + count / 12, 2));
  return base;
}

// Tech shop. tier = contract tier required to buy. req = other tech ids.
// effect: {stat: value} — levels of the same stat take the max.
export const TECH = [
  { id: 'smelter',   name: 'Smelter',            cost: 40,      tier: 1, req: [],             desc: 'Unlocks the Smelter: ore becomes plates worth 3×.' },
  { id: 'splitter',  name: 'Splitter',           cost: 150,     tier: 1, req: ['smelter'],    desc: 'Unlocks the Splitter, to feed several machines from one belt.' },
  { id: 'belt1',     name: 'Greased belts',      cost: 250,     tier: 1, req: [],             desc: 'Belts move 50% faster.', fx: { belt: 1.5 } },
  { id: 'ext1',      name: 'Sharper drills',     cost: 300,     tier: 1, req: [],             desc: 'Extractors mine 50% faster.', fx: { ext: 1.5 } },
  { id: 'assembler', name: 'Assembler',          cost: 450,     tier: 2, req: ['smelter'],    desc: 'Unlocks the Assembler: gears and wire.' },
  { id: 'market1',   name: 'Trade route',        cost: 900,     tier: 2, req: [],             desc: 'Everything sells for 25% more.', fx: { market: 1.25 } },
  { id: 'bridge',    name: 'Bridge',             cost: 600,     tier: 2, req: [],   desc: 'Unlocks Bridges: hop items over up to 4 tiles.' },
  { id: 'sorter',    name: 'Sorter',             cost: 1800,    tier: 3, req: ['splitter'],   desc: 'Unlocks the Sorter: pull one item type off a mixed belt.' },
  { id: 'forge',     name: 'Forge',              cost: 2500,    tier: 3, req: ['assembler'],  desc: 'Unlocks the Forge: iron plates + coal make steel.' },
  { id: 'mach1',     name: 'Tuned motors',       cost: 3500,    tier: 3, req: ['assembler'],  desc: 'Smelters, assemblers, forges and fabricators work 50% faster.', fx: { mach: 1.5 } },
  { id: 'belt2',     name: 'Roller belts',       cost: 5000,    tier: 3, req: ['belt1'],      desc: 'Belts move twice the base speed.', fx: { belt: 2 } },
  { id: 'ext2',      name: 'Diamond drills',     cost: 6000,    tier: 3, req: ['ext1'],       desc: 'Extractors mine twice the base speed.', fx: { ext: 2 } },
  { id: 'off1',      name: 'Night shift',        cost: 4000,    tier: 3, req: [],             desc: 'Offline: up to 4 h at 55% (was 2 h at 40%).', fx: { offH: 4, offE: 0.55 } },
  { id: 'market2',   name: 'Export license',     cost: 12000,   tier: 4, req: ['market1'],    desc: 'Everything sells for 60% more than base.', fx: { market: 1.6 } },
  { id: 'mach2',     name: 'Servo upgrade',      cost: 25000,   tier: 4, req: ['mach1'],      desc: 'Machines work twice the base speed.', fx: { mach: 2 } },
  { id: 'fabricator',name: 'Fabricator',         cost: 40000,   tier: 5, req: ['forge'],      desc: 'Unlocks the Fabricator: robot arms and beyond.' },
  { id: 'ext3',      name: 'Laser drills',       cost: 50000,   tier: 5, req: ['ext2'],       desc: 'Extractors mine 3× base speed.', fx: { ext: 3 } },
  { id: 'belt3',     name: 'Mag-lev belts',      cost: 80000,   tier: 5, req: ['belt2'],      desc: 'Belts move 3× base speed.', fx: { belt: 3 } },
  { id: 'off2',      name: 'Foreman AI',         cost: 60000,   tier: 5, req: ['off1'],       desc: 'Offline: up to 8 h at 70%.', fx: { offH: 8, offE: 0.7 } },
  { id: 'market3',   name: 'Global brand',       cost: 120000,  tier: 5, req: ['market2'],    desc: 'Everything sells for 2.2× base.', fx: { market: 2.2 } },
  { id: 'mach3',     name: 'Overclock',          cost: 300000,  tier: 6, req: ['mach2'],      desc: 'Machines work 3× base speed.', fx: { mach: 3 } },
  { id: 'ext4',      name: 'Plasma drills',      cost: 500000,  tier: 6, req: ['ext3'],       desc: 'Extractors mine 4× base speed.', fx: { ext: 4 } },
  { id: 'market4',   name: 'Luxury line',        cost: 450000,  tier: 6, req: ['market3'],    desc: 'Everything sells for 3× base.', fx: { market: 3 } },
  { id: 'off3',      name: 'Lights-out factory', cost: 400000,  tier: 6, req: ['off2'],       desc: 'Offline: up to 12 h at 85%.', fx: { offH: 12, offE: 0.85 } },
  { id: 'belt4',     name: 'Hyper belts',        cost: 1500000, tier: 7, req: ['belt3'],      desc: 'Belts move 4× base speed.', fx: { belt: 4 } },
  { id: 'mach4',     name: 'Quantum servos',     cost: 4000000, tier: 7, req: ['mach3'],      desc: 'Machines work 4× base speed.', fx: { mach: 4 } },
  { id: 'market5',   name: 'Galactic market',    cost: 6000000, tier: 7, req: ['market4'],    desc: 'Everything sells for 4.5× base.', fx: { market: 4.5 } },
  { id: 'ext5',      name: 'Core taps',          cost: 60000000, tier: 8, req: ['ext4'],      desc: 'Extractors mine 6× base speed.', fx: { ext: 6 } },
  { id: 'mach5',     name: 'Zero-point drives',  cost: 80000000, tier: 8, req: ['mach4'],     desc: 'Machines work 6× base speed.', fx: { mach: 6 } },
];
export const TECH_BY_ID = Object.fromEntries(TECH.map(t => [t.id, t]));

// Map: full grid is MAP_W×MAP_H; MAP_SIZES are the unlocked square sizes, centred on the hub.
export const MAP_W = 48, MAP_H = 48;
export const MAP_SIZES = [14, 22, 30, 38, 48];

// Story contracts, in order. tier: tier reached when done. map: map size index unlocked.
export const CONTRACTS = [
  { needs: { ore_iron: 20 }, reward: 60, tier: 1, text: 'First shipment' },
  { needs: { plate_iron: 30 }, reward: 200, text: 'Plate order' },
  { needs: { plate_copper: 40, brick: 25 }, reward: 600, tier: 2, map: 1, text: 'Builders’ supply' },
  { needs: { gear: 150 }, reward: 2000, text: 'Gearbox maker' },
  { needs: { wire: 450, gear: 150 }, reward: 5000, tier: 3, map: 2, grant: ['bridge'], text: 'Wiring job', tip: 'Set an assembler to <b>Wire</b>: 1 copper plate makes 2 wire. You need gears as well, so run two separate lines into the Hub.' },
  { needs: { circuit: 300 }, reward: 14000, text: 'First electronics', tip: '<b>Circuits</b> need 1 iron plate + 3 wire. Feed one assembler from two sides: plates on one belt, wire on another. Belts in the way? Your free <b>Bridge</b>: place two facing the same way, the second 2–5 tiles ahead, and items hop over everything between.' },
  { needs: { steel: 300 }, reward: 20000, text: 'Steel beams', tip: '<b>Steel</b> comes from the Forge (Tech): 2 iron plates + 1 coal. Coal is the dark patch. A forge eats plates faster than one smelter makes them, so give each forge two iron smelters, and build a second forge to finish sooner.' },
  { needs: { circuit: 800, steel: 600 }, reward: 55000, tier: 4, map: 3, text: 'Control panels', tip: 'Sharing one belt for two items? A <b>Sorter</b> (Tech) sends the item you pick to its left and everything else straight on.' },
  { needs: { motor: 300 }, reward: 90000, text: 'Motor works', tip: '<b>Motors</b> take steel, 2 gears and a circuit. Out of sides? Merge parts onto one belt: a machine takes what it needs and passes the rest straight out its arrow side, so a mixed belt never jams. If a part comes in mixed with Hub traffic, a <b>Sorter</b> on that belt peels it off onto its own side.' },
  { needs: { frame: 500, glass: 1000 }, reward: 160000, tier: 5, text: 'Glass house', tip: '<b>Glass</b> is quartz (the pale patch) through a smelter. <b>Frames</b> are 2 steel + 3 bricks in an assembler. No room near the Hub? Tap the lines you have: find a spot between a steel belt and a brick belt, put a <b>Splitter</b> on each (it sends some items out its sides and the rest carries on), and point those sides into one Frame assembler. No brick belt yet? Stone (the grey patch) through a smelter makes bricks. The frames can join any moving belt into the Hub (tap a belt to check it isn\'t stopped).' },
  { needs: { processor: 1000 }, reward: 300000, text: 'Silicon valley', tip: '<b>Processors</b> are made in an <b>Assembler</b> (not the Fabricator): 2 circuits + 1 glass + 2 wire. Send your glass line into a Processor assembler instead of the Hub and bring circuits and wire in on another side. Circuits run out first: <b>Copy</b> a working circuit line to double it.' },
  { needs: { motor: 2000, battery: 2000 }, reward: 600000, tier: 6, text: 'Power tools', tip: '<b>Batteries</b> come from the Forge: 1 copper plate + 2 coal. Set a forge to Battery next to a coal patch and belt copper plates into it.' },
  { needs: { robot_arm: 500 }, reward: 1200000, text: 'Automation', tip: 'The <b>Fabricator</b> builds robot arms from a motor, a processor and a frame. You already make all three: turn your motor, processor and frame belts into one fabricator instead of the Hub. They can share a belt; parts it can\'t use yet pass straight through.' },
  { needs: { processor: 3000, robot_arm: 1200 }, reward: 2500000, tier: 7, map: 4, text: 'Robot fleet' },
  { needs: { drone: 800 }, reward: 5000000, text: 'Air delivery', tip: '<b>Drones</b>: a robot arm, 2 batteries and a processor in a fabricator. Turn your robot-arm belt into a new fabricator instead of the Hub, then bring batteries and processors in on one shared belt.' },
  { needs: { drone: 2500, battery: 12000 }, reward: 12000000, text: 'Drone swarm' },
  { needs: { satellite: 200 }, reward: 30000000, text: 'Orbit', tip: '<b>Satellites</b>: 4 drones, 4 frames and 4 processors in a fabricator. Same trick: send your drone line into it and share one belt for frames and processors.' },
  { needs: { satellite: 800 }, reward: 100000000, tier: 8, text: 'Constellation' },
  { needs: { quantum_chip: 1200 }, reward: 200000000, text: 'Quantum leap', tip: 'Tier 8: <b>Quantum chips</b> are 2 processors + 2 glass + 1 battery in an assembler. Copy a working processor line with the <b>Copy</b> tool to grow fast.' },
  { needs: { quantum_chip: 3000, satellite: 400 }, reward: 450000000, text: 'Ground control' },
  { needs: { station: 150 }, reward: 3000000000, text: 'Station in orbit', tip: 'The last build: a <b>Space station</b> takes 2 satellites, 4 quantum chips and 8 frames in a fabricator.' },
];

// After the story: endless contracts that grow.
export function endlessContract(k) {
  const picks = [
    { satellite: 40 }, { drone: 150, robot_arm: 60 }, { satellite: 30, motor: 300 },
    { processor: 600, frame: 300 }, { satellite: 60 }, { station: 3, quantum_chip: 200 }, { quantum_chip: 400 },
  ];
  const base = picks[k % picks.length];
  const mult = Math.pow(1.35, k);
  const needs = {};
  let worth = 0;
  for (const [i, n] of Object.entries(base)) { needs[i] = Math.ceil(n * mult); worth += needs[i] * ITEMS[i].value; }
  return { needs, reward: Math.round(worth * 6), text: `Mega order ${k + 1}`, endless: true };
}

export function contractAt(idx) {
  return idx < CONTRACTS.length ? CONTRACTS[idx] : endlessContract(idx - CONTRACTS.length);
}

// Starting lands. Plains is the original open map; Canyon turns the ore layout a quarter turn,
// grows each patch a little and lays rock ridges you must belt around (or bridge over).
export const BIOMES = {
  plains: { name: 'Plains', desc: 'Open ground. The classic start.' },
  canyon: { name: 'Canyon', desc: 'Rock ridges to route around, richer ore. Bridges (Tech) hop the rock.' },
};

// Patches: [dx, dy, radius, ore, mapIndex]. Relative to map centre.
export const PATCHES = [
  [-4, -4, 1.8, 'ore_iron'], [4, -4, 1.6, 'ore_copper'], [-4, 4, 1.6, 'stone'], [4, 4, 1.3, 'ore_iron'],
  [8, 5, 1.9, 'coal'], [-9, 0, 2.1, 'ore_iron'], [8, -8, 1.8, 'ore_copper'],
  [0, -12, 1.9, 'quartz'], [3, 13, 2.0, 'ore_iron'], [-11, -9, 2.2, 'ore_copper'], [-8, 11, 2.0, 'coal'], [11, 11, 1.8, 'stone'], [12, -1, 1.8, 'ore_iron'],
  [15, -13, 2.6, 'ore_iron'], [14, 14, 2.5, 'ore_copper'], [-15, 14, 2.2, 'quartz'], [16, 4, 2.0, 'coal'], [-16, -3, 2.1, 'stone'],
  [-20, -19, 3.2, 'ore_iron'], [20, -20, 3.2, 'ore_copper'], [-21, 6, 2.8, 'coal'], [21, 19, 2.9, 'quartz'], [-3, 21, 2.6, 'stone'], [21, 4, 2.6, 'ore_iron'], [-20, 19, 2.6, 'ore_copper'], [4, -21, 2.4, 'coal'],
];

export const ACHIEVEMENTS = [
  { id: 'first_sale', name: 'Open for business', desc: 'Deliver your first item to the Hub.' },
  { id: 'first_plate', name: 'Hot metal', desc: 'Smelt your first plate.' },
  { id: 'first_gear', name: 'Cogs turning', desc: 'Make a gear.' },
  { id: 'first_circuit', name: 'Electrified', desc: 'Make a circuit.' },
  { id: 'first_steel', name: 'Forged', desc: 'Make steel.' },
  { id: 'first_motor', name: 'Torque', desc: 'Make a motor.' },
  { id: 'first_robot', name: 'Hello, arm', desc: 'Make a robot arm.' },
  { id: 'first_drone', name: 'Lift-off', desc: 'Make a drone.' },
  { id: 'first_sat', name: 'Orbital', desc: 'Make a satellite.' },
  { id: 'items_1k', name: 'Busy belts', desc: 'Deliver 1,000 items.' },
  { id: 'items_100k', name: 'Mass production', desc: 'Deliver 100,000 items.' },
  { id: 'cash_1k', name: 'Pocket money', desc: 'Earn $1,000 in total.' },
  { id: 'cash_100k', name: 'Six figures', desc: 'Earn $100K in total.' },
  { id: 'cash_10m', name: 'Industrialist', desc: 'Earn $10M in total.' },
  { id: 'cash_1b', name: 'Tycoon', desc: 'Earn $1B in total.' },
  { id: 'contracts_5', name: 'Reliable', desc: 'Complete 5 contracts.' },
  { id: 'contracts_10', name: 'Trusted supplier', desc: 'Complete 10 contracts.' },
  { id: 'contracts_story', name: 'Mission complete', desc: 'Complete every story contract.' },
  { id: 'first_quantum', name: 'Superposition', desc: 'Make a quantum chip.' },
  { id: 'first_station', name: 'Home in orbit', desc: 'Make a space station.' },
  { id: 'belts_100', name: 'Spaghetti', desc: 'Have 100 belts at once.' },
  { id: 'belts_500', name: 'Belt city', desc: 'Have 500 belts at once.' },
  { id: 'ext_20', name: 'Drill team', desc: 'Have 20 extractors at once.' },
  { id: 'splitter', name: 'Fair shares', desc: 'Build a splitter.' },
  { id: 'blueprint', name: 'Copy that', desc: 'Paste a blueprint.' },
  { id: 'map_max', name: 'Room to grow', desc: 'Unlock the full map.' },
  { id: 'tput_60', name: 'Steady flow', desc: 'Deliver 60 items a minute.' },
  { id: 'tput_600', name: 'Firehose', desc: 'Deliver 600 items a minute.' },
  { id: 'income_1k', name: 'Money printer', desc: 'Earn $1K a second.' },
  { id: 'offline', name: 'Night owl', desc: 'Come back to offline earnings.' },
  { id: 'tech_all', name: 'Fully researched', desc: 'Buy every tech.' },
];
