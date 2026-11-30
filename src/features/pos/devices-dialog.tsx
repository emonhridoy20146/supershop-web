"use client";

import { ESCPOS, drawerKickBytes } from "@supershop/pos-ui";
import { formatQty, milliQty } from "@supershop/shared";
import { Printer, ScanBarcode, Scale } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorMessage } from "@/features/settings/common";
import { counterHardware, type HardwareState } from "./hardware";

function testPage(): Uint8Array {
  const text = "SuperShop printer test\n\nIf you can read this, the POS can print.\n";
  return Uint8Array.from([
    ...ESCPOS.init,
    ...ESCPOS.alignCenter,
    ...[...text].map((char) => char.charCodeAt(0)),
    ...ESCPOS.cut,
  ]);
}

function DeviceRow({
  icon: Icon,
  title,
  description,
  connected,
  actions,
}: {
  icon: typeof Printer;
  title: string;
  description: string;
  connected: string | null;
  actions: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex items-start gap-3">
        <Icon className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
        <span className="flex flex-col">
          <span className="font-medium">{title}</span>
          <span className="text-sm text-muted-foreground">
            {connected ? `Connected: ${connected}` : description}
          </span>
        </span>
      </span>
      <span className="flex flex-wrap gap-2">{actions}</span>
    </li>
  );
}

/** POS-29: the receipt printer, scale and scanner this counter uses. */
export function DevicesDialog({
  open,
  onOpenChange,
  state,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: HardwareState;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = (key: string, action: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    action()
      .then(() => done && toast.success(done))
      .catch((error: unknown) => {
        // Closing the browser's device chooser is not an error worth showing.
        if (error instanceof DOMException && error.name === "NotFoundError") return;
        toast.error(errorMessage(error));
      })
      .finally(() => setBusy(null));
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-xl">
        <DialogHeader>
          <DialogTitle>Counter devices</DialogTitle>
          <DialogDescription>
            Chrome or Edge talk to the printer and scale over USB-serial and to HID barcode
            scanners. Scanners that type like a keyboard need no set-up. Each device is chosen once
            on this computer.
          </DialogDescription>
        </DialogHeader>
        {!state.supported.serial ? (
          <Alert tone="warning" title="This browser cannot reach devices">
            Open the POS in Chrome or Edge on a computer to use a receipt printer or a scale.
            Receipts print through the browser meanwhile.
          </Alert>
        ) : null}
        <ul className="flex flex-col gap-3">
          <DeviceRow
            icon={Printer}
            title="Receipt printer (ESC/POS)"
            description="Prints receipts without the print dialog and opens the cash drawer."
            connected={state.printer}
            actions={
              state.printer ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() =>
                      run("test", () => counterHardware.write(testPage()), "Test page sent")
                    }
                  >
                    Print a test
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() =>
                      run("drawer", () => counterHardware.write(drawerKickBytes()), "Drawer opened")
                    }
                  >
                    Open drawer
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => run("printer-off", () => counterHardware.disconnectPrinter())}
                  >
                    Disconnect
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  disabled={!state.supported.serial || busy !== null}
                  onClick={() =>
                    run("printer", () => counterHardware.connectPrinter(), "Printer connected")
                  }
                >
                  Connect
                </Button>
              )
            }
          />
          <DeviceRow
            icon={Scale}
            title="Weighing scale"
            description="Fills in the weight of loose items (Quantity, F7)."
            connected={
              state.scale
                ? `${state.scale}${state.lastWeight ? ` · ${formatQty(milliQty(state.lastWeight.qtyMilli))} kg${state.lastWeight.stable ? "" : " (moving)"}` : ""}`
                : null
            }
            actions={
              state.scale ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => run("scale-off", () => counterHardware.disconnectScale())}
                >
                  Disconnect
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={!state.supported.serial || busy !== null}
                  onClick={() =>
                    run("scale", () => counterHardware.connectScale(), "Scale connected")
                  }
                >
                  Connect
                </Button>
              )
            }
          />
          <DeviceRow
            icon={ScanBarcode}
            title="Barcode scanner (HID POS mode)"
            description="Only for scanners set to HID POS; keyboard-mode scanners already work."
            connected={state.scanner}
            actions={
              state.scanner ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => run("scanner-off", () => counterHardware.disconnectScanner())}
                >
                  Disconnect
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={!state.supported.hid || busy !== null}
                  onClick={() =>
                    run("scanner", () => counterHardware.connectScanner(), "Scanner connected")
                  }
                >
                  Connect
                </Button>
              )
            }
          />
        </ul>
      </DialogContent>
    </Dialog>
  );
}
