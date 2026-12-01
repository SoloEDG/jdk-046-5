import type { TankId, Tanks } from '../../../shared/document';
import { round } from '../../../shared/geometry';

/** 主料:辅料的取用配比，喷嘴每次点火必须按此比例共同供给两种料。 */
export const MIX_RATIO = 1.5;
/** 主料在每次点火混合总量中的份额。 */
export const MAIN_SHARE = MIX_RATIO / (MIX_RATIO + 1);
export const AUX_SHARE = 1 / (MIX_RATIO + 1);

/** 单罐容量：左右各一只主料罐、一只辅料罐，单侧主辅比同为 1.5。 */
export const TANK_CAPACITY: Record<TankId, number> = {
  leftMain: 28.5, leftAux: 19, rightMain: 28.5, rightAux: 19,
};

export const TANK_IDS: readonly TankId[] = ['leftMain', 'leftAux', 'rightMain', 'rightAux'];

export const TANK_LABEL: Record<TankId, string> = {
  leftMain: '左主料', leftAux: '左辅料', rightMain: '右主料', rightAux: '右辅料',
};

export const TANK_SHORT: Record<TankId, string> = {
  leftMain: 'LM', leftAux: 'LA', rightMain: 'RM', rightAux: 'RA',
};

export const TANK_SIDE: Record<TankId, 'left' | 'right'> = {
  leftMain: 'left', leftAux: 'left', rightMain: 'right', rightAux: 'right',
};

export const TANK_PROPELLANT: Record<TankId, 'main' | 'aux'> = {
  leftMain: 'main', leftAux: 'aux', rightMain: 'main', rightAux: 'aux',
};

/** 单侧满料存量，用于归一化重心偏移。 */
export const SIDE_CAPACITY = TANK_CAPACITY.leftMain + TANK_CAPACITY.leftAux;
/** 四罐满料总量，与原单油箱容量一致。 */
export const FUEL_TOTAL = SIDE_CAPACITY * 2;

/** 重心偏移超过此比例后，横向力矩足够的脉冲方向不可执行。 */
export const TORQUE_LIMIT = 0.24;

export const FULL_TANKS: Tanks = { ...TANK_CAPACITY };
/** 四罐全空。 */
export const EMPTY_TANKS: Tanks = { leftMain: 0, leftAux: 0, rightMain: 0, rightAux: 0 };

export const sideTotal = (tanks: Tanks, side: 'left' | 'right') =>
  side === 'left' ? tanks.leftMain + tanks.leftAux : tanks.rightMain + tanks.rightAux;

/** 归一化重心偏移：正值表示右舷更重。 */
export const imbalance = (tanks: Tanks) =>
  (sideTotal(tanks, 'right') - sideTotal(tanks, 'left')) / SIDE_CAPACITY;

/** 两舷余量差越小越稳。 */
export const balanceScore = (tanks: Tanks) => Math.abs(imbalance(tanks));

export const totalFuel = (tanks: Tanks) =>
  tanks.leftMain + tanks.leftAux + tanks.rightMain + tanks.rightAux;

export const mainFuel = (tanks: Tanks) => tanks.leftMain + tanks.rightMain;
export const auxFuel = (tanks: Tanks) => tanks.leftAux + tanks.rightAux;

/** 四罐在配比约束下还能支撑的点火总量。 */
export const usableFuel = (tanks: Tanks) =>
  Math.min(mainFuel(tanks) / MAIN_SHARE, auxFuel(tanks) / AUX_SHARE);

export const isFull = (tanks: Tanks) =>
  TANK_IDS.every(id => tanks[id] >= TANK_CAPACITY[id] - 1e-9);

export const isEmpty = (tanks: Tanks) =>
  TANK_IDS.every(id => tanks[id] <= 1e-9);

/** 站内补给：四罐加满。 */
export const refilledTanks = (): Tanks => ({ ...TANK_CAPACITY });

export const fuelLabel = (value: number) => round(value) + ' u';
