"use client";

import {
  SHELF_FINDING_KIND_LABELS,
  SHELF_FINDING_KINDS,
  type ShelfCameraDto,
  type ShelfCaptureDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Camera, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { cameraKeys, useCameraChoices, useShelfCapture } from "./api";
import { FindingsTable } from "./findings";
import { cameraHref, countsText, imageLink, osaText, PICTURES, pictureHref } from "./model";
import { ShelfCameraNav } from "./nav";

type CameraNames = ReadonlyMap<string, Pick<ShelfCameraDto, "code" | "name">>;

const slotsText = (capture: ShelfCaptureDto) =>
  `${capture.checkedSlots} of ${capture.plannedSlots} checked, ${capture.onShelfSlots} on shelf`;

function columnsFor(names: CameraNames): ColumnDef<ShelfCaptureDto>[] {
  const cameraText = (capture: ShelfCaptureDto) => names.get(capture.cameraId)?.code ?? "—";
  return [
    {
      id: "capturedAt",
      header: "Taken",
      cell: ({ row }) => formatDateTime(row.original.capturedAt),
      meta: { label: "Taken", sortField: "capturedAt", csv: (capture) => capture.capturedAt },
    },
    {
      id: "camera",
      header: "Camera",
      cell: ({ row }) => <span className="font-mono">{cameraText(row.original)}</span>,
      meta: { label: "Camera", csv: cameraText },
    },
    {
      id: "osa",
      header: "On shelf",
      cell: ({ row }) => osaText(row.original.osaBp),
      meta: { label: "On shelf", align: "right", csv: (capture) => osaText(capture.osaBp) },
    },
    {
      id: "slots",
      header: "Slots",
      cell: ({ row }) => <span className="text-sm">{slotsText(row.original)}</span>,
      meta: { label: "Slots", lowPriority: true, csv: slotsText },
    },
    {
      id: "found",
      header: "Found",
      cell: ({ row }) => <span className="text-sm">{countsText(row.original.findings)}</span>,
      meta: { label: "Found", csv: (capture) => countsText(capture.findings) },
    },
    {
      id: "changes",
      header: "New / cleared",
      cell: ({ row }) => `${row.original.newFindings} / ${row.original.clearedFindings}`,
      meta: {
        label: "New / cleared",
        lowPriority: true,
        csv: (capture) => `${capture.newFindings} / ${capture.clearedFindings}`,
      },
    },
  ];
}

/** INT-17 (D-218): every picture a camera system sent, newest first. */
export function CapturesTable({
  screen,
  cameraId,
  exportName,
}: {
  screen: string;
  cameraId?: string;
  exportName: string;
}) {
  const router = useRouter();
  const cameras = useCameraChoices();
  const names: CameraNames = new Map((cameras.data ?? []).map((camera) => [camera.id, camera]));
  const list = useListScreen<ShelfCaptureDto>({
    screen,
    path: "/shelf-cameras/captures",
    queryKey: (query) => [...cameraKeys.captures, query],
    sort: "-capturedAt",
    sortFields: ["capturedAt"],
    fixedQuery: cameraId ? { cameraId } : undefined,
  });
  return (
    <DataTable
      {...list.tableProps}
      columns={columnsFor(names)}
      getRowId={(capture) => capture.id}
      onOpen={(capture) => router.push(pictureHref(capture.id))}
      caption="Shelf pictures"
      exportName={exportName}
      renderCard={(capture) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">{formatDateTime(capture.capturedAt)}</span>
            <span className="text-sm">{osaText(capture.osaBp)} on shelf</span>
          </div>
          <span className="text-sm text-muted-foreground">
            {names.get(capture.cameraId)?.code ?? "Camera"} · {slotsText(capture)}
          </span>
          <span className="text-sm">{countsText(capture.findings)}</span>
        </div>
      )}
      empty={
        <EmptyState
          icon={Camera}
          title="No pictures yet"
          description="The camera system sends each picture it reads with a key that has the shelf camera report right."
        />
      }
    />
  );
}

export function PicturesScreen() {
  return (
    <>
      <PageHeader
        title="Shelf pictures"
        description="Each picture is checked slot by slot against the planogram, the till's price and stock. Slots read with too little confidence are not judged."
      />
      <ShelfCameraNav />
      <CapturesTable screen="inventory.shelf-pictures" exportName="shelf-pictures" />
    </>
  );
}

const CRUMB = { label: "Shelf pictures", href: PICTURES };

export function PicturePage({ id }: { id: string }) {
  const query = useShelfCapture(id);
  const cameras = useCameraChoices();
  if (!query.data)
    return (
      <>
        <PageHeader title="Shelf picture" breadcrumbs={[CRUMB]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const capture = query.data;
  const camera = (cameras.data ?? []).find((choice) => choice.id === capture.cameraId) ?? null;
  return <PictureDocument capture={capture} camera={camera} />;
}

function PictureDocument({
  capture,
  camera,
}: {
  capture: ShelfCaptureDto;
  camera: ShelfCameraDto | null;
}) {
  const { can } = useSession();
  const picture = imageLink(capture.imageRef);
  const taken = formatDateTime(capture.capturedAt);
  return (
    <DocumentPage
      title={`Picture of ${taken}`}
      breadcrumbs={[CRUMB, { label: taken }]}
      facts={[
        {
          label: "Camera",
          value: camera ? (
            <Link href={cameraHref(camera.id)} className="hover:underline">
              {camera.code} · {camera.name}
            </Link>
          ) : (
            "—"
          ),
        },
        { label: "On shelf", value: osaText(capture.osaBp) },
        { label: "Slots", value: slotsText(capture) },
        { label: "Received", value: formatDateTime(capture.receivedAt) },
      ]}
      tabs={[
        {
          value: "found",
          label: "What it found",
          content: (
            <Card>
              <CardHeader>
                <CardTitle>Against the planogram</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <dl className="grid gap-3 sm:grid-cols-2">
                  {SHELF_FINDING_KINDS.map((kind) => (
                    <div
                      key={kind}
                      className="flex items-center justify-between gap-2 border-b pb-2"
                    >
                      <dt className="text-sm text-muted-foreground">
                        {SHELF_FINDING_KIND_LABELS[kind]}
                      </dt>
                      <dd className="font-medium tabular-nums">{capture.findings[kind]}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-sm">
                  {capture.newFindings} new finding{capture.newFindings === 1 ? "" : "s"},{" "}
                  {capture.clearedFindings} cleared by this picture.
                </p>
                <div className="flex flex-wrap gap-4 text-sm">
                  {capture.taskId && can("task.view") ? (
                    <Link
                      href={`/tasks/${capture.taskId}`}
                      className="underline underline-offset-2"
                    >
                      The floor task for the new findings
                    </Link>
                  ) : null}
                  {capture.taskId && !can("task.view") ? (
                    <span>A floor task was opened for the new findings.</span>
                  ) : null}
                  <Link
                    href={`/inventory/planogram/${capture.fixtureId}`}
                    className="underline underline-offset-2"
                  >
                    The fixture&apos;s planogram
                  </Link>
                  {picture ? (
                    <a
                      href={picture}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 underline underline-offset-2"
                    >
                      The picture at the camera system (opens in a new tab)
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  ) : null}
                  {capture.imageRef && !picture ? (
                    <span className="text-muted-foreground">
                      Picture reference: <span className="font-mono">{capture.imageRef}</span>
                    </span>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ),
        },
        {
          value: "findings",
          label: "Camera's findings",
          content: (
            <FindingsTable
              screen="inventory.shelf-picture-findings"
              cameraId={capture.cameraId}
              exportName="shelf-camera-findings"
            />
          ),
        },
      ]}
    />
  );
}
