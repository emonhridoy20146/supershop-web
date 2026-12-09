"use client";

import { uuidv7, type ConsentPurpose, type CustomerConsentsDto } from "@supershop/shared";
import { guardianText, isGuardianRequired } from "@supershop/pos-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ShieldCheck, ShieldOff, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useCustomerGate } from "@/features/schedules/customer";
import { consentEventText } from "@/features/messaging/model";
import { MyDataRequests } from "./my-data-requests";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  minorBlock,
  OPTIONAL_PURPOSES,
  ownChoices,
  ownConsentBody,
  switchText,
  type OwnChoice,
  type OwnSwitch,
} from "./consents-model";

const HOME = "/my-account";
export const MY_PRIVACY = "/my-account/privacy";
const NO_BRANCH = { branchId: null } as const;
const consentKey = ["store", "consents"] as const;
const HISTORY_SHOWN = 20;

function useMyConsents(enabled: boolean) {
  return useQuery({
    queryKey: consentKey,
    queryFn: () => api.get<CustomerConsentsDto>("/store/consents", NO_BRANCH),
    enabled,
  });
}

function useOwnConsent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ReturnType<typeof ownConsentBody>) =>
      api.post<CustomerConsentsDto>("/store/consents", body, NO_BRANCH),
    onSuccess: (consents) => queryClient.setQueryData(consentKey, consents),
  });
}

/** The account page's link to the privacy choices. */
export function PrivacyLink() {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base">Privacy and messages</CardTitle>
          <CardDescription>
            Choose what we send you and whether you collect points, or ask for your data.
          </CardDescription>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={MY_PRIVACY}>
            Your choices
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      </CardHeader>
    </Card>
  );
}

const switchState = (item: OwnSwitch): string => (item.on ? "On" : "Off");

function ChoiceCard({
  choice,
  minor,
  busy,
  onChange,
}: {
  choice: OwnChoice;
  minor: boolean;
  busy: boolean;
  onChange: (purpose: ConsentPurpose, item: OwnSwitch, on: boolean) => void;
}) {
  const single = choice.switches.length === 1 && choice.switches[0]?.channel === null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{choice.label}</CardTitle>
        <CardDescription>{choice.help}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className={single ? "flex flex-col" : "grid gap-2 sm:grid-cols-2"}>
          {choice.switches.map((item) => {
            const id = `consent-${choice.purpose}-${item.channel ?? "all"}`;
            const blocked = item.on ? null : minorBlock(minor, choice.purpose, true);
            return (
              <li key={id} className="flex items-start justify-between gap-4 rounded-md border p-3">
                <label htmlFor={id} className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">
                    {single ? switchState(item) : item.label}
                  </span>
                  {blocked ? (
                    <span id={`${id}-why`} className="text-xs text-muted-foreground">
                      {blocked}
                    </span>
                  ) : null}
                </label>
                <Switch
                  id={id}
                  checked={item.on}
                  disabled={busy || blocked !== null}
                  aria-describedby={blocked ? `${id}-why` : undefined}
                  aria-label={single ? choice.label : `${choice.label} on ${item.label}`}
                  onCheckedChange={(on) => onChange(choice.purpose, item, on)}
                />
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

/** CUS-08 (D-197): the customer gives or withdraws each consent themselves. */
export function MyConsents() {
  const gate = useCustomerGate(MY_PRIVACY);
  const consents = useMyConsents(gate.customer !== null);
  const change = useOwnConsent();
  const queryClient = useQueryClient();
  const [stopping, setStopping] = useState(false);
  const busy = change.isPending || stopping;

  if (gate.loading || (gate.customer && consents.isPending)) return <PageSkeleton rows={5} />;
  if (gate.me.isError)
    return <ErrorState error={gate.me.error} onRetry={() => void gate.me.refetch()} />;
  if (!gate.customer)
    return (
      <EmptyState
        icon={UserRound}
        title="This page is for customers"
        description="You are signed in as staff. Customers' consents are recorded in the back office."
        action={
          <Button asChild>
            <Link href="/dashboard">Open the back office</Link>
          </Button>
        }
      />
    );
  if (consents.isError)
    return <ErrorState error={consents.error} onRetry={() => void consents.refetch()} />;
  if (!consents.data) return <PageSkeleton rows={5} />;

  const data = consents.data;
  const minor = data.minor ?? false;
  const choices = ownChoices(data.states);
  const anyOptionalOn = choices.some(
    (choice) =>
      OPTIONAL_PURPOSES.includes(choice.purpose) && choice.switches.some((item) => item.on),
  );

  const onChange = (purpose: ConsentPurpose, item: OwnSwitch, on: boolean) =>
    change.mutate(ownConsentBody(uuidv7(), purpose, item.channel, on), {
      onSuccess: () => toast.success(switchText(purpose, item, on)),
      onError: (failure) =>
        toast.error(
          isGuardianRequired(failure)
            ? "A parent or guardian must agree to this at the shop"
            : errorMessage(failure),
        ),
    });

  const stopAll = async () => {
    setStopping(true);
    try {
      await Promise.all(
        OPTIONAL_PURPOSES.map((purpose) =>
          api.post<CustomerConsentsDto>(
            "/store/consents",
            ownConsentBody(uuidv7(), purpose, null, false),
            NO_BRANCH,
          ),
        ),
      );
      toast.success("Offers, recommendations and points are off");
    } catch (failure) {
      toast.error(errorMessage(failure));
    } finally {
      await queryClient.invalidateQueries({ queryKey: consentKey });
      setStopping(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={HOME} className="text-sm text-muted-foreground hover:underline">
          My account
        </Link>
        <h1 className="text-2xl font-semibold">Privacy and messages</h1>
        <p className="text-sm text-muted-foreground">
          Changes take effect at once. You can also reply STOP to any of our SMS.
        </p>
      </div>
      {minor ? (
        <Alert tone="info" title="A parent or guardian decides some of these">
          You can turn anything off yourself. To turn on offers, recommendations or points, a parent
          or guardian agrees at the shop.
        </Alert>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {choices.map((choice) => (
          <ChoiceCard
            key={choice.purpose}
            choice={choice}
            minor={minor}
            busy={busy}
            onChange={onChange}
          />
        ))}
      </div>
      <div className="flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Stop everything optional</span>
          <span className="text-xs text-muted-foreground">
            Offers, recommendations and points stop on every channel. Order and delivery messages
            continue.
          </span>
        </div>
        <Button
          variant="outline"
          disabled={busy || !anyOptionalOn}
          aria-busy={stopping}
          onClick={() => void stopAll()}
        >
          <ShieldOff aria-hidden />
          Stop everything optional
        </Button>
      </div>
      <section className="flex flex-col gap-3" aria-labelledby="my-consent-history">
        <h2 id="my-consent-history" className="text-base font-semibold">
          Your record
        </h2>
        {data.history.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Nothing recorded yet"
            description="Each choice you make here or at the shop is kept with its date."
          />
        ) : (
          <ol className="flex flex-col gap-2">
            {data.history.slice(0, HISTORY_SHOWN).map((event) => (
              <li key={event.id} className="flex flex-col gap-1 rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={event.action === "grant" ? "success" : "warning"}>
                    {event.action === "grant" ? "Given" : "Withdrawn"}
                  </Badge>
                  <span className="text-sm font-medium">{consentEventText(event)}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(event.recordedAt)}
                </span>
                {event.guardian ? (
                  <span className="text-xs">{guardianText(event.guardian)}</span>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>
      <MyDataRequests />
    </div>
  );
}
