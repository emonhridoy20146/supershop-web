"use client";

import {
  DISPLAY_SURFACE_LABELS,
  DISPLAY_SURFACES,
  type DisplayPlaylistDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { BarChart3, MonitorPlay, Plus, Tv } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { durationText, scheduleText } from "./display-ads-model";
import { SCREENS, surfacesText } from "./screens-model";

/** CFD-09 (D-196), ADS-01 (D-223): ad playlists for the customer displays and in-store screens. */

export const DISPLAY_ADS = "/marketing/display-ads";
export const DISPLAY_PLAYS = "/marketing/display-plays";

export const displayAdKeys = {
  all: ["display-ads"] as const,
  list: (query: unknown) => ["display-ads", "list", query] as const,
  one: (id: string) => ["display-ads", "one", id] as const,
  plays: (query: unknown) => ["display-ads", "plays", query] as const,
  screens: (query: unknown) => ["display-ads", "screens", query] as const,
  screen: (id: string) => ["display-ads", "screen", id] as const,
};

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Paused</Badge>;
}

/** The first schedule in words, and how many more there are. */
export function schedulesSummary(playlist: DisplayPlaylistDto): string {
  const [first, ...rest] = playlist.schedules;
  if (!first) return "Not scheduled: plays nowhere";
  return rest.length === 0 ? scheduleText(first) : `${scheduleText(first)} (+${rest.length} more)`;
}

const columns: ColumnDef<DisplayPlaylistDto>[] = [
  {
    id: "name",
    header: "Playlist",
    cell: ({ row }) => (
      <Link
        href={`${DISPLAY_ADS}/${row.original.id}`}
        className="font-medium underline-offset-4 hover:underline"
      >
        {row.original.name}
      </Link>
    ),
    meta: { label: "Playlist", sortField: "name", csv: (playlist) => playlist.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ActiveBadge active={row.original.isActive} />,
    meta: { label: "Status", csv: (playlist) => (playlist.isActive ? "Active" : "Paused") },
  },
  {
    id: "surfaces",
    header: "Plays on",
    cell: ({ row }) => (
      <span className="text-sm">{surfacesText(row.original.surfaces, DISPLAY_SURFACE_LABELS)}</span>
    ),
    meta: {
      label: "Plays on",
      csv: (playlist) => surfacesText(playlist.surfaces, DISPLAY_SURFACE_LABELS),
    },
  },
  {
    id: "items",
    header: "Pictures",
    cell: ({ row }) => row.original.items.length,
    meta: { label: "Pictures", align: "right", csv: (playlist) => String(playlist.items.length) },
  },
  {
    id: "loop",
    header: "One round",
    cell: ({ row }) => durationText(row.original.loopSeconds),
    meta: {
      label: "One round",
      align: "right",
      csv: (playlist) => String(playlist.loopSeconds),
    },
  },
  {
    id: "schedules",
    header: "Plays",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground">{schedulesSummary(row.original)}</span>
    ),
    meta: { label: "Plays", lowPriority: true, csv: (playlist) => schedulesSummary(playlist) },
  },
  {
    id: "createdAt",
    header: "Created",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: {
      label: "Created",
      sortField: "createdAt",
      lowPriority: true,
      csv: (playlist) => playlist.createdAt,
    },
  },
];

export function DisplayPlaylists() {
  const { me } = useSession();
  const router = useRouter();
  const screen = useListScreen<DisplayPlaylistDto>({
    screen: "marketing.display-ads",
    path: "/display-playlists",
    queryKey: (query) => displayAdKeys.list(query),
    sort: "name",
    filters: { isActive: "", branchId: "", surface: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Screen ads"
        description="Pictures the customer displays show between bills and the in-store screens show all day, by branch, day and hour. Every showing is logged as proof of play for the brands that pay for them."
        primaryAction={
          <Button asChild>
            <Link href={`${DISPLAY_ADS}/new`}>
              <Plus aria-hidden />
              New playlist
            </Link>
          </Button>
        }
        actions={[
          { label: "Screens", icon: Tv, onSelect: () => router.push(SCREENS) },
          { label: "Proof of play", icon: BarChart3, onSelect: () => router.push(DISPLAY_PLAYS) },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(playlist) => playlist.id}
        onOpen={(playlist) => router.push(`${DISPLAY_ADS}/${playlist.id}`)}
        caption="Screen ad playlists"
        exportName="screen-ad-playlists"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "isActive",
                label: "Status",
                value: state.filters.isActive ?? "",
                options: [
                  { value: "true", label: "Active" },
                  { value: "false", label: "Paused" },
                  { value: "", label: "Active and paused" },
                ],
                onChange: (isActive) => update({ isActive }),
              },
              {
                key: "surface",
                label: "Plays on",
                value: state.filters.surface ?? "",
                options: [
                  ...DISPLAY_SURFACES.map((surface) => ({
                    value: surface,
                    label: DISPLAY_SURFACE_LABELS[surface],
                  })),
                  { value: "", label: "Displays and screens" },
                ],
                onChange: (surface) => update({ surface }),
              },
              {
                key: "branchId",
                label: "Plays at",
                value: state.filters.branchId ?? "",
                options: [
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                  { value: "", label: "Every branch" },
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(playlist) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{playlist.name}</span>
              <ActiveBadge active={playlist.isActive} />
            </div>
            <span className="text-sm text-muted-foreground">
              {playlist.items.length} {playlist.items.length === 1 ? "picture" : "pictures"} ·{" "}
              {durationText(playlist.loopSeconds)} a round
            </span>
            <span className="text-sm text-muted-foreground">
              {surfacesText(playlist.surfaces, DISPLAY_SURFACE_LABELS)}
            </span>
            <span className="text-sm text-muted-foreground">{schedulesSummary(playlist)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={MonitorPlay}
            title={screen.filtered ? "No playlists match" : "No screen ads yet"}
            description={
              screen.filtered
                ? "Try another status, surface or branch."
                : "Make a playlist of pictures and choose where and when it plays. Without one, the display shows the idle pictures from the rules page."
            }
            action={
              screen.filtered ? undefined : (
                <Button asChild>
                  <Link href={`${DISPLAY_ADS}/new`}>
                    <Plus aria-hidden />
                    New playlist
                  </Link>
                </Button>
              )
            }
          />
        }
      />
    </>
  );
}
