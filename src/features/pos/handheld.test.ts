import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HANDHELD_SCAN_EVENT,
  handheldBridge,
  onHandheldScan,
  printOnHandheld,
  toBase64,
  type HandheldBridge,
} from "./handheld";

const win = window as { SupershopHandheld?: unknown };

afterEach(() => {
  delete win.SupershopHandheld;
});

describe("rugged handheld bridge (INT-16)", () => {
  it("is found only when the Android shell put a whole bridge on the page", () => {
    expect(handheldBridge()).toBeNull();
    win.SupershopHandheld = { model: () => "Sunmi V2s" };
    expect(handheldBridge()).toBeNull();
    win.SupershopHandheld = {
      model: () => "Sunmi V2s",
      hasPrinter: () => true,
      printEscPos: () => true,
      openDrawer: () => true,
    };
    expect(handheldBridge()?.model()).toBe("Sunmi V2s");
  });

  it("takes DataWedge scans from the shell and ignores anything that is not one code", () => {
    const seen: string[] = [];
    const stop = onHandheldScan((code) => seen.push(code));
    window.dispatchEvent(new CustomEvent(HANDHELD_SCAN_EVENT, { detail: "0400000000015\n" }));
    window.dispatchEvent(new CustomEvent(HANDHELD_SCAN_EVENT, { detail: { code: 1 } }));
    window.dispatchEvent(new CustomEvent(HANDHELD_SCAN_EVENT, { detail: "a\u0007b" }));
    stop();
    window.dispatchEvent(new CustomEvent(HANDHELD_SCAN_EVENT, { detail: "after" }));
    expect(seen).toEqual(["0400000000015"]);
  });

  it("sends the receipt's ESC/POS bytes as base64, and says when the printer refused", () => {
    const printEscPos = vi.fn(() => true);
    const bridge: HandheldBridge = {
      model: () => "Sunmi V2s",
      hasPrinter: () => true,
      printEscPos,
      openDrawer: () => true,
    };
    printOnHandheld(bridge, Uint8Array.of(0x1b, 0x40, 0x41));
    expect(printEscPos).toHaveBeenCalledWith(toBase64(Uint8Array.of(0x1b, 0x40, 0x41)));
    expect(atob(toBase64(new Uint8Array(70_000).fill(65))).length).toBe(70_000);
    expect(() =>
      printOnHandheld({ ...bridge, printEscPos: () => false }, Uint8Array.of(1)),
    ).toThrow(/did not take/);
    expect(() => printOnHandheld({ ...bridge, hasPrinter: () => false }, Uint8Array.of(1))).toThrow(
      /no printer/,
    );
  });
});
