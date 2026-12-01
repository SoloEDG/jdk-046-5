import type { Vec } from './geometry';

export type PortId = 'dawn' | 'jade' | 'ember';
export type TankId = 'leftMain' | 'leftAux' | 'rightMain' | 'rightAux';
export type Tanks = Readonly<Record<TankId, number>>;

export interface Contract {
  id: string;
  title: string;
  origin: PortId;
  target: PortId;
  cargoIds: readonly string[];
  duration: number;
  reward: number;
}

export interface ActiveOrder extends Contract {
  deadline: number;
}

export interface FlightPlan {
  wait: number;
  coast: number;
  correction: Vec;
  guidedBrake: boolean;
}

export interface Burn {
  time: number;
  delta: Vec;
  label: string;
  /** 推力方向相对船体轴线的横向分量，决定偏心取料产生的力矩。 */
  lateral: number;
}

export interface FlightFrame {
  time: number;
  position: Vec;
  velocity: Vec;
  fuel: number;
  tanks: Tanks;
  mass: number;
}

/** 单次点火从四只罐实际取走的料量。 */
export interface TankDraw {
  leftMain: number;
  leftAux: number;
  rightMain: number;
  rightAux: number;
}

export interface FlightEvent {
  time: number;
  kind: 'launch' | 'burn' | 'dock' | 'miss';
  label: string;
  draw?: TankDraw;
  tanks?: Tanks;
}

export type FlightResult = 'delivered' | 'late' | 'missed' | 'outOfFuel' | 'incomplete';

export interface Voyage {
  id: number;
  origin: PortId;
  order: ActiveOrder;
  frames: readonly FlightFrame[];
  events: readonly FlightEvent[];
  result: FlightResult;
  reward: number;
  /** 执行该航程的取料安排，逐次对应点火；缺省表示单油箱回退航程。 */
  drawPlan?: readonly { alpha: number; beta: number }[];
  /** 四罐配料无可行组合时，退用单油箱口径执行原航程。 */
  fallback?: boolean;
  /** 回退原因：缺配比、缺罐量或偏心限制。 */
  fallbackReason?: string;
}

export interface Ship {
  port: PortId;
  tanks: Tanks;
}
