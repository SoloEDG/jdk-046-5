import type { Burn, TankDraw, Tanks } from '../../../shared/document';
import { fuelFor } from '../../maneuvers/lib/burns';
import { AUX_SHARE, MAIN_SHARE, TORQUE_LIMIT, imbalance } from '../model/tanks';

/** 单次点火的取料：左舷承担的主料比例 alpha 与辅料比例 beta。 */
export interface Draw {
  alpha: number;
  beta: number;
}

export interface DrawCheck {
  ok: boolean;
  reason?: '罐量不足' | '重心偏移';
  before: Tanks;
  after: Tanks;
  take: TankDraw;
  main: number;
  aux: number;
  /** 点火前归一化重心偏移（右重为正）。 */
  imbalance: number;
  torque: number;
  margin: number;
}

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function takeOf(burn: Burn, mass: number, draw: Draw): TankDraw {
  const main = fuelFor(burn, mass) * MAIN_SHARE;
  const aux = fuelFor(burn, mass) * AUX_SHARE;
  const alpha = clamp01(draw.alpha);
  const beta = clamp01(draw.beta);
  return {
    leftMain: alpha * main, leftAux: beta * aux,
    rightMain: (1 - alpha) * main, rightAux: (1 - beta) * aux,
  };
}

/** 两侧各按自身存量比例取料，罐位保持对称。 */
export function balancedDraw(tanks: Tanks): Draw {
  return {
    alpha: tanks.leftMain / Math.max(1e-9, tanks.leftMain + tanks.rightMain),
    beta: tanks.leftAux / Math.max(1e-9, tanks.leftAux + tanks.rightAux),
  };
}

/** 无解回退单油箱时，两舷各半取料，保持四罐读数对称。 */
export const SINGLE_TANK_DRAW: Draw = { alpha: .5, beta: .5 };

/** 一次点火是否取到规定比例、罐量足够，并且偏心没有大到让脉冲无法执行。 */
export function checkDraw(tanks: Tanks, burn: Burn, mass: number, draw: Draw): DrawCheck {
  const take = takeOf(burn, mass, draw);
  const shortage = (Object.keys(take) as (keyof TankDraw)[]).some(id => take[id] > tanks[id] + 1e-9);
  const after = shortage ? tanks : {
    leftMain: tanks.leftMain - take.leftMain,
    leftAux: tanks.leftAux - take.leftAux,
    rightMain: tanks.rightMain - take.rightMain,
    rightAux: tanks.rightAux - take.rightAux,
  };
  const offset = imbalance(tanks);
  const torque = Math.abs(offset) * burn.lateral;
  const margin = TORQUE_LIMIT - torque;
  return {
    ok: !shortage && margin >= -1e-9,
    reason: shortage ? '罐量不足' : margin < -1e-9 ? '重心偏移' : undefined,
    before: tanks, after, take,
    main: fuelFor(burn, mass) * MAIN_SHARE,
    aux: fuelFor(burn, mass) * AUX_SHARE,
    imbalance: offset, torque, margin,
  };
}

/** 取料网格：每次点火左右两舷的分配以四分之一为步长。 */
export const DRAW_GRID: readonly number[] = [0, .25, .5, .75, 1];
