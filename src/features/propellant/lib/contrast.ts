import type { Burn, Tanks } from '../../../shared/document';
import type { MixAttempt, MixChoice } from './planner';
import { imbalance } from '../model/tanks';

export interface ContrastSide {
  label: string;
  choice: MixChoice;
  /** 转移点火后（制动前）四罐余量与总油量。 */
  midTanks: Tanks;
  midTotal: number;
  midOffset: number;
  /** 制动点火处的力矩与限值关系。 */
  brakeTorque: number;
  brakeLimit: number;
  brakeLateral: number;
  feasible: boolean;
  reason?: string;
}

export interface Contrast {
  /** 可制动的一套；若整单无解则为 null。 */
  ok: ContrastSide | null;
  /** 同中途油量但无法制动的一套。 */
  blocked: ContrastSide | null;
  /** 不可制动那侧的失败环节。 */
  blockedAt: 'brake' | 'launch' | null;
  sameMidTotal: boolean;
}

const midTanksOf = (choice: MixChoice): Tanks => {
  const first = choice.path.steps[0];
  return first ? first.check.after : { leftMain: 0, leftAux: 0, rightMain: 0, rightAux: 0 };
};

const describe = (choice: MixChoice, burns: readonly Burn[]): ContrastSide => {
  const midTanks = midTanksOf(choice);
  const brakeIndex = Math.min(1, burns.length - 1);
  const step = choice.path.steps[brakeIndex];
  return {
    label: choice.path.ok ? '可行方案' : '受阻方案',
    choice,
    midTanks,
    midTotal: midTanks.leftMain + midTanks.leftAux + midTanks.rightMain + midTanks.rightAux,
    midOffset: imbalance(midTanks),
    brakeTorque: step?.check.torque ?? 0,
    brakeLimit: step ? step.check.torque + step.check.margin : 0,
    brakeLateral: burns[brakeIndex]?.lateral ?? 0,
    feasible: choice.path.ok,
    reason: step?.check.reason,
  };
};

/**
 * 从同一订单的取料组合里挑出一对：到转移点火结束时总油量相同、剩余分布不同。
 * 一套制动可执行，另一套因重心偏移不可执行，用于解释“为什么其中一套可以制动”。
 */
export function contrastPair(attempt: MixAttempt, burns: readonly Burn[]): Contrast | null {
  const feasible = attempt.feasible[0];
  const rejected = attempt.rejected.map(choice => describe(choice, burns));
  if (!feasible) {
    const failed = rejected[0];
    return failed ? { ok: null, blocked: failed, blockedAt: blockedStage(failed), sameMidTotal: true } : null;
  }
  const target = describe(feasible, burns);
  const sameTotal = rejected.filter(side => Math.abs(side.midTotal - target.midTotal) < 1e-6 && side.midTotal > 0);
  const brakeBlocked = sameTotal
    .filter(side => side.choice.path.failure === 1 && side.reason === '重心偏移')
    .sort((a, b) => Math.abs(b.midOffset) - Math.abs(a.midOffset))[0];
  const blocked = brakeBlocked
    ?? sameTotal.sort((a, b) => Math.abs(b.midOffset) - Math.abs(a.midOffset))[0]
    ?? rejected[0]
    ?? null;
  if (!blocked) return { ok: target, blocked: null, blockedAt: null, sameMidTotal: true };
  return {
    ok: target, blocked,
    blockedAt: blockedStage(blocked),
    sameMidTotal: Math.abs(blocked.midTotal - target.midTotal) < 1e-6,
  };
}

const blockedStage = (side: ContrastSide): 'brake' | 'launch' =>
  side.choice.path.failure === 1 ? 'brake' : 'launch';
