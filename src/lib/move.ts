/** Moves an entry up (-1) or down (+1); out of range leaves the list as it was. */
export function move<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  const copy = [...list];
  const from = copy[index];
  const to = copy[target];
  if (from === undefined || to === undefined) return copy;
  copy[index] = to;
  copy[target] = from;
  return copy;
}
