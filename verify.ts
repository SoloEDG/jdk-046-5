import { simulateVoyage } from './src/features/maneuvers/model/voyage';
import { makeBurns, fuelFor } from './src/features/maneuvers/lib/burns';
import { planDraws } from './src/features/propellant/lib/planner';
import { contrastPair } from './src/features/propellant/lib/contrast';
import {
  EMPTY_TANKS, FULL_TANKS, MAIN_SHARE, AUX_SHARE, TANK_IDS, totalFuel,
} from './src/features/propellant/model/tanks';
import { CONTRACTS } from './src/features/orders/model/contracts';
import type { ActiveOrder, FlightPlan, Tanks } from './src/shared/document';

const massOf: Record<string, number> = { medicine: 3.4, cells: 4.6, samples: 3.1, valves: 5.2 };
const INIT: FlightPlan = { wait: 10, coast: 38, correction: { x: 0, y: 0 }, guidedBrake: true };

let failures = 0;
const fail = (message: string) => { failures += 1; console.log('FAIL:', message); };
const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

for (const contract of CONTRACTS) {
  const order: ActiveOrder = { ...contract, deadline: contract.duration };
  const mass = 12 + contract.cargoIds.reduce((s, id) => s + massOf[id], 0);
  const burns = makeBurns(order, INIT, 0);
  const attempt = planDraws(FULL_TANKS, burns, mass);
  if (!attempt.ok) { fail(`${contract.id}: no feasible draw combo`); continue; }

  const voyage = simulateVoyage({ id: 1, order, plan: INIT, cargoIds: contract.cargoIds, time: 0, tanks: FULL_TANKS });
  if (voyage.fallback) fail(`${contract.id}: unexpectedly fell back to single tank`);
  if (voyage.result !== 'delivered' && voyage.result !== 'late') {
    fail(`${contract.id}: voyage result ${voyage.result}`);
  }

  // 1. Each launch/burn takes exactly the required ratio and matches the four-tank ledger.
  let arm = { ...FULL_TANKS };
  let drawsChecked = 0;
  for (const event of voyage.events.filter(item => item.kind === 'launch' || item.kind === 'burn')) {
    const draw = event.draw;
    if (!draw) { fail(`${contract.id}: missing draw on ${event.label}`); continue; }
    const main = draw.leftMain + draw.rightMain;
    const aux = draw.leftAux + draw.rightAux;
    if (!close(main / aux, MAIN_SHARE / AUX_SHARE, 1e-6)) fail(`${contract.id}: ratio broken ${main}/${aux}`);
    if (main + aux <= 0) fail(`${contract.id}: zero draw`);
    for (const id of TANK_IDS) {
      if (!close(arm[id] - draw[id], event.tanks![id])) fail(`${contract.id}: ${id} ledger mismatch at ${event.time}`);
    }
    arm = event.tanks!;
    drawsChecked += 1;
  }
  if (drawsChecked !== burns.length) fail(`${contract.id}: ${drawsChecked} draws vs ${burns.length} burns`);

  // 2. Frame fuel equals tank total in mixed mode.
  for (const frame of voyage.frames) {
    if (!close(frame.fuel, totalFuel(frame.tanks))) fail(`${contract.id}: frame fuel mismatch at ${frame.time}`);
  }

  // 3. Burned propellant equals the legacy single-tank budget.
  const legacy = burns.reduce((sum, burn) => sum + fuelFor(burn, mass), 0);
  const burned = totalFuel(FULL_TANKS) - totalFuel(voyage.frames.at(-1)!.tanks);
  if (!close(burned, legacy)) fail(`${contract.id}: burned ${burned} vs legacy ${legacy}`);

  // 4. Contrast pair: same mid fuel, different distribution, only one can brake.
  const pair = contrastPair(attempt, burns);
  if (!pair) fail(`${contract.id}: no contrast pair`);
  else {
    if (!pair.ok || !pair.blocked) fail(`${contract.id}: contrast pair incomplete`);
    else {
      if (!pair.sameMidTotal) fail(`${contract.id}: contrast mid totals differ`);
      if (!pair.ok.feasible) fail(`${contract.id}: feasible side of contrast is not feasible`);
      if (pair.blocked.feasible) fail(`${contract.id}: blocked side of contrast is actually feasible`);
      console.log(`${contract.id}: mid ${pair.ok.midTotal.toFixed(2)} u both; ok offset ${pair.ok.midOffset.toFixed(2)} vs blocked ${pair.blocked.midOffset.toFixed(2)} at ${pair.blockedAt}; ${pair.blocked.reason}`);
    }
  }
}

// 5. No-solution fallback preserves the original single-tank voyage, without touching tanks.
const empty = simulateVoyage({
  id: 2, order: { ...CONTRACTS[0], deadline: CONTRACTS[0].duration },
  plan: INIT, cargoIds: ['medicine'], time: 0, tanks: EMPTY_TANKS,
});
if (!empty.fallback) fail('empty tanks did not flag fallback');
if (empty.result !== 'outOfFuel') fail(`empty tanks result ${empty.result}`);
if (empty.frames.at(-1)!.fuel !== 0) fail('empty tanks burned phantom fuel');
for (const frame of empty.frames) {
  if (!close(totalFuel(frame.tanks), totalFuel(EMPTY_TANKS))) fail('fallback mutated tanks');
}

const partial: Tanks = { leftMain: 28.5, leftAux: 4, rightMain: 10, rightAux: 19 };
const partialVoyage = simulateVoyage({
  id: 3, order: { ...CONTRACTS[0], deadline: CONTRACTS[0].duration },
  plan: INIT, cargoIds: ['medicine'], time: 0, tanks: partial,
});
if (!partialVoyage.fallback) fail('partial tanks expected fallback');
if (!close(partialVoyage.frames[0].fuel, totalFuel(partial))) fail('fallback gauge should equal four-tank total');
for (const frame of partialVoyage.frames) {
  if (!close(frame.fuel, totalFuel(frame.tanks))) fail('fallback fuel gauge drifted from tanks');
}

if (failures === 0) console.log('ALL CHECKS PASSED');
else { console.log(`${failures} CHECK(S) FAILED`); process.exitCode = 1; }
