"use client";

import type { StoreAccountDto, StoreTierDto } from "@supershop/shared";
import { Award } from "lucide-react";
import Link from "next/link";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { useStoreTiers } from "./api";
import {
  benefitLines,
  multiplierText,
  nextProgress,
  nextText,
  tierThreshold,
  tiersInOrder,
} from "./membership-model";

type Membership = NonNullable<StoreAccountDto["membership"]>;

/** A bar of how far the spend has come; the number is read out, the bar is decoration. */
function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="block h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      {/* A dynamic width is the one allowed inline style (05 §2). */}
      <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
    </span>
  );
}

function Benefits({ text }: { text: string | null }) {
  const lines = benefitLines(text);
  if (lines.length === 0) return null;
  return (
    <ul className="list-inside list-disc text-sm">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function Since({ membership }: { membership: Membership }) {
  if (!membership.since && !membership.validUntil) return null;
  return (
    <p className="text-muted-foreground">
      {membership.since ? `Since ${formatDate(membership.since)}` : null}
      {membership.since && membership.validUntil ? " · " : null}
      {membership.validUntil ? `Valid until ${formatDate(membership.validUntil)}` : null}
    </p>
  );
}

function NextLevel({ membership }: { membership: Membership }) {
  const percent = nextProgress(membership);
  const text = nextText(membership);
  if (percent === null || !text || !membership.next) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <ProgressBar percent={percent} label={`Progress to ${membership.next.name}`} />
      <p className="text-muted-foreground">{text}</p>
    </div>
  );
}

/** MKT-01: the shopper's level on My account, with what it gives and the way to the next. */
export function MembershipCard({ membership }: { membership: Membership }) {
  const tier = membership.tier;
  return (
    <Card className="sm:col-span-2">
      <CardHeader>
        <CardTitle className="text-base">Membership</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {tier ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-2xl font-semibold">{tier.name}</span>
            <Badge tone="primary">{multiplierText(tier.earnMultiplierBp)}</Badge>
          </div>
        ) : (
          <p>No level yet: your first purchases count towards one.</p>
        )}
        {tier ? <Benefits text={tier.benefits} /> : null}
        <Since membership={membership} />
        <NextLevel membership={membership} />
        <p>
          <Link href="/membership" className="underline hover:text-foreground">
            See every level
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

function TierCard({ tier }: { tier: StoreTierDto }) {
  return (
    <li>
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <span>{tier.name}</span>
            <Badge tone="primary">{multiplierText(tier.earnMultiplierBp)}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">{tierThreshold(tier)}</p>
          <Benefits text={tier.benefits} />
        </CardContent>
      </Card>
    </li>
  );
}

/** PUBLIC (MKT-01): the shop's membership levels, from the entry level up. */
export function StoreMembership() {
  const tiers = useStoreTiers();
  if (tiers.isPending) return <PageSkeleton rows={4} />;
  if (tiers.isError) return <ErrorState error={tiers.error} onRetry={() => void tiers.refetch()} />;
  if (tiers.data.length === 0)
    return (
      <EmptyState
        as="h1"
        icon={Award}
        title="No membership levels yet"
        description="This shop does not run a membership programme at the moment."
      />
    );
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Membership</h1>
        <p className="text-sm text-muted-foreground">
          Your level follows what you spend with us. Higher levels earn more points on every
          purchase.
        </p>
      </header>
      <ul aria-label="Membership levels" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiersInOrder(tiers.data).map((tier) => (
          <TierCard key={tier.name} tier={tier} />
        ))}
      </ul>
      <p className="text-sm">
        <Link href="/my-account" className="underline">
          See your level in My account
        </Link>
      </p>
    </div>
  );
}
