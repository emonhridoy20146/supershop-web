"use client";

import {
  DISPLAY_PLAY_GROUPS,
  DISPLAY_SURFACE_LABELS,
  DISPLAY_SURFACES,
  type DisplayPlaylistDto,
  type DisplayPlayGroup,
  type DisplayPlayReportDto,
  type DisplayPlayReportRowDto,
  type SignageScreenDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ListVideo, Tv } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { useSession } from "@/features/auth/session";
import {
  insightQuery,
  PeriodFilters,
  periodText,
  usePeriodState,
  useScopeText,
} from "@/features/analytics/insight-parts";
import { periodQuery, pick } from "@/features/analytics/insights-model";
import { formatDate, formatDateTime } from "@/lib/format";
import { api } from "@/lib/api";
import { fetchAllPages } from "@/features/settings/api";
import { durationText } from "./display-ads-model";
import { DISPLAY_ADS, displayAdKeys } from "./playlists";
import { COUNTER_PLAYS_KEY, SCREENS, screenHref } from "./screens-model";

/**
 * CFD-09 (D-196), ADS-01 (D-223): how often each picture was shown on the customer displays and
 * the in-store screens, for the brands that pay for screen ads.
 */

const GROUP_LABELS: Readonly<Record<DisplayPlayGroup, string>> = {
  item: "Picture",
  branch: "Branch",
  day: "Day",
  screen: "Screen",
};
const PLAYLIST_PAGE = 100;
const PERCENT = 100;
const CHOICES_FRESH_MS = 60_000;

const count = (value: number) => value.toLocaleString("en-US");

/** Share of plays shown to the end, as a whole percent; "—" with no plays. */
export function completedShare(plays: number, completed: number): string {
  return plays === 0 ? "—" : `${Math.round((completed * PERCENT) / plays)}%`;
}

function usePlaylistChoices(enabled: boolean) {
  return useQuery({
    queryKey: displayAdKeys.list({ every: true }),
    queryFn: () =>
      api.get<DisplayPlaylistDto[]>("/display-playlists", {
        query: { pageSize: String(PLAYLIST_PAGE), sort: "name" },
      }),
    enabled,
    staleTime: CHOICES_FRESH_MS,
  });
}

function useScreenChoices(enabled: boolean) {
  return useQuery({
    queryKey: displayAdKeys.screens({ every: true }),
    queryFn: () => fetchAllPages<SignageScreenDto>("/signage-screens", { sort: "name" }),
    enabled,
    staleTime: CHOICES_FRESH_MS,
  });
}

/** The row's name; a screen's links to its page (the counters' row has no page). */
function KeyLabel({ row, groupBy }: { row: DisplayPlayReportRowDto; groupBy: DisplayPlayGroup }) {
  if (groupBy === "day") return <>{formatDate(row.label)}</>;
  if (groupBy === "screen" && row.key !== COUNTER_PLAYS_KEY)
    return (
      <Link href={screenHref(row.key)} className="underline-offset-4 hover:underline">
        {row.label}
      </Link>
    );
  return <>{row.label}</>;
}

export function DisplayPlaysReport() {
  const { can } = useSession();
  const router = useRouter();
  const manages = can("display.manage");
  const { period, values, set } = usePeriodState({
    groupBy: "item",
    playlistId: "",
    surface: "",
    screenId: "",
  });
  const groupBy = pick(DISPLAY_PLAY_GROUPS, values.groupBy ?? null, "item");
  const playlistId = values.playlistId ?? "";
  const surface = pick(["", ...DISPLAY_SURFACES], values.surface ?? null, "");
  const screenId = values.screenId ?? "";
  const playlists = usePlaylistChoices(manages);
  const screens = useScreenChoices(manages);
  const query = {
    ...periodQuery(period),
    groupBy,
    ...(playlistId ? { playlistId } : {}),
    ...(surface ? { surface } : {}),
    ...(screenId ? { screenId } : {}),
  };
  const report = useQuery(
    insightQuery<DisplayPlayReportDto>("display-plays", "/display-plays", query),
  );
  const scope = useScopeText(period.branchId);
  const data = report.data;
  const keyHeader = GROUP_LABELS[groupBy];
  const columns: ReportColumn<DisplayPlayReportRowDto>[] = [
    {
      id: "key",
      header: keyHeader,
      cell: (row) => (
        <span className="flex min-w-40 flex-col">
          <span className="font-medium">
            <KeyLabel row={row} groupBy={groupBy} />
          </span>
          {row.playlist && groupBy === "item" ? (
            <span className="text-xs text-muted-foreground">{row.playlist.name}</span>
          ) : null}
        </span>
      ),
      csv: (row) => row.label,
      compare: (a, b) => a.label.localeCompare(b.label),
    },
    {
      id: "plays",
      header: "Shown",
      align: "right",
      cell: (row) => count(row.plays),
      csv: (row) => row.plays,
      compare: (a, b) => a.plays - b.plays,
      total: data ? { display: count(data.totals.plays), csv: data.totals.plays } : undefined,
    },
    {
      id: "completed",
      header: "Shown to the end",
      align: "right",
      cell: (row) => (
        <span className="flex flex-col items-end">
          {count(row.completedPlays)}
          <span className="text-xs text-muted-foreground">
            {completedShare(row.plays, row.completedPlays)}
          </span>
        </span>
      ),
      csv: (row) => row.completedPlays,
      compare: (a, b) => a.completedPlays - b.completedPlays,
      total: data
        ? { display: count(data.totals.completedPlays), csv: data.totals.completedPlays }
        : undefined,
    },
    {
      id: "seconds",
      header: "On screen",
      align: "right",
      cell: (row) => durationText(row.playedSeconds),
      csv: (row) => row.playedSeconds,
      compare: (a, b) => a.playedSeconds - b.playedSeconds,
      total: data
        ? { display: durationText(data.totals.playedSeconds), csv: data.totals.playedSeconds }
        : undefined,
    },
    {
      id: "first",
      header: "First shown",
      cell: (row) => formatDateTime(row.firstPlayedAt),
      csv: (row) => row.firstPlayedAt,
      compare: (a, b) => a.firstPlayedAt.localeCompare(b.firstPlayedAt),
    },
    {
      id: "last",
      header: "Last shown",
      cell: (row) => formatDateTime(row.lastPlayedAt),
      csv: (row) => row.lastPlayedAt,
      compare: (a, b) => a.lastPlayedAt.localeCompare(b.lastPlayedAt),
    },
  ];
  const playlistOptions = (playlists.data ?? []).map((playlist) => ({
    value: playlist.id,
    label: playlist.name,
  }));
  const screenOptions = (screens.data ?? []).map((entry) => ({
    value: entry.id,
    label: `${entry.name} · ${entry.branch.name}`,
  }));
  return (
    <ReportLayout<DisplayPlayReportRowDto>
      title="Proof of play"
      description="How often each screen ad was shown on the customer displays and in-store screens, and for how long. A showing cut short (by a new bill at a counter) counts as shown, not as shown to the end."
      breadcrumbs={[{ label: "Screen ads", href: DISPLAY_ADS }, { label: "Proof of play" }]}
      filters={
        <PeriodFilters
          period={period}
          set={set}
          selects={[
            {
              key: "groupBy",
              label: "By",
              value: groupBy,
              options: DISPLAY_PLAY_GROUPS.map((group) => ({
                value: group,
                label: GROUP_LABELS[group],
              })),
              onChange: (next) => set({ groupBy: next || null }),
            },
            {
              key: "surface",
              label: "Shown on",
              value: surface,
              options: [
                ...DISPLAY_SURFACES.map((entry) => ({
                  value: entry,
                  label: DISPLAY_SURFACE_LABELS[entry],
                })),
                { value: "", label: "Displays and screens" },
              ],
              onChange: (next: string) => set({ surface: next || null }),
            },
            ...(manages
              ? [
                  {
                    key: "playlistId",
                    label: "Playlist",
                    value: playlistId,
                    options: [...playlistOptions, { value: "", label: "Every playlist" }],
                    onChange: (next: string) => set({ playlistId: next || null }),
                  },
                  {
                    key: "screenId",
                    label: "Screen",
                    value: screenId,
                    options: [...screenOptions, { value: "", label: "Every screen" }],
                    onChange: (next: string) => set({ screenId: next || null }),
                  },
                ]
              : []),
          ]}
        />
      }
      figures={
        data
          ? [
              { label: "Shown", value: count(data.totals.plays) },
              {
                label: "Shown to the end",
                value: count(data.totals.completedPlays),
                hint: completedShare(data.totals.plays, data.totals.completedPlays),
              },
              { label: "On screen", value: durationText(data.totals.playedSeconds) },
            ]
          : []
      }
      columns={columns}
      rows={data?.rows}
      rowKey={(row) => `${row.key}:${row.playlist?.id ?? ""}`}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "Nothing shown in these days",
        description:
          "Counters and screen players send their plays as each picture is shown. Try other dates or filters, or check that a playlist is scheduled.",
      }}
      exportName={`proof-of-play-${period.from}-${period.to}`}
      period={periodText(period.from, period.to)}
      scope={scope}
      actions={
        manages
          ? [
              { label: "Playlists", icon: ListVideo, onSelect: () => router.push(DISPLAY_ADS) },
              { label: "Screens", icon: Tv, onSelect: () => router.push(SCREENS) },
            ]
          : []
      }
    />
  );
}
