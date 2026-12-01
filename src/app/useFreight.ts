import { useEffect, useMemo, useState } from 'react';
import type { Contract, FlightPlan, Voyage } from '../shared/document';
import { shipMass } from '../features/cargo';
import { choosePlan, makeBurns, simulateVoyage } from '../features/maneuvers';
import { planDraws } from '../features/propellant';
import { endTime, playbackTime, startTime } from '../features/replay';
import { bookOrder, changeCargo, dockAndSettle, initialSession, refuel, type Session } from './operations';

const selectedDraws = (session: Session, mixing: ReturnType<typeof planDraws> | null, index: number | null) => {
  if (!mixing || index === null) return undefined;
  return mixing.feasible[index]?.draws;
};

export function useFreight() {
  const [session, setSession] = useState(initialSession);
  const [flight, setFlight] = useState<Voyage | null>(null);
  const [clock, setClock] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [drawChoice, setDrawChoice] = useState<number | null>(null);
  const mass = shipMass(session.cargoIds);
  const burns = useMemo(
    () => session.order ? makeBurns(session.order, session.plan, session.time) : [],
    [session],
  );
  const mixing = useMemo(
    () => session.order ? planDraws(session.ship.tanks, burns, mass) : null,
    [session, burns, mass],
  );
  const draws = selectedDraws(session, mixing, drawChoice);
  const forecast = useMemo(() => session.order ? simulateVoyage({
    id: session.voyages + 1, order: session.order, plan: session.plan,
    cargoIds: session.cargoIds, time: session.time, tanks: session.ship.tanks, draws,
  }) : null, [session, draws]);
  useEffect(() => {
    if (drawChoice !== null && mixing && drawChoice >= mixing.feasible.length) setDrawChoice(null);
  }, [drawChoice, mixing]);

  useEffect(() => {
    if (!flight) return;
    const start = performance.now();
    let animation = 0;
    const advance = (now: number) => {
      const time = playbackTime(flight, startTime(flight) + (now - start) * .025);
      setClock(time);
      if (time < endTime(flight)) animation = requestAnimationFrame(advance);
      else {
        setSession(current => dockAndSettle(current, flight));
        setFlight(null);
      }
    };
    animation = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(animation);
  }, [flight]);

  useEffect(() => {
    const archive = session.archive;
    if (!playing || !archive) return;
    let previous = performance.now();
    let animation = 0;
    const advance = (now: number) => {
      const elapsed = (now - previous) * .016;
      previous = now;
      setCursor(value => playbackTime(archive, (value ?? startTime(archive)) + elapsed));
      animation = requestAnimationFrame(advance);
    };
    animation = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(animation);
  }, [playing, session.archive]);

  useEffect(() => {
    if (session.archive && cursor !== null && cursor >= endTime(session.archive)) setPlaying(false);
  }, [cursor, session.archive]);

  const seek = (value: number | null) => {
    setPlaying(false);
    setCursor(value);
  };

  const edit = (action: (current: typeof session) => typeof session) => {
    if (flight) return;
    seek(null);
    setDrawChoice(null);
    setSession(action);
  };

  return {
    session, flight, clock, cursor, playing, forecast, mass, mixing, burns, drawChoice,
    accept: (contract: Contract) => edit(current => bookOrder(current, contract)),
    cancel: () => edit(current => ({ ...current, order: null })),
    cargo: (id: string) => edit(current => changeCargo(current, id)),
    plan: (plan: FlightPlan) => edit(current => ({ ...current, plan })),
    suggest: () => edit(current => current.order
      ? { ...current, plan: choosePlan(current.order, current.time, shipMass(current.cargoIds)) } : current),
    fuel: () => edit(refuel),
    reset: () => edit(() => initialSession),
    chooseDraw: (index: number) => setDrawChoice(index === drawChoice ? null : index),
    launch: () => {
      if (!forecast || flight) return;
      seek(null);
      setClock(startTime(forecast));
      setFlight(forecast);
    },
    seek,
    play: () => {
      if (!session.archive || flight) return;
      if (cursor === null || cursor >= endTime(session.archive)) setCursor(startTime(session.archive));
      setPlaying(!playing);
    },
  };
}
