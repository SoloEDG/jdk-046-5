import { Ban, CheckCircle2, FlaskConical, Scale } from 'lucide-react';
import type { Burn } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import type { MixAttempt, MixChoice } from '../lib/planner';
import { contrastPair, type ContrastSide } from '../lib/contrast';
import { TANK_SHORT } from '../model/tanks';

const drawText = (choice: MixChoice) => choice.draws
  .map((draw, index) => `${index + 1}:${round(draw.alpha * 100, 0)}/${round(draw.beta * 100, 0)}`)
  .join(' · ');

/** 把每次点火的左右取料换算成从哪只罐取多少，便于和配料台、回放逐次对账。 */
const perTankText = (choice: MixChoice) => choice.draws.map((draw, index) => {
  const step = choice.path.steps[index];
  const take = step?.check.take;
  if (!take) return '';
  return `${index + 1}: ${(['leftMain', 'leftAux', 'rightMain', 'rightAux'] as const)
    .map(id => TANK_SHORT[id] + '−' + round(take[id]))
    .join(' ')}`;
}).join('；');

const tankText = (choice: MixChoice) =>
  (['leftMain', 'leftAux', 'rightMain', 'rightAux'] as const)
    .map(id => TANK_SHORT[id] + ' ' + round(choice.final[id])).join(' ');

const sideLine = (side: ContrastSide) => <div className={'contrast-row ' + (side.feasible ? 'ok' : 'bad')}>
  <span className="contrast-tag">{side.feasible ? <CheckCircle2 size={14} /> : <Ban size={14} />}{side.label}</span>
  <span>{side.choice.draws.map(draw => `${round(draw.alpha * 100, 0)}/${round(draw.beta * 100, 0)}`).join(' · ')}</span>
  <span>制动前 {round(side.midTotal)} u · 偏移 {round(side.midOffset, 2)}</span>
  <span className="contrast-why">{side.feasible
    ? `力矩 ${round(side.brakeTorque, 2)} ≤ 上限 ${round(side.brakeLimit, 2)}，制动方向可执行`
    : `${side.reason}：力矩 ${round(side.brakeTorque, 2)} ${side.brakeTorque > side.brakeLimit + 1e-9 ? '>' : '≤'} 上限 ${round(side.brakeLimit, 2)}`}</span>
</div>;

interface Props {
  attempt: MixAttempt | null;
  burns: readonly Burn[];
  selected: number;
  locked: boolean;
  onSelect: (index: number) => void;
}

export function MixPanel({ attempt, burns, selected, locked, onSelect }: Props) {
  if (!attempt) {
    return <section className="panel mix-panel">
      <div className="panel-head"><h2><FlaskConical size={16} /> 取料方案</h2><span className="meta">待接单</span></div>
      <div className="panel-body"><p className="empty">接单后可对比不同取料组合。</p></div>
    </section>;
  }
  const pair = contrastPair(attempt, burns);
  const index = Math.min(selected, Math.max(0, attempt.feasible.length - 1));
  const best = attempt.feasible[index];
  const brakeBlocked = pair?.blocked?.reason === '重心偏移' && pair.blockedAt === 'brake';
  return <section className="panel mix-panel">
    <div className="panel-head"><h2><FlaskConical size={16} /> 取料方案</h2>
      <span className="meta">{attempt.ok ? attempt.feasible.length + ' 组可行' : '无可行组合'}</span></div>
    <div className="panel-body">
      {best ? <>
        <p className="mix-hint">每次点火按左/右百分比分配主辅料；数字为左舷主料/左舷辅料取料占比。选中方案会随航程执行。</p>
        <div className="mix-list">
          {attempt.feasible.map((choice, row) => <button key={row} type="button"
            className={'mix-row ' + (row === index ? 'selected' : '')}
            disabled={locked} onClick={() => onSelect(row)}>
            <span className="mix-index">方案 {row + 1}</span>
            <span className="numeric">{drawText(choice)}</span>
            <span className="mix-reserve">余 {round(choice.reserve)} u</span>
            <span className="mix-offset">偏移 {round(choice.finalOffset, 2)}</span>
          </button>)}
        </div>
        <div className="mix-final"><span>交出时四罐</span><strong>{tankText(best)}</strong></div>
        <p className="mix-take">逐次取料：{perTankText(best)}</p>
      </> : <>
        <p className="empty">四罐无论怎样分配都无法完成本次点火序列：{attempt.reason ?? '取料受限'}。</p>
        <p className="mix-hint">将保留原单油箱航程，罐位读数不变。</p>
      </>}

      {pair?.ok && pair.blocked && pair.sameMidTotal && <div className="contrast">
        <div className="contrast-head"><Scale size={14} /> 同一订单的两套取料：中途油量相同，剩余分布不同</div>
        {sideLine(pair.ok)}
        {sideLine(pair.blocked)}
        <p className="mix-hint">{brakeBlocked
          ? '两套方案在转移点火后总油量相同；一侧被掏空令重心偏移，只有分布均衡的一套还能执行交会制动。'
          : `${pair.blocked!.reason}发生在${pair.blockedAt === 'brake' ? '制动' : '转移'}点火，同中途油量下仍是均衡的一套能走完全程。`}</p>
      </div>}
    </div>
  </section>;
}
