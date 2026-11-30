/**
 * The customer display (CFD-01…05) follows the counter in another window of the same browser
 * through a BroadcastChannel; nothing goes over the network.
 */
export interface DisplayLine {
  readonly name: string;
  readonly qty: string;
  readonly unitPrice: number;
  readonly amount: number;
  readonly discount: number;
  readonly isReward: boolean;
}

export type DisplayState =
  | { readonly phase: "idle"; readonly shopName: string }
  | {
      readonly phase: "cart";
      readonly shopName: string;
      readonly lines: readonly DisplayLine[];
      /** Index of the line scanned last (highlighted). */
      readonly lastIndex: number;
      readonly subtotal: number;
      readonly discount: number;
      readonly total: number;
      readonly savings: number;
      readonly customerName: string | null;
      readonly points: number | null;
      /** While the cashier takes payment: paid so far and change due (CFD-01). */
      readonly paid: number | null;
      readonly change: number | null;
      /** The merchant number for the method being paid with (CFD-04). */
      readonly payTo: {
        readonly method: string;
        readonly label: string;
        readonly number: string;
      } | null;
    }
  | {
      readonly phase: "paid";
      readonly shopName: string;
      readonly total: number;
      readonly paid: number;
      readonly change: number;
      readonly savings: number;
      readonly pointsEarned: number;
      readonly invoiceNo: string;
      readonly customerName: string | null;
    };

export function displayChannelName(branchId: string, terminal: string): string {
  return `supershop-pos-display:${branchId}:${terminal}`;
}

/** Sends the counter's state; the display keeps only the latest. */
export function openDisplayChannel(name: string): {
  publish: (state: DisplayState) => void;
  subscribe: (listener: (state: DisplayState) => void) => () => void;
  close: () => void;
} {
  if (typeof BroadcastChannel === "undefined") {
    return { publish: () => undefined, subscribe: () => () => undefined, close: () => undefined };
  }
  const channel = new BroadcastChannel(name);
  let last: DisplayState | null = null;
  const listeners = new Set<(state: DisplayState) => void>();
  channel.onmessage = (event: MessageEvent) => {
    const data = event.data as { kind?: string; state?: DisplayState };
    if (data.kind === "state" && data.state)
      listeners.forEach((listener) => listener(data.state as DisplayState));
    // A display that opens later asks for the current state.
    if (data.kind === "hello" && last) channel.postMessage({ kind: "state", state: last });
  };
  return {
    publish: (state) => {
      last = state;
      channel.postMessage({ kind: "state", state });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      channel.postMessage({ kind: "hello" });
      return () => listeners.delete(listener);
    },
    close: () => channel.close(),
  };
}
