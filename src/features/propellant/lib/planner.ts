import type { ActiveOrder, Burn, FlightPlan, Tanks } from '../../../shared/document';
import { fuelFor, makeBurns } from '../../maneuvers/lib/burns';
import { MAIN_SHARE, AUX_SHARE, auxFuel, imbalance, mainFuel, usableFuel } from '../model/tanks';
import type { Draw } from './draw';
import { DRAW_GRID, SINGLE_TANK_DRAW, checkDraw } from './draw';
import type { MixPath } from './mix';
import { mixPath } from './mix';

export interface MixChoice {
  draws: readonly Draw[];
  path: MixPath;
  /** 本航程实际烧掉的料量。 */
  consumed: number;
  /** 完成航程后仍可用的料。 */
  reserve: number;
  finalOffset: number;
  tightest: number;
  final: Tanks;
}

export interface MixAttempt {
  ok: boolean;
  /** 可行的取料组合，按保留余量优先排序。 */
  feasible: readonly MixChoice[];
  /** 不可行组合里最有说明价值的一条：同油量、不同分布、制动失败。 */
  rejected: readonly MixChoice[];
  fallback: { ok: boolean; fuel: number; need: number };
  /** 无解时的首要原因，用于回退说明。 */
  reason?: string;
}

const consumedOf = (burns: readonly Burn[], mass: number) =>
  burns.reduce((sum, burn) => sum + fuelFor(burn, mass), 0);

/**
 * 枚举逐次取料组合：先筛出全程可执行（比例、罐量、重心都在限内）的方案，
 * 再保留若干不可执行方案，用于说明“同样油量、分布不同却无法制动”。
 */
export function planDraws(
  tanks: Tanks, burns: readonly Burn[], mass: number, override?: readonly Draw[],
): MixAttempt {
  const need = burns.reduce((sum, burn) => sum + fuelFor(burn, mass), 0);
  const feasible: MixChoice[] = [];
  const rejected: MixChoice[] = [];
  const evaluate = (draws: Draw[]) => {
    const path = mixPath(tanks, burns, mass, draws);
    const choice: MixChoice = {
      draws: [...draws], path,
      consumed: consumedOf(burns, mass),
      reserve: usableFuel(path.final),
      finalOffset: imbalance(path.final),
      tightest: path.steps.reduce((min, step) => Math.min(min, step.check.margin), Infinity),
      final: path.final,
    };
    (path.ok ? feasible : rejected).push(choice);
  };
  if (override) {
    evaluate([...override]);
  } else {
    const draws: Draw[] = [];
    const walk = (index: number, current: Tanks) => {
      if (index === burns.length) { evaluate(draws); return; }
      for (const alpha of DRAW_GRID) for (const beta of DRAW_GRID) {
        const draw = { alpha, beta };
        const check = checkDraw(current, burns[index], mass, draw);
        draws.push(draw);
        // 本次不可行也继续枚举，保留可解释的失败组合。
        walk(index + 1, check.after);
        draws.pop();
      }
    };
    walk(0, tanks);
  }
  feasible.sort((a, b) =>
    b.reserve - a.reserve
    || Math.abs(a.finalOffset) - Math.abs(b.finalOffset)
    || b.tightest - a.tightest);
  rejected.sort((a, b) =>
    (a.path.failure ?? 0) - (b.path.failure ?? 0)
    || Math.abs(a.reserve - (feasible[0]?.reserve ?? 0)) - Math.abs(b.reserve - (feasible[0]?.reserve ?? 0)));
  return {
    ok: feasible.length > 0,
    feasible: feasible.slice(0, 8),
    rejected: rejected.slice(0, 6),
    fallback: { ok: usableFuel(tanks) + 1e-7 >= need, fuel: usableFuel(tanks), need },
    reason: feasible.length === 0 ? primaryReason(tanks, burns, mass) : undefined,
  };
}

/** 无解时给出首要原因：先看罐量，再看几何偏心。 */
function primaryReason(tanks: Tanks, burns: readonly Burn[], mass: number): string {
  const need = burns.reduce((sum, burn) => sum + fuelFor(burn, mass), 0);
  if (mainFuel(tanks) < need * MAIN_SHARE - 1e-7 || auxFuel(tanks) < need * AUX_SHARE - 1e-7) {
    return '罐量不足';
  }
  return '重心偏移 · 无可行脉冲方向';
}

/** 单油箱回退口径：不分配罐位，只按总油量核算原航程。 */
export function fallbackPlan(
  order: ActiveOrder, plan: FlightPlan, time: number, tanks: Tanks, mass: number,
) {
  const burns = makeBurns(order, plan, time);
  const need = burns.reduce((sum, burn) => sum + fuelFor(burn, mass), 0);
  const fuel = usableFuel(tanks);
  return {
    burns, need, fuel,
    feasible: fuel + 1e-7 >= need,
    draws: burns.map(() => SINGLE_TANK_DRAW),
  };
}
