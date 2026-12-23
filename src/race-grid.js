export const slots = [0, 1, 2, 3, 4];

const grid = [
  { start: .011, lane: 0, speed: 10.7 },
  { start: .011, lane: -2.25, speed: 10.1 },
  { start: .011, lane: 2.25, speed: 11.3 },
  { start: .001, lane: -1.15, speed: 11.9 },
  { start: .001, lane: 1.15, speed: 9.6 },
];

export function gridPosition(slot) {
  return grid[slot];
}

export function aiProgress(slot, seconds, length) {
  const { start, speed } = gridPosition(slot);
  // A brief ramp lets the AI start from rest on the same countdown.
  const ramp = 1.25;
  const meters = speed * (seconds < ramp ? seconds ** 2 / (2 * ramp) : seconds - ramp / 2);
  return Math.min(start + meters / length, 3);
}

export function aiFinishTime(slot, length) {
  const { start, speed } = gridPosition(slot);
  return ((3 - start) * length / speed + .625) * 1000;
}
