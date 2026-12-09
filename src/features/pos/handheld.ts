/**
 * INT-16 (D-258): rugged handhelds (Zebra with DataWedge, Sunmi with its built-in printer and
 * drawer) run the staff PWA inside a thin Android shell. The shell gives the page:
 *
 * - `window.SupershopHandheld`, an Android JavaScript interface: `model()` (e.g. "Sunmi V2s"),
 *   `hasPrinter()`, `printEscPos(base64)` (the same ESC/POS bytes a counter printer takes) and
 *   `openDrawer()`, each answering at once;
 * - scans: DataWedge's intent (or Sunmi's scanner broadcast) becomes a `supershop:scan` event
 *   on `window` with the code as its `detail`.
 *
 * Without the shell, none of this exists and the web POS uses Web Serial / WebHID as before.
 */

export interface HandheldBridge {
  model(): string;
  hasPrinter(): boolean;
  /** ESC/POS bytes, base64; true when the printer took them. */
  printEscPos(base64: string): boolean;
  /** true when a drawer was kicked. */
  openDrawer(): boolean;
}

export const HANDHELD_SCAN_EVENT = "supershop:scan";

/** A scan is printable text, one code, at most 128 characters. */
const SCAN_PATTERN = /^[\x20-\x7e]{1,128}$/;

export function handheldBridge(): HandheldBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as { SupershopHandheld?: Partial<HandheldBridge> }).SupershopHandheld;
  return bridge &&
    typeof bridge.model === "function" &&
    typeof bridge.hasPrinter === "function" &&
    typeof bridge.printEscPos === "function" &&
    typeof bridge.openDrawer === "function"
    ? (bridge as HandheldBridge)
    : null;
}

/** Scans the shell forwards; returns the unsubscribe. */
export function onHandheldScan(listener: (code: string) => void): () => void {
  const handle = (event: Event) => {
    const code = event instanceof CustomEvent ? event.detail : null;
    if (typeof code === "string" && SCAN_PATTERN.test(code.trim())) listener(code.trim());
  };
  window.addEventListener(HANDHELD_SCAN_EVENT, handle);
  return () => window.removeEventListener(HANDHELD_SCAN_EVENT, handle);
}

/** Bytes to base64 in slices (a receipt can be larger than one call's argument list). */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

/** Prints on the handheld's own printer; throws when it has none or refused the job. */
export function printOnHandheld(bridge: HandheldBridge, bytes: Uint8Array): void {
  if (!bridge.hasPrinter()) throw new Error(`${bridge.model()} has no printer`);
  if (!bridge.printEscPos(toBase64(bytes)))
    throw new Error(`${bridge.model()}'s printer did not take the receipt (paper?)`);
}
