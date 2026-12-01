import { Gauge } from 'lucide-react';
import type { Tanks } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import {
  MIX_RATIO, TANK_CAPACITY, TANK_IDS, TANK_LABEL, TANK_PROPELLANT, TANK_SIDE, TORQUE_LIMIT,
  imbalance, totalFuel, usableFuel,
} from '../model/tanks';

const direction = (tanks: Tanks) => {
  const offset = imbalance(tanks);
  if (Math.abs(offset) < .02) return '重心居中';
  return offset > 0 ? '右舷偏重' : '左舷偏重';
};

export function TanksPanel({ tanks, locked, active }: {
  tanks: Tanks; locked: boolean; active?: boolean;
}) {
  const offset = imbalance(tanks);
  const load = Math.abs(offset) / TORQUE_LIMIT;
  return <section className="panel tanks-panel">
    <div className="panel-head"><h2><Gauge size={16} /> 双推进剂配料台</h2>
      <span className={'meta ' + (load > .5 ? 'warn' : '')}>{direction(tanks)}</span></div>
    <div className="panel-body">
      <div className="tank-grid">
        {(['left', 'right'] as const).map(side => <div key={side} className={'tank-stack ' + side}>
          <span className="tank-side">{side === 'left' ? '左舷' : '右舷'}</span>
          {TANK_IDS.filter(id => TANK_SIDE[id] === side).map(id => {
            const value = tanks[id];
            const ratio = value / TANK_CAPACITY[id];
            return <div key={id} className={'tank ' + TANK_PROPELLANT[id] + (ratio < .18 ? ' low' : '')}>
              <div className="tank-row">
                <span>{TANK_LABEL[id]}</span>
                <strong>{round(value)} / {TANK_CAPACITY[id]}</strong>
              </div>
              <meter min={0} max={TANK_CAPACITY[id]} value={value} aria-label={TANK_LABEL[id]} />
            </div>;
          })}
        </div>)}
      </div>
      <meter className="offset-meter" min={-1} max={1} value={offset} aria-label="重心偏移" />
      <div className="offset-readout">
        <span>配比 主:辅 = {MIX_RATIO}:1</span>
        <span className={load > .5 ? 'warn' : ''}>偏移 {round(offset, 2)} · 力矩占用 {round(load * 100, 0)}%</span>
      </div>
      <div className="offset-readout">
        <span>四罐余量 {round(totalFuel(tanks))} u</span>
        <span>可烧 {round(usableFuel(tanks))} u</span>
        {active && <span className="live">本次航程取料中</span>}
      </div>
      {locked && <p className="empty">航程执行中，配料台只读。</p>}
    </div>
  </section>;
}
