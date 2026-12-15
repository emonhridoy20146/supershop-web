"use client";

import type { ShelfCameraDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Camera, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useAllBranches } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { cameraKeys, usePilotBranch } from "./api";
import { CameraDialog } from "./camera-form";
import { FindingsTable } from "./findings";
import { baysText, cameraHref, cameraStateText, cameraStateTone } from "./model";
import { ShelfCameraNav } from "./nav";

export function CameraStateBadge({ camera }: { camera: ShelfCameraDto }) {
  return <Badge tone={cameraStateTone(camera)}>{cameraStateText(camera)}</Badge>;
}

const lastText = (camera: ShelfCameraDto) =>
  camera.lastCaptureAt ? formatDateTime(camera.lastCaptureAt) : "No picture yet";

const columns: ColumnDef<ShelfCameraDto>[] = [
  {
    id: "code",
    header: "Camera",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-mono font-medium">{row.original.code}</span>
        <span className="text-sm text-muted-foreground">{row.original.name}</span>
      </span>
    ),
    meta: { label: "Camera", sortField: "code", csv: (camera) => `${camera.code} ${camera.name}` },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) => <CameraStateBadge camera={row.original} />,
    meta: { label: "State", csv: cameraStateText },
  },
  {
    id: "fixture",
    header: "Watches",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>
          {row.original.fixture.code} · {row.original.fixture.name}
        </span>
        <span className="text-sm text-muted-foreground">{baysText(row.original.bays)}</span>
      </span>
    ),
    meta: {
      label: "Watches",
      csv: (camera) => `${camera.fixture.code} ${baysText(camera.bays)}`,
    },
  },
  {
    id: "openFindings",
    header: "Open findings",
    cell: ({ row }) => row.original.openFindings,
    meta: { label: "Open findings", align: "right", csv: (camera) => camera.openFindings },
  },
  {
    id: "lastCaptureAt",
    header: "Last picture",
    cell: ({ row }) => <span className="text-sm">{lastText(row.original)}</span>,
    meta: { label: "Last picture", sortField: "lastCaptureAt", lowPriority: true, csv: lastText },
  },
];

/** Whether the active branch is the pilot store, and what to say when it is not. */
function PilotNotice() {
  const { can, activeBranch } = useSession();
  const pilot = usePilotBranch();
  const branches = useAllBranches("all");
  if (!pilot.known) return null;
  if (!pilot.branchId)
    return (
      <Alert tone="info" title="No pilot store is chosen">
        Shelf cameras run in one store during the pilot.{" "}
        {can("settings.update") ? (
          <Link href="/settings/rules" className="font-medium underline">
            Choose it under Inventory on the rules page
          </Link>
        ) : (
          "Someone who may change the operating rules chooses it."
        )}
      </Alert>
    );
  if (pilot.branchId === activeBranch?.id) return null;
  const store = (branches.data ?? []).find((branch) => branch.id === pilot.branchId);
  return (
    <Alert tone="warning" title="This branch is not the pilot store">
      Shelf cameras run only at {store ? `${store.code} · ${store.name}` : "the pilot store"}.
      Switch to that branch to add or see its cameras.
    </Alert>
  );
}

/** How the camera system sends its pictures: a key with that one right. */
export function KeyHint({ cameraId }: { cameraId?: string }) {
  const { can } = useSession();
  const path = `/api/v1/shelf-cameras/${cameraId ?? "{camera id}"}/captures`;
  return (
    <Alert tone="info" title="Connecting the camera system">
      It sends each picture&apos;s slots to <span className="font-mono break-all">{path}</span> with
      an API key that has only the &ldquo;shelf camera report&rdquo; right.{" "}
      {can("api_key.manage") ? (
        <Link href="/settings/api-keys/new" className="font-medium underline">
          Issue a key
        </Link>
      ) : (
        "Someone who manages API keys issues it."
      )}
    </Alert>
  );
}

/** INT-17 (D-218): the pilot store's shelf cameras and what each sees. */
export function ShelfCamerasList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const pilot = usePilotBranch();
  const inPilot = !pilot.known || pilot.branchId === activeBranch?.id;
  const manage = can("shelf_camera.manage") && inPilot;
  const [adding, setAdding] = useState(false);
  const screen = useListScreen<ShelfCameraDto>({
    screen: "inventory.shelf-cameras",
    path: "/shelf-cameras",
    queryKey: (query) => [...cameraKeys.list, query],
    sort: "code",
    filters: { active: "active" },
  });
  const { state, update } = screen;
  const add = manage ? (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      Add a camera
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Shelf cameras"
        description="A pilot in one store: cameras watch planogram fixtures and flag empty slots, wrong items, missing labels and label prices that differ from the till."
        primaryAction={add}
      />
      <ShelfCameraNav />
      <div className="mb-4 flex flex-col gap-3">
        <PilotNotice />
        {manage ? <KeyHint /> : null}
      </div>
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(camera) => camera.id}
        onOpen={(camera) => router.push(cameraHref(camera.id))}
        caption="Shelf cameras"
        exportName="shelf-cameras"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code or name",
            }}
            filters={[
              {
                key: "active",
                label: "In use",
                value: state.filters.active ?? "active",
                options: [
                  { value: "active", label: "In use" },
                  { value: "inactive", label: "Switched off" },
                  { value: "all", label: "In use or off" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(camera) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">
                <span className="font-mono">{camera.code}</span> · {camera.name}
              </span>
              <CameraStateBadge camera={camera} />
            </div>
            <span className="text-sm text-muted-foreground">
              {camera.fixture.code} · {baysText(camera.bays)}
            </span>
            <span className="text-sm">
              {camera.openFindings} open · {lastText(camera)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Camera}
            title={screen.filtered ? "No cameras match" : "No shelf cameras yet"}
            description={
              screen.filtered
                ? "Try another filter, or clear it."
                : "Register each camera with the fixture it watches; its pictures are checked against that fixture's planogram."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      {adding ? (
        <CameraDialog
          camera={null}
          onClose={() => setAdding(false)}
          onSaved={(camera) => router.push(cameraHref(camera.id))}
        />
      ) : null}
    </>
  );
}

/** INT-17 (D-218): the floor's worklist of what the cameras found. */
export function FindingsScreen() {
  return (
    <>
      <PageHeader
        title="Shelf findings"
        description="What the cameras found against the planogram. New findings also go to the floor team as a task; a later picture that shows the slot right clears them."
      />
      <ShelfCameraNav />
      <FindingsTable screen="inventory.shelf-findings" exportName="shelf-findings" />
    </>
  );
}
