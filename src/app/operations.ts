import type { ActiveOrder, Contract, FlightPlan, Ship, Voyage } from '../shared/document';
import { toggleCargo } from '../features/cargo';
import { INITIAL_PLAN } from '../features/maneuvers';
import { acceptOrder } from '../features/orders';
import { FULL_TANKS, refilledTanks, totalFuel } from '../features/propellant';
import { endTime } from '../features/replay';

export interface Session {
  time: number;
  ship: Ship;
  cargoIds: readonly string[];
  order: ActiveOrder | null;
  plan: FlightPlan;
  credits: number;
  voyages: number;
  archive: Voyage | null;
}

export const initialSession: Session = {
  time: 0, ship: { port: 'dawn', tanks: FULL_TANKS }, cargoIds: [], order: null,
  plan: INITIAL_PLAN, credits: 0, voyages: 0, archive: null,
};

export function dockAndSettle(session: Session, voyage: Voyage): Session {
  const docked = voyage.events.some(event => event.kind === 'dock');
  const delivered = voyage.result === 'delivered';
  return {
    time: endTime(voyage),
    ship: { port: docked ? voyage.order.target : voyage.origin, tanks: voyage.frames.at(-1)!.tanks },
    cargoIds: delivered ? session.cargoIds.filter(id => !voyage.order.cargoIds.includes(id)) : session.cargoIds,
    order: null, plan: INITIAL_PLAN, credits: session.credits + voyage.reward,
    voyages: session.voyages + 1, archive: voyage,
  };
}

export function bookOrder(session: Session, contract: Contract): Session {
  if (session.order || session.ship.port !== contract.origin) return session;
  return { ...session, order: acceptOrder(contract, session.time) };
}

export function changeCargo(session: Session, id: string): Session {
  return { ...session, cargoIds: toggleCargo(session.cargoIds, id) };
}

export function refuel(session: Session): Session {
  if (totalFuel(session.ship.tanks) >= totalFuel(FULL_TANKS)) return session;
  return { ...session, time: session.time + 6, ship: { ...session.ship, tanks: refilledTanks() } };
}
