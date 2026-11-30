"use client";

import { CustomerDisplay, PosScreen, type PosDevices } from "@supershop/pos-ui";
import { Store } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { receiptWidthOf, usePrinter } from "@/features/sales/receipt";
import { createApiDataSource } from "./api-data-source";

/** 3.15: the web POS — the shared POS screens on the API data source, receipts via the browser. */
export function PosPage() {
  const session = useSession();
  const router = useRouter();
  const printer = usePrinter();
  const print = printer.print;
  const branch = session.activeBranch;
  const permissions = session.permissions;
  const source = useMemo(
    () =>
      branch
        ? createApiDataSource({
            user: { id: session.me.user.id, name: session.me.user.name },
            branch: { id: branch.id, code: branch.code, name: branch.name },
            can: (permission) => permissions.has(permission),
          })
        : null,
    [branch, permissions, session.me.user.id, session.me.user.name],
  );
  const devices: PosDevices = useMemo(
    () => ({
      printReceipt: (receipt, options) =>
        print(
          receipt,
          receiptWidthOf(receipt),
          options?.receiptLinkPath ? `${window.location.origin}${options.receiptLinkPath}` : null,
        ),
      // A browser cannot kick a drawer; the desktop POS does (POS-20, POS-29).
      openDrawer: () => undefined,
    }),
    [print],
  );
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
        onOpenDisplay={(channel) =>
          window.open(
            `/pos/display?channel=${encodeURIComponent(channel)}`,
            "supershop-customer-display",
            "popup,width=1280,height=800",
          )
        }
      />
      {printer.node}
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
