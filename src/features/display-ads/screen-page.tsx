"use client";

import dynamic from "next/dynamic";
import {
  businessDateOf,
  type DisplayPlayReportDto,
  type DisplayPlayReportRowDto,
  type SignageScreenDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, MonitorPlay, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { durationText } from "./display-ads-model";
import { DISPLAY_PLAYS, displayAdKeys } from "./playlists";
import { completedShare } from "./plays-report";
import {
  placeText,
  playerPaths,
  RECENT_DAYS,
  recentRange,
  SCREENS,
  screenPlaysHref,
  seenText,
} from "./screens-model";
import { ScreenStateBadge } from "./screen-state-badge";

// Code-split (05 §11): the edit dialog comes with the screens list; it loads when opened.
const ScreenDialog = dynamic(async () => (await import("./screens")).ScreenDialog);

/** ADS-01 (D-223): one in-store screen, its player's setup and what it showed lately. */

const CRUMB = { label: "In-store screens", href: SCREENS };
const RULES = "/settings/rules";
const API_KEYS = "/settings/api-keys";

const count = (value: number) => value.toLocaleString("en-US");

export function ScreenPage({ id }: { id: string }) {
  const query = useQuery({
    queryKey: displayAdKeys.screen(id),
    queryFn: () => api.get<SignageScreenDto>(`/signage-screens/${id}`),
  });
  if (!query.data)
    return (
      <>
        <PageHeader title="In-store screen" breadcrumbs={[CRUMB]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <ScreenDocument screen={query.data} />;
}

type Pending = "change" | "off" | "on" | null;

function ScreenDocument({ screen }: { screen: SignageScreenDto }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Pending>(null);
  const [range] = useState(() => recentRange(businessDateOf(new Date())));
  const turn = useMutation({
    mutationFn: (isActive: boolean) =>
      api.patch<SignageScreenDto>(`/signage-screens/${screen.id}`, {
        isActive,
        ifUnmodifiedSince: screen.updatedAt,
      }),
    onSuccess: async (saved) => {
      setPending(null);
      await queryClient.invalidateQueries({ queryKey: displayAdKeys.all });
      toast.success(saved.isActive ? `${saved.name} is in use` : `${saved.name} is switched off`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <>
      <DocumentPage
        title={screen.name}
        breadcrumbs={[CRUMB, { label: screen.name }]}
        status={<ScreenStateBadge screen={screen} />}
        facts={[
          { label: "Branch", value: screen.branch.name },
          { label: "Where", value: placeText(screen) },
          { label: "Last fetched its schedule", value: seenText(screen.lastSeenAt) },
          { label: "Last play", value: seenText(screen.lastPlayAt) },
        ]}
        actions={[
          { label: "Change", icon: Pencil, onSelect: () => setPending("change") },
          {
            label: "Proof of play",
            icon: BarChart3,
            onSelect: () => router.push(screenPlaysHref(DISPLAY_PLAYS, screen.id, range)),
          },
          screen.isActive
            ? { label: "Switch off", destructive: true, onSelect: () => setPending("off") }
            : { label: "Switch on", onSelect: () => setPending("on") },
        ]}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                <ScreenAlert screen={screen} />
                <PlayerSetup screen={screen} />
              </div>
            ),
          },
          {
            value: "plays",
            label: `Last ${RECENT_DAYS} days`,
            content: <RecentPlays screen={screen} range={range} />,
          },
        ]}
        timeline={{ entityType: "signage_screen", entityId: screen.id }}
      />
      {pending === "change" ? (
        <ScreenDialog screen={screen} onClose={() => setPending(null)} />
      ) : null}
      <ConfirmDialog
        open={pending === "off"}
        onOpenChange={(open) => setPending(open ? "off" : null)}
        title={`Switch off ${screen.name}?`}
        description="Its player gets no schedule and the screen is no longer checked for silence. Its plays stay in the report."
        confirmLabel="Switch off"
        destructive
        pending={turn.isPending}
        onConfirm={() => turn.mutate(false)}
      />
      <ConfirmDialog
        open={pending === "on"}
        onOpenChange={(open) => setPending(open ? "on" : null)}
        title={`Switch on ${screen.name}?`}
        description="Its player gets the branch's in-store screen playlists again, and it is checked for silence."
        confirmLabel="Switch on"
        pending={turn.isPending}
        onConfirm={() => turn.mutate(true)}
      />
    </>
  );
}

/** Why the screen may not be showing its ads, and what to do. */
function ScreenAlert({ screen }: { screen: SignageScreenDto }) {
  const { can } = useSession();
  if (!screen.isActive)
    return (
      <Alert tone="info" title="Switched off">
        Its player gets no schedule until the screen is switched on again.
      </Alert>
    );
  if (screen.silent)
    return (
      <Alert tone="destructive" title="Silent">
        Its player has not fetched its schedule for longer than the branch allows
        {screen.lastSeenAt ? ` (last at ${formatDateTime(screen.lastSeenAt)})` : ""}, so its ads may
        not be showing. Check the player&apos;s power, network and API key. The branch&apos;s
        managers were told.
        {can("settings.view") ? (
          <>
            {" "}
            The limit is &ldquo;In-store screen silent after&rdquo; in the{" "}
            <Link href={RULES} className="font-medium underline">
              operating rules
            </Link>
            .
          </>
        ) : null}
      </Alert>
    );
  if (screen.lastSeenAt === null)
    return (
      <Alert tone="warning" title="Not connected yet">
        Its player has never fetched its schedule. Set it up as below.
      </Alert>
    );
  return null;
}

function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="grid size-6 shrink-0 place-content-center rounded-full bg-muted text-xs font-semibold"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-col gap-1 text-sm">{children}</div>
    </li>
  );
}

/** How the vendor's player connects: an API key with the right to play screens, and two calls. */
function PlayerSetup({ screen }: { screen: SignageScreenDto }) {
  const { can } = useSession();
  const paths = playerPaths(screen.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Connect the player</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4">
          <Step number={1}>
            <span>
              Make an API key with the right &ldquo;Fetch an in-store screen&apos;s schedule and
              send its proof of play&rdquo; and give it to the player.
            </span>
            {can("api_key.manage") ? (
              <Link href={API_KEYS} className="self-start font-medium underline">
                Open API keys
              </Link>
            ) : (
              <span className="text-muted-foreground">Someone who manages API keys makes it.</span>
            )}
          </Step>
          <Step number={2}>
            <span>Give the player this screen&apos;s id:</span>
            <code className="self-start rounded bg-muted px-2 py-1 font-mono text-xs break-all">
              {screen.id}
            </code>
          </Step>
          <Step number={3}>
            <span>
              The player fetches its schedule (it decides offline what plays, as the counters do)
              and sends each showing as proof of play:
            </span>
            <code className="rounded bg-muted px-2 py-1 font-mono text-xs break-all">
              {paths.schedule}
            </code>
            <code className="rounded bg-muted px-2 py-1 font-mono text-xs break-all">
              {paths.plays}
            </code>
          </Step>
        </ol>
      </CardContent>
    </Card>
  );
}

function RecentPlays({
  screen,
  range,
}: {
  screen: SignageScreenDto;
  range: { readonly from: string; readonly to: string };
}) {
  const query = useQuery({
    queryKey: displayAdKeys.plays({ screenId: screen.id, ...range }),
    queryFn: () =>
      api.get<DisplayPlayReportDto>("/display-plays", {
        branchId: null,
        query: {
          ...range,
          surface: "in_store_screen",
          screenId: screen.id,
          groupBy: "item",
        },
      }),
  });
  const fullReport = (
    <Link
      href={screenPlaysHref(DISPLAY_PLAYS, screen.id, range)}
      className="self-start text-sm font-medium underline"
    >
      Open the full proof-of-play report
    </Link>
  );
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const report = query.data;
  if (report.rows.length === 0)
    return (
      <EmptyState
        icon={MonitorPlay}
        title={`Nothing shown in the last ${RECENT_DAYS} days`}
        description="The player reports each picture as it shows it. Check that it is connected and that an in-store screen playlist is scheduled at this branch."
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-3 sm:grid-cols-3">
        <Figure label="Shown" value={count(report.totals.plays)} />
        <Figure
          label="Shown to the end"
          value={`${count(report.totals.completedPlays)} (${completedShare(report.totals.plays, report.totals.completedPlays)})`}
        />
        <Figure label="On screen" value={durationText(report.totals.playedSeconds)} />
      </dl>
      <ul className="flex flex-col divide-y rounded-lg border" aria-label="Pictures shown">
        {report.rows.map((row) => (
          <PlayRow key={`${row.key}:${row.playlist?.id ?? ""}`} row={row} />
        ))}
      </ul>
      {fullReport}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function PlayRow({ row }: { row: DisplayPlayReportRowDto }) {
  return (
    <li className="flex flex-col gap-1 p-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{row.label}</span>
        {row.playlist ? (
          <span className="text-xs text-muted-foreground">{row.playlist.name}</span>
        ) : null}
      </span>
      <span className="text-sm text-muted-foreground tabular-nums">
        {count(row.plays)} shown · {durationText(row.playedSeconds)} · last{" "}
        {formatDateTime(row.lastPlayedAt)}
      </span>
    </li>
  );
}
