"use client";

import {
  paisa,
  SHELF_FINDING_KIND_LABELS,
  SHELF_FINDING_KINDS,
  SHELF_FINDING_STATUS_LABELS,
  SHELF_FINDING_STATUSES,
  type ShelfFindingDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, ScanEye } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { cameraKeys, useCameraMutation } from "./api";
import { findingText, refillText, slotText, STATUS_TONES, URGENT_KINDS } from "./model";

export function FindingKindBadge({ finding }: { finding: Pick<ShelfFindingDto, "kind"> }) {
  return (
    <Badge tone={URGENT_KINDS.has(finding.kind) ? "destructive" : "warning"}>
      {SHELF_FINDING_KIND_LABELS[finding.kind]}
    </Badge>
  );
}

export function FindingStatusBadge({ finding }: { finding: Pick<ShelfFindingDto, "status"> }) {
  return (
    <Badge tone={STATUS_TONES[finding.status]}>{SHELF_FINDING_STATUS_LABELS[finding.status]}</Badge>
  );
}

/** What the camera saw, with the label and till prices when they differ. */
function FindingWhat({ finding }: { finding: ShelfFindingDto }) {
  const refill = refillText(finding.onHandMilli);
  return (
    <span className="flex flex-col gap-0.5">
      <span>{findingText(finding)}</span>
      {finding.kind === "price_mismatch" &&
      finding.labelPricePaisa !== null &&
      finding.tillPricePaisa !== null ? (
        <span className="text-sm text-muted-foreground">
          Label <Money value={paisa(finding.labelPricePaisa)} />, till{" "}
          <Money value={paisa(finding.tillPricePaisa)} />
        </span>
      ) : null}
      {finding.kind === "gap" && refill ? (
        <span className="text-sm text-muted-foreground">{refill}</span>
      ) : null}
      {finding.note ? <span className="text-sm text-muted-foreground">{finding.note}</span> : null}
    </span>
  );
}

function TaskLink({ finding }: { finding: ShelfFindingDto }) {
  const { can } = useSession();
  if (!finding.taskId) return <span className="text-sm text-muted-foreground">No task</span>;
  if (!can("task.view")) return <span className="text-sm">Floor task open</span>;
  return (
    <Link href={`/tasks/${finding.taskId}`} className="text-sm underline underline-offset-2">
      Floor task
    </Link>
  );
}

const whereText = (finding: ShelfFindingDto) => `${finding.fixture.code} · ${slotText(finding)}`;

function columnsFor(onResolve: ((finding: ShelfFindingDto) => void) | null) {
  const columns: ColumnDef<ShelfFindingDto>[] = [
    {
      id: "position",
      header: "Where",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <Link
            href={`/inventory/planogram/${row.original.fixture.id}`}
            className="font-mono font-medium hover:underline"
          >
            {row.original.fixture.code}
          </Link>
          <span className="text-sm text-muted-foreground">{slotText(row.original)}</span>
        </span>
      ),
      meta: { label: "Where", sortField: "position", csv: whereText },
    },
    {
      id: "kind",
      header: "Finding",
      cell: ({ row }) => <FindingKindBadge finding={row.original} />,
      meta: { label: "Finding", csv: (finding) => SHELF_FINDING_KIND_LABELS[finding.kind] },
    },
    {
      id: "what",
      header: "What the camera saw",
      cell: ({ row }) => <FindingWhat finding={row.original} />,
      meta: { label: "What the camera saw", csv: findingText },
    },
    {
      id: "firstSeenAt",
      header: "First seen",
      cell: ({ row }) => (
        <span className="text-sm">{formatDateTime(row.original.firstSeenAt)}</span>
      ),
      meta: {
        label: "First seen",
        sortField: "firstSeenAt",
        lowPriority: true,
        csv: (finding) => finding.firstSeenAt,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <FindingStatusBadge finding={row.original} />,
      meta: { label: "Status", csv: (finding) => SHELF_FINDING_STATUS_LABELS[finding.status] },
    },
    {
      id: "task",
      header: "Task",
      cell: ({ row }) => <TaskLink finding={row.original} />,
      meta: { label: "Task", lowPriority: true, csv: (finding) => finding.taskId ?? "" },
    },
  ];
  if (!onResolve) return columns;
  return [
    ...columns,
    {
      id: "resolve",
      header: "",
      cell: ({ row }) =>
        row.original.status === "open" ? (
          <Button
            variant="outline"
            size="sm"
            aria-label={`Resolve ${SHELF_FINDING_KIND_LABELS[row.original.kind]} at ${whereText(row.original)}`}
            onClick={(event) => {
              event.stopPropagation();
              onResolve(row.original);
            }}
          >
            Resolve
          </Button>
        ) : null,
      meta: { label: "Resolve" },
    } satisfies ColumnDef<ShelfFindingDto>,
  ];
}

/**
 * INT-17 (D-218): findings against the planogram, open first. Floor staff fix them (or dismiss a
 * wrong one with a reason); a later picture that shows the slot right clears them by itself.
 */
export function FindingsTable({
  screen,
  cameraId,
  exportName,
}: {
  screen: string;
  cameraId?: string;
  exportName: string;
}) {
  const { can } = useSession();
  const [resolving, setResolving] = useState<ShelfFindingDto | null>(null);
  const list = useListScreen<ShelfFindingDto>({
    screen,
    path: "/shelf-cameras/findings",
    queryKey: (query) => [...cameraKeys.findings, query],
    sort: "-firstSeenAt",
    sortFields: ["firstSeenAt", "lastSeenAt", "position"],
    filters: { status: "open", kind: "" },
    fixedQuery: cameraId ? { cameraId } : undefined,
  });
  const { state, update } = list;
  return (
    <>
      <DataTable
        {...list.tableProps}
        columns={columnsFor(can("shelf_camera.resolve") ? setResolving : null)}
        getRowId={(finding) => finding.id}
        caption="Shelf findings"
        exportName={exportName}
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "open",
                options: SHELF_FINDING_STATUSES.map((value) => ({
                  value,
                  label: SHELF_FINDING_STATUS_LABELS[value],
                })),
                onChange: (status) => update({ status }),
              },
              {
                key: "kind",
                label: "Finding",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Any finding" },
                  ...SHELF_FINDING_KINDS.map((value) => ({
                    value,
                    label: SHELF_FINDING_KIND_LABELS[value],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
            ]}
            activeCount={list.activeCount}
            onClear={list.clearFilters}
            extra={list.savedViews}
          />
        }
        renderCard={(finding) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{whereText(finding)}</span>
              <FindingStatusBadge finding={finding} />
            </div>
            <FindingKindBadge finding={finding} />
            <FindingWhat finding={finding} />
            <div className="flex items-center justify-between gap-2">
              <TaskLink finding={finding} />
              {finding.status === "open" && can("shelf_camera.resolve") ? (
                <Button variant="outline" size="sm" onClick={() => setResolving(finding)}>
                  Resolve
                </Button>
              ) : null}
            </div>
          </div>
        )}
        empty={
          <EmptyState
            icon={list.filtered ? ScanEye : CheckCircle2}
            title={list.filtered ? "No findings match" : "Nothing open on the shelves"}
            description={
              list.filtered
                ? "Try another status or finding, or clear the filters."
                : "Every slot the cameras checked holds its planned item, with a label at the till's price."
            }
          />
        }
      />
      {resolving ? <ResolveDialog finding={resolving} onClose={() => setResolving(null)} /> : null}
    </>
  );
}

const OUTCOMES = [
  { value: "fixed", label: "Fixed: the shelf is right now" },
  { value: "dismissed", label: "Dismissed: the camera was wrong" },
];

function ResolveDialog({ finding, onClose }: { finding: ShelfFindingDto; onClose: () => void }) {
  const save = useCameraMutation<ShelfFindingDto>();
  const [status, setStatus] = useState<"fixed" | "dismissed">("fixed");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const noteProblem =
    status === "dismissed" && note.trim() === "" ? "Say why the finding is wrong" : undefined;
  const shownNote = tried ? noteProblem : undefined;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setFailure(null);
    if (noteProblem) return;
    save.mutate(
      {
        method: "post",
        path: `/shelf-cameras/findings/${finding.id}/resolve`,
        body: { status, note: note.trim() === "" ? null : note.trim() },
      },
      {
        onSuccess: () => {
          toast.success(status === "fixed" ? "Marked fixed" : "Finding dismissed");
          onClose();
        },
        onError: (error) => setFailure(errorMessage(error)),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Resolve: {SHELF_FINDING_KIND_LABELS[finding.kind]}</DialogTitle>
            <DialogDescription>
              {whereText(finding)}. {findingText(finding)}.
            </DialogDescription>
          </DialogHeader>
          <Field id="finding-outcome" label="Outcome" required>
            <SelectControl
              id="finding-outcome"
              value={status}
              onChange={(value) => setStatus(value === "dismissed" ? "dismissed" : "fixed")}
              options={OUTCOMES}
              placeholder="Choose"
            />
          </Field>
          <Field
            id="finding-note"
            label="Note"
            required={status === "dismissed"}
            hint={status === "dismissed" ? "Why the camera was wrong." : "Optional."}
            error={shownNote}
          >
            <Textarea
              {...describedBy("finding-note", shownNote)}
              value={note}
              rows={2}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <FormError message={tried ? failure : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Resolve"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
