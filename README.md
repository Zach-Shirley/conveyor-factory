# Conveyor Factory

A grid automation sim for phone and desktop. Mine ore, draw belts, smelt and assemble ever more complex products, and ship them to the Hub. Contracts unlock tech tiers and more land; the tech shop spends your earnings on new machines and upgrades. The factory keeps earning (at a capped rate) while you're away.

A new factory starts on one of two lands: **Plains** (open ground) or **Canyon** (rock ridges you belt around or bridge over, with bigger ore patches).

After the second contract, buyers offer **rush orders** beside the story: pick one of three jobs, each for something the contract doesn't need, and deliver it in time for cash or a two-minute overdrive. Missing one costs nothing.

Play: https://zach-shirley.github.io/conveyor-factory/

## Controls
- Tap a tool, tap a tile to place. ⟳ Rotate sets the output arrow.
- Belt tool: drag to draw a line; it follows your finger round corners.
- Drop a machine on a belt and it takes the belt's place, facing the same way.
- The tutorial shows the first moves as see-through pieces on the map (`src/guide.js`).
- Hand: tap a machine to inspect it, pick a recipe, rotate or remove it. Drag to move the map; pinch to zoom.
- Desktop: wheel zoom, right-drag pan, keys 1–9 tools, R rotate, X remove, Q pick the building under the cursor, B copy/paste, T tech, C contracts, P pause, M mute.
- Copy & paste: pick Copy, drag a box over machines, then tap where the copy goes (tap the same spot again to build; mouse builds on click). Rotate turns the blueprint. Recipes and sorter choices come along.

## Development
Plain ES modules, no build step. `npm test` runs the simulation tests (node). `node tools/econ.mjs [secondsPerMachine]` runs the economy-model player that measures the length of the story arc. `node tools/bot.mjs [minutes] [seed] [actionScale]` is a real-layout player: it places extractors, machines and routed belts in the actual engine and reports when each contract finishes (`BIOME=canyon` plays the canyon map; `STAGE=1` builds the parts of drones and later products as separate Hub lines first, then turns them into the product).

All rights reserved; source is public to read.
