import type { FlightEvent } from '../../../shared/document';
import { formatTime } from '../../../shared/time';
import { round } from '../../../shared/geometry';

const drawText = (event: FlightEvent) => {
  if (!event.draw) return '';
  const { leftMain, leftAux, rightMain, rightAux } = event.draw;
  return `取料 左 ${round(leftMain + leftAux)} / 右 ${round(rightMain + rightAux)}`;
};

export function FlightEvents({ events, time, onSeek }: {
  events: readonly FlightEvent[]; time: number; onSeek: (time: number) => void;
}) {
  return <div className="event-list">
    {events.map((event, index) => <button className={Math.abs(time - event.time) < .05 ? 'event selected' : 'event'}
      key={index} onClick={() => onSeek(event.time)}>
      <span>{formatTime(event.time)}</span>
      <span className="event-label">{event.label}{event.draw && <em>{drawText(event)}</em>}</span>
    </button>)}
  </div>;
}
