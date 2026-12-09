"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { setOwnPinBodySchema, type SessionDto } from "@supershop/shared";
import {
  KeyRound,
  LaptopMinimal,
  LogOut,
  MonitorCheck,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import {
  useChangePin,
  useForgetTrustedDevices,
  useMySessions,
  useRevokeAllSessions,
  useRevokeSession,
  useTrustedDevices,
} from "@/features/auth/account-api";
import { PasswordInput } from "@/features/auth/password-input";
import { MyViewsCard } from "@/features/platform/view-as";
import { useSession } from "@/features/auth/session";
import { formatDateTime, formatPhone, formatRelative } from "@/lib/format";
import { describeUserAgent } from "@/lib/user-agent";

// OPS-10: loaded on its own so the account page stays inside its JavaScript budget (05 §11).
const AuthenticatorCard = dynamic(
  async () => (await import("./authenticator-card")).AuthenticatorCard,
  { loading: () => <Skeleton className="h-48 w-full lg:col-span-2" /> },
);

const pinFormSchema = setOwnPinBodySchema
  .extend({ confirmPin: z.string() })
  .refine((values) => values.pin === values.confirmPin, {
    error: "The two PINs do not match",
    path: ["confirmPin"],
  });
type PinValues = z.input<typeof pinFormSchema>;

function PinDialogForm({
  open,
  onOpenChange,
  hasPin,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPin: boolean;
}) {
  const changePin = useChangePin();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PinValues>({
    resolver: zodResolver(pinFormSchema),
    defaultValues: { currentPassword: "", pin: "", confirmPin: "" },
  });
  const { errors, isSubmitting } = form.formState;
  const onSubmit = form.handleSubmit(async ({ currentPassword, pin }) => {
    setFormError(null);
    try {
      const result = await changePin.mutateAsync({ currentPassword, pin });
      toast.success(
        result.endedSessions > 0 ? "PIN saved. Your other sessions were signed out." : "PIN saved.",
      );
      form.reset();
      onOpenChange(false);
    } catch (error) {
      setFormError(applyServerErrors(error, form.setError, ["currentPassword", "pin"]));
    }
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{hasPin ? "Change your PIN" : "Set your PIN"}</DialogTitle>
            <DialogDescription>
              Used to unlock the POS and to approve overrides. 4 to 6 digits.
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          <Field id="pin-password" label="Your password" error={errors.currentPassword?.message}>
            <PasswordInput
              {...describedBy("pin-password", errors.currentPassword?.message)}
              {...form.register("currentPassword")}
              autoComplete="current-password"
            />
          </Field>
          <Field
            id="pin-new"
            label="New PIN"
            hint="Avoid repeated or sequential digits such as 1111 or 1234."
            error={errors.pin?.message}
          >
            <Input
              {...describedBy("pin-new", errors.pin?.message)}
              {...form.register("pin")}
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className="font-mono tracking-widest"
            />
          </Field>
          <Field id="pin-confirm" label="Repeat the PIN" error={errors.confirmPin?.message}>
            <Input
              {...describedBy("pin-confirm", errors.confirmPin?.message)}
              {...form.register("confirmPin")}
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className="font-mono tracking-widest"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save PIN"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SessionRow({
  session,
  onEnd,
}: {
  session: SessionDto;
  onEnd: (session: SessionDto) => void;
}) {
  const Icon = session.client === "web" ? LaptopMinimal : Smartphone;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
      <Icon className="hidden size-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          {describeUserAgent(session.userAgent, session.client)}
          {session.current ? <Badge tone="success">This device</Badge> : null}
        </span>
        <span className="text-sm text-muted-foreground">
          {session.ip ?? "Unknown address"} · active{" "}
          <time title={formatDateTime(session.lastSeenAt)}>
            {formatRelative(session.lastSeenAt)}
          </time>{" "}
          · signed in {formatDateTime(session.createdAt)}
        </span>
      </div>
      {session.current ? null : (
        <Button variant="outline" size="sm" onClick={() => onEnd(session)}>
          End session
        </Button>
      )}
    </li>
  );
}

/**
 * AUTH-03: devices that skip the SMS code at sign-in. The API keeps no name for a device, so each
 * is shown by when it was remembered and last used; forgetting is all at once.
 */
function TrustedDevicesCard({ className }: { className?: string }) {
  const devices = useTrustedDevices();
  const forget = useForgetTrustedDevices();
  const [confirming, setConfirming] = useState(false);
  const count = devices.data?.length ?? 0;
  return (
    <Card className={className}>
      <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <CardTitle>Remembered devices</CardTitle>
          <CardDescription>
            These skip the code by SMS when you sign in. Changing your password or signing out
            everywhere forgets them too.
          </CardDescription>
        </div>
        <Button variant="outline" disabled={count === 0} onClick={() => setConfirming(true)}>
          Forget all devices
        </Button>
      </CardHeader>
      <CardContent>
        {devices.isError ? (
          <ErrorState error={devices.error} onRetry={() => void devices.refetch()} />
        ) : devices.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : count === 0 ? (
          <EmptyState
            icon={MonitorCheck}
            title="No remembered devices"
            description="When a sign-in asks for a code by SMS, tick “Remember this device” to skip it there next time."
          />
        ) : (
          <ul className="flex flex-col divide-y" aria-label="Remembered devices">
            {devices.data.map((device, index) => (
              <li
                key={device.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-4"
              >
                <MonitorCheck
                  className="hidden size-5 shrink-0 text-muted-foreground sm:block"
                  aria-hidden
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">
                    Device {index + 1} · remembered {formatDateTime(device.createdAt)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {device.lastUsedAt ? (
                      <>
                        Last used{" "}
                        <time title={formatDateTime(device.lastUsedAt)}>
                          {formatRelative(device.lastUsedAt)}
                        </time>
                      </>
                    ) : (
                      "Not used since"
                    )}{" "}
                    · until {formatDateTime(device.expiresAt)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Forget all remembered devices?"
        description={`Each of your ${count} remembered device${count === 1 ? "" : "s"} will ask for a code by SMS at its next sign-in. Nobody is signed out.`}
        confirmLabel="Forget all devices"
        destructive
        pending={forget.isPending}
        onConfirm={() =>
          forget.mutate(undefined, {
            onSuccess: (result) => {
              toast.success(
                `${result.forgotten} device${result.forgotten === 1 ? "" : "s"} forgotten`,
              );
              setConfirming(false);
            },
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </Card>
  );
}

/** Own profile, password, PIN, sessions ("sign out everywhere", AUTH-06), remembered devices. */
export function AccountPage() {
  const { me } = useSession();
  const sessions = useMySessions();
  const revoke = useRevokeSession();
  const revokeAll = useRevokeAllSessions();
  const [pinOpen, setPinOpen] = useState(false);
  const [ending, setEnding] = useState<SessionDto | null>(null);
  const [endingAll, setEndingAll] = useState(false);
  const others = (sessions.data ?? []).filter((session) => !session.current).length;

  return (
    <>
      <PageHeader
        title="My account"
        description="Your details, how you sign in, and where you are signed in."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>An administrator can change these details for you.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              {[
                ["Name", me.user.name],
                ["Username", me.user.username ?? "—"],
                ["Phone", me.user.phone ? formatPhone(me.user.phone) : "—"],
                ["E-mail", me.user.email ?? "—"],
                ["Roles", me.roles.map((role) => role.name).join(", ") || "—"],
                [
                  "Branches",
                  me.isOwner
                    ? "Every branch"
                    : me.branches.map((branch) => `${branch.code} ${branch.name}`).join(", ") ||
                      "—",
                ],
              ].map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-words sm:col-span-2">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sign-in and PIN</CardTitle>
            <CardDescription>Changing either signs you out on your other devices.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <KeyRound className="size-5 text-muted-foreground" aria-hidden />
                <span className="text-sm">Password</span>
              </div>
              <Button variant="outline" asChild>
                <Link href="/change-password?next=/account">Change password</Link>
              </Button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ShieldCheck className="size-5 text-muted-foreground" aria-hidden />
                <span className="flex flex-col text-sm">
                  POS PIN
                  <span className="text-xs text-muted-foreground">
                    {me.user.hasPin ? "Set" : "Not set"}
                  </span>
                </span>
              </div>
              <Button variant="outline" onClick={() => setPinOpen(true)}>
                {me.user.hasPin ? "Change PIN" : "Set PIN"}
              </Button>
            </div>
          </CardContent>
        </Card>
        <Card id="security" className="scroll-mt-20 lg:col-span-2">
          <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <CardTitle>Where you are signed in</CardTitle>
              <CardDescription>End any session you do not recognise.</CardDescription>
            </div>
            <Button variant="outline" disabled={others === 0} onClick={() => setEndingAll(true)}>
              <LogOut aria-hidden />
              Sign out everywhere else
            </Button>
          </CardHeader>
          <CardContent>
            {sessions.isError ? (
              <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
            ) : sessions.isPending ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (
              <ul className="flex flex-col divide-y">
                {sessions.data.map((session) => (
                  <SessionRow key={session.id} session={session} onEnd={setEnding} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        {me.user.type === "staff" ? (
          <AuthenticatorCard account={me.user.username ?? me.user.name} className="lg:col-span-2" />
        ) : null}
        <TrustedDevicesCard className="lg:col-span-2" />
        <MyViewsCard className="lg:col-span-2" />
      </div>
      <PinDialogForm open={pinOpen} onOpenChange={setPinOpen} hasPin={me.user.hasPin} />
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => !open && setEnding(null)}
        title="End this session?"
        description={
          ending
            ? `${describeUserAgent(ending.userAgent, ending.client)} will be signed out at once.`
            : undefined
        }
        confirmLabel="End session"
        destructive
        pending={revoke.isPending}
        onConfirm={() => {
          if (!ending) return;
          revoke.mutate(ending.id, {
            onSuccess: () => {
              toast.success("Session ended");
              setEnding(null);
            },
            onError: (error) => toast.error(error.message),
          });
        }}
      />
      <ConfirmDialog
        open={endingAll}
        onOpenChange={setEndingAll}
        title="Sign out everywhere else?"
        description={`Your ${others} other session${others === 1 ? "" : "s"} will end and your remembered devices are forgotten. This device stays signed in.`}
        confirmLabel="Sign out everywhere else"
        destructive
        pending={revokeAll.isPending}
        onConfirm={() =>
          revokeAll.mutate(undefined, {
            onSuccess: (result) => {
              toast.success(`${result.ended} session${result.ended === 1 ? "" : "s"} ended`);
              setEndingAll(false);
            },
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </>
  );
}
