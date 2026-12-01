import type { Burn, Tanks } from '../../../shared/document';
import { imbalance } from '../model/tanks';
import type { Draw, DrawCheck } from './draw';
import { checkDraw } from './draw';

export interface MixStep {
  index: number;
  draw: Draw;
  check: DrawCheck;
  leftAfter: number;
  rightAfter: number;
  offsetAfter: number;
}

export interface MixPath {
  draws: readonly Draw[];
  steps: readonly MixStep[];
  ok: boolean;
  failure: number | null;
  final: Tanks;
}

export function mixPath(
  tanks: Tanks, burns: readonly Burn[], mass: number, draws: readonly Draw[],
): MixPath {
  const steps: MixStep[] = [];
  let current = tanks;
  let failure: number | null = null;
  for (let index = 0; index < burns.length; index += 1) {
    const draw = draws[index] ?? { alpha: .5, beta: .5 };
    const check = checkDraw(current, burns[index], mass, draw);
    steps.push({
      index, draw, check,
      leftAfter: check.after.leftMain + check.after.leftAux,
      rightAfter: check.after.rightMain + check.after.rightAux,
      offsetAfter: imbalance(check.after),
    });
    current = check.after;
    if (!check.ok && failure === null) failure = index;
  }
  return { draws, steps, ok: failure === null, failure, final: current };
}
