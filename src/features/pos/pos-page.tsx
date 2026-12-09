"use client";

import {
  CustomerDisplay,
  drawerKickBytes,
  PosScreen,
  receiptToEscPos,
  type PosDevices,
} from "@supershop/pos-ui";
import { Store } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { receiptWidthOf, usePrinter } from "@/features/sales/receipt";
import { createApiDataSource, uploadOfflineBill } from "./api-data-source";
import { indexedDbStore, memoryStore, OfflineOutbox } from "./offline-outbox";
import { DevicesDialog } from "./devices-dialog";
import { counterHardware } from "./hardware";
import { handheldBridge, onHandheldScan, printOnHandheld } from "./handheld";

/** 3.15: the web POS — the shared POS screens on the API data source, receipts via the browser. */
export function PosPage() {
  const session = useSession();
  const router = useRouter();
  const printer = usePrinter();
  const print = printer.print;
  const hardware = useSyncExternalStore(
    counterHardware.subscribe,
    counterHardware.snapshot,
    counterHardware.snapshot,
  );
  const [devicesOpen, setDevicesOpen] = useState(false);
  useEffect(() => {
    void counterHardware.start();
  }, []);
  const branch = session.activeBranch;
  const permissions = session.permissions;
  const userId = session.me.user.id;
  // POS-28: bills kept while the server cannot be reached, per cashier and branch.
  const outbox = useMemo(
    () =>
      branch
        ? new OfflineOutbox({
            store: typeof indexedDB === "undefined" ? memoryStore() : indexedDbStore(),
            userId,
            branchId: branch.id,
            upload: uploadOfflineBill,
          })
        : null,
    [branch, userId],
  );
  useEffect(() => outbox?.start(), [outbox]);
  const source = useMemo(
    () =>
      branch
        ? createApiDataSource(
            {
              user: { id: userId, name: session.me.user.name },
              branch: { id: branch.id, code: branch.code, name: branch.name },
              can: (permission) => permissions.has(permission),
            },
            outbox ?? undefined,
          )
        : null,
    [branch, outbox, permissions, userId, session.me.user.name],
  );
  const hasPrinter = hardware.printer !== null;
  const hasScale = hardware.scale !== null;
  const devices: PosDevices = useMemo(() => {
    // INT-16: on a rugged handheld the Android shell's printer, drawer and scanner come first.
    const handheld = handheldBridge();
    return {
      // POS-29: straight to the ESC/POS printer when one is connected, else the browser's print.
      printReceipt: async (receipt, options) => {
        const linkUrl = options?.receiptLinkPath
          ? `${window.location.origin}${options.receiptLinkPath}`
          : null;
        if (handheld?.hasPrinter())
          printOnHandheld(handheld, receiptToEscPos(receipt, { linkUrl }));
        else if (hasPrinter) await counterHardware.write(receiptToEscPos(receipt, { linkUrl }));
        else print(receipt, receiptWidthOf(receipt), linkUrl);
      },
      // The drawer hangs off the receipt printer; without one there is nothing to open.
      openDrawer: async () => {
        if (handheld) handheld.openDrawer();
        else if (hasPrinter) await counterHardware.write(drawerKickBytes());
      },
      ...(hasScale ? { readScale: counterHardware.readScale } : {}),
      onScan: (listener) => {
        const stopCounter = counterHardware.onScan(listener);
        const stopHandheld = onHandheldScan(listener);
        return () => {
          stopCounter();
          stopHandheld();
        };
      },
    };
  }, [hasPrinter, hasScale, print]);
  if (!source)
    return (
      <EmptyState
        icon={Store}
        title="No branch to sell at"
        description="Your account has no branch. Ask an administrator to give you one."
        action={<Button onClick={() => router.push("/dashboard")}>Back office</Button>}
      />
    );
  return (
    <>
      <PosScreen
        key={source.session.branch.id}
        source={source}
        devices={devices}
        onExit={() => router.push("/dashboard")}
        onOpenDevices={() => setDevicesOpen(true)}
        onOpenDisplay={(channel) =>
          window.open(
            `/pos/display?channel=${encodeURIComponent(channel)}`,
            "supershop-customer-display",
            "popup,width=1280,height=800",
          )
        }
      />
      {printer.node}
      <DevicesDialog open={devicesOpen} onOpenChange={setDevicesOpen} state={hardware} />
    </>
  );
}

/** 3.14: the customer display window, fed by the counter in the same browser (CFD-01…05). */
export function PosDisplayPage() {
  const params = useSearchParams();
  const channel = params.get("channel");
  if (!channel)
    return (
      <EmptyState
        icon={Store}
        title="Open the display from the counter"
        description="On the POS, choose “Customer display”; it opens here and follows that counter."
      />
    );
  return <CustomerDisplay channel={channel} />;
}
