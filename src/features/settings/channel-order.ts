/**
 * POS-33 (D-195): `receipt.eReceiptChannels`, and PAY-12 (D-204): `payments.payLinkChannels` —
 * the channels tried, in order.
 */

/** Every channel, the used ones first in their order, then the unused. */
export function channelRows<C extends string>(
  value: readonly C[],
  all: readonly C[],
): { channel: C; used: boolean }[] {
  return [
    ...value.map((channel) => ({ channel, used: true })),
    ...all
      .filter((channel) => !value.includes(channel))
      .map((channel) => ({
        channel,
        used: false,
      })),
  ];
}

/** Turns a channel on (tried last) or off; the last one cannot be turned off. */
export function toggleChannel<C extends string>(
  value: readonly C[],
  channel: C,
  used: boolean,
): C[] {
  if (used) return value.includes(channel) ? [...value] : [...value, channel];
  const left = value.filter((entry) => entry !== channel);
  return left.length === 0 ? [...value] : left;
}

/** Moves a used channel one place earlier (-1) or later (+1). */
export function moveChannel<C extends string>(value: readonly C[], channel: C, step: -1 | 1): C[] {
  const from = value.indexOf(channel);
  const to = from + step;
  if (from < 0 || to < 0 || to >= value.length) return [...value];
  const next = [...value];
  next.splice(from, 1);
  next.splice(to, 0, channel);
  return next;
}
