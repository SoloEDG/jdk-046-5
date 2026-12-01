import type { FlightFrame, Voyage } from '../../../shared/document';
import { blend, mix } from '../../../shared/geometry';

export function sampleVoyage(voyage: Voyage, time: number): FlightFrame {
  const { frames } = voyage;
  // 同一点火可能产生“点火前/点火后”两帧同时间戳；取后者，使回放读数与事件取料一致。
  let index = -1;
  for (let cursor = 0; cursor < frames.length; cursor += 1) {
    if (frames[cursor].time <= time + 1e-9) index = cursor;
    else break;
  }
  if (index === -1) return frames[0];
  const before = frames[index];
  const after = frames[index + 1];
  if (!after || before.time >= time - 1e-9) return before;
  const fraction = (time - before.time) / (after.time - before.time);
  return {
    time,
    position: blend(before.position, after.position, fraction),
    velocity: blend(before.velocity, after.velocity, fraction),
    fuel: mix(before.fuel, after.fuel, fraction),
    tanks: {
      leftMain: mix(before.tanks.leftMain, after.tanks.leftMain, fraction),
      leftAux: mix(before.tanks.leftAux, after.tanks.leftAux, fraction),
      rightMain: mix(before.tanks.rightMain, after.tanks.rightMain, fraction),
      rightAux: mix(before.tanks.rightAux, after.tanks.rightAux, fraction),
    },
    mass: mix(before.mass, after.mass, fraction),
  };
}
