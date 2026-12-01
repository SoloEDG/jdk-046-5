import type {
  ActiveOrder, FlightEvent, FlightFrame, FlightPlan, FlightResult, Tanks, Voyage,
} from '../../../shared/document';
import { add, scale } from '../../../shared/geometry';
import { HULL_MASS, loadMass, shipMass } from '../../cargo';
import { portState } from '../../orbits';
import { settleDock } from '../../orders';
import { SINGLE_TANK_DRAW, checkDraw, type Draw } from '../../propellant/lib/draw';
import { planDraws } from '../../propellant/lib/planner';
import { totalFuel } from '../../propellant/model/tanks';
import { fuelFor, makeBurns } from '../lib/burns';
import { canDock } from '../lib/capture';
import { ARRIVAL_TAIL, STEP } from './constants';

interface Input {
  id: number;
  order: ActiveOrder;
  plan: FlightPlan;
  cargoIds: readonly string[];
  time: number;
  tanks: Tanks;
  /** 用户选定的取料组合；缺省自动选保留余量最多的一组。 */
  draws?: readonly Draw[];
}

export interface DrawResolution {
  draws: readonly Draw[];
  /** true 走四罐配料；false 表示无解，回退单油箱口径。 */
  mixed: boolean;
  reason?: string;
  fallbackFuel: number;
  fallbackNeed: number;
}

export function resolveDraws(
  order: ActiveOrder, plan: FlightPlan, time: number, tanks: Tanks, mass: number,
  preferred?: readonly Draw[],
): DrawResolution {
  const burns = makeBurns(order, plan, time);
  const need = burns.reduce((sum, burn) => sum + fuelFor(burn, mass), 0);
  const attempt = planDraws(tanks, burns, mass);
  const chosen = preferred && isFeasible(attempt, preferred, burns.length)
    ? preferred
    : attempt.feasible[0]?.draws;
  if (chosen) {
    return { draws: chosen, mixed: true, fallbackFuel: totalFuel(tanks), fallbackNeed: need };
  }
  return {
    draws: burns.map(() => SINGLE_TANK_DRAW), mixed: false,
    reason: attempt.reason,
    fallbackFuel: totalFuel(tanks), fallbackNeed: need,
  };
}

const isFeasible = (attempt: ReturnType<typeof planDraws>, draws: readonly Draw[], count: number) =>
  draws.length === count && attempt.feasible.some(choice =>
    choice.draws.every((draw, index) => Math.abs(draw.alpha - draws[index].alpha) < 1e-9
      && Math.abs(draw.beta - draws[index].beta) < 1e-9));

export function simulateVoyage({ id, order, plan, cargoIds, time, tanks, draws: preferred }: Input): Voyage {
  const mass = shipMass(cargoIds);
  const burns = makeBurns(order, plan, time);
  const resolution = resolveDraws(order, plan, time, tanks, mass, preferred);
  const { draws, mixed } = resolution;
  const launch = burns[0].time;
  const limit = launch + plan.coast + ARRIVAL_TAIL;
  let frame: FlightFrame = {
    time, ...portState(order.origin, time), fuel: totalFuel(tanks), tanks, mass,
  };
  const frames: FlightFrame[] = [frame];
  const events: FlightEvent[] = [];
  let result: FlightResult = 'missed';
  let reward = 0;

  for (let next = time; next <= limit + STEP; ) {
    const dt = next - frame.time;
    const state = next <= launch ? portState(order.origin, next)
      : { position: add(frame.position, scale(frame.velocity, dt)), velocity: frame.velocity };
    frame = { ...frame, ...state, time: next };
    const burn = burns.find(item => Math.abs(item.time - next) < 1e-7);
    if (burn) {
      const index = burns.indexOf(burn);
      const draw = draws[index] ?? SINGLE_TANK_DRAW;
      const check = checkDraw(frame.tanks, burn, frame.mass, draw);
      const need = fuelFor(burn, frame.mass);
      const enough = mixed ? check.ok : need <= frame.fuel + 1e-7;
      if (!enough) {
        result = 'outOfFuel';
        events.push({
          time: next, kind: 'miss',
          label: mixed ? `点火失败 · ${check.reason ?? '取料受限'}` : '点火失败 · 燃料不足',
          draw: mixed ? check.take : undefined, tanks: frame.tanks,
        });
        frames.push(frame);
        break;
      }
      // 油表始终等于四罐之和；混合取料按实际罐位扣减，回退时按比例摊薄四罐。
      const nextTanks = mixed ? check.after : drainProportional(frame.tanks, need);
      frame = {
        ...frame,
        fuel: totalFuel(nextTanks),
        tanks: nextTanks,
        velocity: add(frame.velocity, burn.delta),
      };
      events.push({
        time: next, kind: index === 0 ? 'launch' : 'burn', label: burn.label,
        draw: mixed ? check.take : undefined, tanks: nextTanks,
      });
    }
    if (next > launch && canDock(frame, order.target)) {
      ({ result, reward } = settleDock(order, cargoIds, next));
      const delivered = result === 'delivered';
      if (delivered) frame = { ...frame, mass: Math.max(HULL_MASS, frame.mass - loadMass(order.cargoIds)) };
      events.push({ time: next, kind: 'dock', label: delivered ? '交会 · 已卸货' : '交会 · 未交付' });
      frames.push(frame);
      break;
    }
    if (next >= limit) {
      events.push({ time: next, kind: 'miss', label: '错过交会 · 拖船返航' });
      frames.push(frame);
      break;
    }
    frames.push(frame);
    const upcoming = burns.find(item => item.time > next + 1e-7);
    next = Math.min(next + STEP, upcoming?.time ?? Infinity, limit);
  }

  return {
    id, origin: order.origin, order, frames, events, result, reward,
    drawPlan: mixed ? draws : undefined,
    fallback: !mixed,
    fallbackReason: mixed ? undefined : resolution.reason,
  };
}

/** 单油箱回退时四罐按同一比例摊薄，保证回放里油表与四只罐读数仍能逐次对账。 */
function drainProportional(tanks: Tanks, cost: number): Tanks {
  const total = totalFuel(tanks);
  const ratio = total > 1e-9 ? Math.max(0, 1 - cost / total) : 0;
  return {
    leftMain: tanks.leftMain * ratio, leftAux: tanks.leftAux * ratio,
    rightMain: tanks.rightMain * ratio, rightAux: tanks.rightAux * ratio,
  };
}
