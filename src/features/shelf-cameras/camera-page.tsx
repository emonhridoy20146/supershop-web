"use client";

import type { ShelfCameraDto } from "@supershop/shared";
import { Pencil } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { formatDateTime } from "@/lib/format";
import { useCameraMutation, useShelfCamera } from "./api";
import { CameraStateBadge, KeyHint } from "./parts";
import { CapturesTable } from "./captures";
import { FindingsTable } from "./findings";
import { baysText, SHELF_CAMERAS } from "./model";
import dynamic from "next/dynamic";

// Opens on a click; not part of the first screen (05 §11).
const CameraDialog = dynamic(async () => (await import("./camera-form")).CameraDialog);

const CRUMB = { label: "Shelf cameras", href: SHELF_CAMERAS };

/** INT-17 (D-218): one camera, its open findings and the pictures it sent. */
export function ShelfCameraPage({ id }: { id: string }) {
  const query = useShelfCamera(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Shelf camera" breadcrumbs={[CRUMB]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <CameraDocument camera={query.data} />;
}

type Pending = "change" | "off" | "on" | null;

function CameraDocument({ camera }: { camera: ShelfCameraDto }) {
  const { can } = useSession();
  const manage = can("shelf_camera.manage");
  const mutation = useCameraMutation<ShelfCameraDto>();
  const [pending, setPending] = useState<Pending>(null);
  const turn = (isActive: boolean) =>
    mutation.mutate(
      {
        method: "patch",
        path: `/shelf-cameras/${camera.id}`,
        body: { isActive, ifUnmodifiedSince: camera.updatedAt },
      },
      {
        onSuccess: () => {
          setPending(null);
          toast.success(isActive ? `${camera.code} is in use` : `${camera.code} is switched off`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <>
      <DocumentPage
        title={`${camera.code} · ${camera.name}`}
        breadcrumbs={[CRUMB, { label: camera.code }]}
        status={<CameraStateBadge camera={camera} />}
        facts={[
          {
            label: "Watches",
            value: (
              <Link href={`/inventory/planogram/${camera.fixture.id}`} className="hover:underline">
                {camera.fixture.code} · {camera.fixture.name}
              </Link>
            ),
          },
          { label: "In view", value: baysText(camera.bays) },
          { label: "Open findings", value: camera.openFindings },
          {
            label: "Last picture",
            value: camera.lastCaptureAt ? formatDateTime(camera.lastCaptureAt) : "None yet",
          },
        ]}
        actions={
          manage
            ? [
                { label: "Change", icon: Pencil, onSelect: () => setPending("change") },
                camera.isActive
                  ? { label: "Switch off", destructive: true, onSelect: () => setPending("off") }
                  : { label: "Switch on", onSelect: () => setPending("on") },
              ]
            : []
        }
        tabs={[
          {
            value: "findings",
            label: "Findings",
            content: (
              <div className="flex flex-col gap-4">
                <CameraAlerts camera={camera} />
                <FindingsTable
                  screen="inventory.shelf-camera-findings"
                  cameraId={camera.id}
                  exportName={`shelf-camera-${camera.code}-findings`}
                />
              </div>
            ),
          },
          {
            value: "pictures",
            label: "Pictures",
            content: (
              <CapturesTable
                screen="inventory.shelf-camera-pictures"
                cameraId={camera.id}
                exportName={`shelf-camera-${camera.code}-pictures`}
              />
            ),
          },
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                <CameraDetails camera={camera} />
                {manage ? <KeyHint cameraId={camera.id} /> : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "shelf_camera", entityId: camera.id }}
      />
      {pending === "change" ? (
        <CameraDialog camera={camera} onClose={() => setPending(null)} />
      ) : null}
      <ConfirmDialog
        open={pending === "off"}
        onOpenChange={(open) => setPending(open ? "off" : null)}
        title={`Switch off ${camera.code}?`}
        description="Its pictures are refused and it is left out of the silent-camera check. Its findings and pictures stay."
        confirmLabel="Switch off"
        destructive
        pending={mutation.isPending}
        onConfirm={() => turn(false)}
      />
      <ConfirmDialog
        open={pending === "on"}
        onOpenChange={(open) => setPending(open ? "on" : null)}
        title={`Switch on ${camera.code}?`}
        description="Its pictures are checked against the planogram again."
        confirmLabel="Switch on"
        pending={mutation.isPending}
        onConfirm={() => turn(true)}
      />
    </>
  );
}

function CameraAlerts({ camera }: { camera: ShelfCameraDto }) {
  if (!camera.isActive)
    return (
      <Alert tone="info" title="Switched off">
        Its pictures are refused until it is switched on again.
      </Alert>
    );
  if (!camera.inPilot)
    return (
      <Alert tone="warning" title="Outside the pilot store">
        Its branch is no longer the pilot store, so its pictures are refused.
      </Alert>
    );
  if (camera.silent)
    return (
      <Alert tone="destructive" title="No recent picture">
        The camera system has sent nothing for longer than the silent limit on the rules page. Check
        the camera and its connection.
      </Alert>
    );
  return null;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function CameraDetails({ camera }: { camera: ShelfCameraDto }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Setup</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Camera system">{camera.vendor}</Detail>
          <Detail label="Fixture">
            {camera.fixture.code} · {camera.fixture.name}
          </Detail>
          <Detail label="In view">{baysText(camera.bays)}</Detail>
          <Detail label="Registered">{formatDateTime(camera.createdAt)}</Detail>
          <Detail label="Note">{camera.note ?? "None"}</Detail>
        </dl>
      </CardContent>
    </Card>
  );
}
