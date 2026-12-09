"use client";

import { RECOVERY_CODE_COUNT } from "@supershop/shared";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ErrorState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/misc";
import { useSecondFactor } from "@/features/auth/second-factor-api";
import { formatDate } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import type { AuthenticatorDialog } from "./authenticator-dialogs";

/** At or below this many recovery codes left, the card suggests new ones. */
const FEW_CODES = 2;

type Open = AuthenticatorDialog | null;

const AuthenticatorDialogForm = dynamic(
  () => import("./authenticator-dialogs").then((module) => module.AuthenticatorDialogForm),
  { loading: () => <Skeleton className="h-40 w-full" /> },
);

const DIALOGS: Readonly<Record<Exclude<Open, null>, { title: string; description: string }>> = {
  setup: {
    title: "Set up the authenticator app",
    description: "Your password first, then scan the code with the app on your phone.",
  },
  codes: {
    title: "New recovery codes",
    description: "The codes you have now stop working once the new ones are made.",
  },
  disable: {
    title: "Turn off the authenticator app?",
    description: "Sign-ins then ask only for the SMS code when your role needs one.",
  },
};

function StatusBody({
  status,
  onOpen,
}: {
  status: ReturnType<typeof useSecondFactor>;
  onOpen: (open: Open) => void;
}) {
  if (status.isError) {
    return <ErrorState error={status.error} onRetry={() => void status.refetch()} />;
  }
  if (status.isPending) return <Skeleton className="h-16 w-full" />;
  if (!status.data.totpEnabled) {
    return (
      <>
        <p className="text-sm text-muted-foreground">
          {status.data.required
            ? "Your role must use the app. Set it up now."
            : "Optional for your role. Once on, every sign-in asks for its code."}
        </p>
        <div>
          <Button onClick={() => onOpen("setup")}>
            <ShieldCheck aria-hidden />
            Set up the authenticator app
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <ul className="flex flex-col gap-1 text-sm">
        <li className="flex items-center gap-2">
          <Smartphone className="size-4 text-muted-foreground" aria-hidden />
          {status.data.enabledAt ? `On since ${formatDate(status.data.enabledAt)}` : "On"}
        </li>
        <li className="flex items-center gap-2">
          <KeyRound className="size-4 text-muted-foreground" aria-hidden />
          {status.data.recoveryCodesLeft} of {RECOVERY_CODE_COUNT} recovery codes left
        </li>
        <li className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-muted-foreground" aria-hidden />
          {status.data.smsFallback
            ? "A code by SMS may stand in for the app."
            : "Only the app or a recovery code is accepted."}
        </li>
      </ul>
      {status.data.recoveryCodesLeft <= FEW_CODES ? (
        <Alert tone="warning" title="Few recovery codes left">
          Make new ones before they run out.
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => onOpen("codes")}>
          <KeyRound aria-hidden />
          New recovery codes
        </Button>
        <Button
          variant="outline"
          disabled={status.data.required}
          aria-describedby={status.data.required ? "totp-required-note" : undefined}
          onClick={() => onOpen("disable")}
        >
          <ShieldOff aria-hidden />
          Turn off
        </Button>
      </div>
      {status.data.required ? (
        <p id="totp-required-note" className="text-xs text-muted-foreground">
          Your role must use the app, so it cannot be turned off.
        </p>
      ) : null}
    </>
  );
}

/** OPS-10 (D-231): the caller's authenticator app and recovery codes on My account. */
export function AuthenticatorCard({ account, className }: { account: string; className?: string }) {
  const queryClient = useQueryClient();
  const status = useSecondFactor();
  const [open, setOpen] = useState<Open>(null);
  const close = () => {
    setOpen(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.secondFactor });
    void queryClient.invalidateQueries({ queryKey: queryKeys.me });
  };

  return (
    <Card className={className}>
      <CardHeader className="flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <CardTitle>Authenticator app</CardTitle>
          <CardDescription>
            A code from an app on your phone confirms each sign-in. Recovery codes stand in when the
            phone is not at hand.
          </CardDescription>
        </div>
        {status.data ? (
          <Badge tone={status.data.totpEnabled ? "success" : "neutral"}>
            {status.data.totpEnabled ? "On" : "Off"}
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <StatusBody status={status} onOpen={setOpen} />
      </CardContent>
      <Dialog open={open !== null} onOpenChange={(next) => (next ? null : close())}>
        <DialogContent>
          {open ? (
            <>
              <DialogHeader>
                <DialogTitle>{DIALOGS[open].title}</DialogTitle>
                <DialogDescription>{DIALOGS[open].description}</DialogDescription>
              </DialogHeader>
              <AuthenticatorDialogForm dialog={open} account={account} onDone={close} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
