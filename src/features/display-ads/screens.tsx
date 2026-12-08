"use client";

import { uuidv7, type SignageOrientation, type SignageScreenDto } from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BarChart3, ListVideo, Plus, Tv } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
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
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf, isStale } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { DISPLAY_ADS, DISPLAY_PLAYS, displayAdKeys } from "./playlists";
import {
  createScreenBody,
  emptyScreen,
  formOfScreen,
  ORIENTATION_OPTIONS,
  patchScreenBody,
  placeText,
  SCREEN_STATE_LABELS,
  SCREEN_STATE_TONES,
  screenHref,
  screenProblems,
  screenState,
  seenText,
  type ScreenForm,
  type ScreenProblems,
} from "./screens-model";

/** ADS-01 (D-223): the in-store screens on the shop floor and whether each is playing. */

export function ScreenStateBadge({
  screen,
}: {
  screen: Pick<SignageScreenDto, "isActive" | "silent" | "lastSeenAt">;
}) {
  const state = screenState(screen);
  return <Badge tone={SCREEN_STATE_TONES[state]}>{SCREEN_STATE_LABELS[state]}</Badge>;
}

const columns: ColumnDef<SignageScreenDto>[] = [
  {
    id: "name",
    header: "Screen",
    cell: ({ row }) => (
      <span className="flex min-w-40 flex-col">
        <Link
          href={screenHref(row.original.id)}
          className="font-medium underline-offset-4 hover:underline"
        >
          {row.original.name}
        </Link>
        <span className="text-sm text-muted-foreground">{placeText(row.original)}</span>
      </span>
    ),
    meta: { label: "Screen", sortField: "name", csv: (screen) => screen.name },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", csv: (screen) => screen.branch.name },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) => <ScreenStateBadge screen={row.original} />,
    meta: { label: "State", csv: (screen) => SCREEN_STATE_LABELS[screenState(screen)] },
  },
  {
    id: "lastSeenAt",
    header: "Last fetched its schedule",
    cell: ({ row }) => <span className="text-sm">{seenText(row.original.lastSeenAt)}</span>,
    meta: {
      label: "Last fetched its schedule",
      sortField: "lastSeenAt",
      csv: (screen) => screen.lastSeenAt ?? "",
    },
  },
  {
    id: "lastPlayAt",
    header: "Last play",
    cell: ({ row }) => <span className="text-sm">{seenText(row.original.lastPlayAt)}</span>,
    meta: { label: "Last play", lowPriority: true, csv: (screen) => screen.lastPlayAt ?? "" },
  },
];

export function SignageScreens() {
  const router = useRouter();
  const { me } = useSession();
  const [adding, setAdding] = useState(false);
  const screen = useListScreen<SignageScreenDto>({
    screen: "marketing.screens",
    path: "/signage-screens",
    queryKey: (query) => displayAdKeys.screens(query),
    sort: "name",
    filters: { branchId: "", isActive: "" },
  });
  const { state, update } = screen;
  const add = (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      Register a screen
    </Button>
  );
  return (
    <>
      <PageHeader
        title="In-store screens"
        description="Screens on the shop floor that play the in-store screen playlists. Each one's player fetches its schedule and reports every showing; a screen that stops fetching is flagged as silent and its branch's managers are told."
        primaryAction={add}
        actions={[
          { label: "Playlists", icon: ListVideo, onSelect: () => router.push(DISPLAY_ADS) },
          {
            label: "Proof of play by screen",
            icon: BarChart3,
            onSelect: () => router.push(`${DISPLAY_PLAYS}?groupBy=screen&surface=in_store_screen`),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(screenHref(entry.id))}
        caption="In-store screens"
        exportName="in-store-screens"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "isActive",
                label: "In use",
                value: state.filters.isActive ?? "",
                options: [
                  { value: "true", label: "In use" },
                  { value: "false", label: "Switched off" },
                  { value: "", label: "In use and switched off" },
                ],
                onChange: (isActive) => update({ isActive }),
              },
              {
                key: "branchId",
                label: "Branch",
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
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{entry.name}</span>
              <ScreenStateBadge screen={entry} />
            </div>
            <span className="text-sm text-muted-foreground">
              {entry.branch.name} · {placeText(entry)}
            </span>
            <span className="text-sm text-muted-foreground">
              Last fetched its schedule: {seenText(entry.lastSeenAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Tv}
            title={screen.filtered ? "No screens match" : "No in-store screens yet"}
            description={
              screen.filtered
                ? "Try another branch, or show switched-off screens too."
                : "Register each screen on the shop floor, then give its player an API key with the right to play screens."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      {adding ? (
        <ScreenDialog
          screen={null}
          onClose={() => setAdding(false)}
          onSaved={(saved) => router.push(screenHref(saved.id))}
        />
      ) : null}
    </>
  );
}

function saveError(error: unknown): string {
  return isStale(error)
    ? "Someone changed this screen meanwhile. Close this and open it again to see their changes."
    : errorMessage(error);
}

/** Registers a screen at one of the person's branches, or changes one. */
export function ScreenDialog({
  screen,
  onClose,
  onSaved,
}: {
  screen: SignageScreenDto | null;
  onClose: () => void;
  onSaved?: (screen: SignageScreenDto) => void;
}) {
  const { me, activeBranch } = useSession();
  const queryClient = useQueryClient();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ScreenForm>(() =>
    screen ? formOfScreen(screen) : emptyScreen(activeBranch?.id ?? ""),
  );
  const [tried, setTried] = useState(false);
  const [apiProblems, setApiProblems] = useState<ScreenProblems>({});
  const problems: ScreenProblems = { ...apiProblems, ...screenProblems(form) };
  const shown = (key: keyof ScreenForm) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<ScreenForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setApiProblems({});
  };
  const save = useMutation({
    mutationFn: (body: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[body.method]<SignageScreenDto>(body.path, body.body),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: displayAdKeys.all });
      toast.success(screen ? `${saved.name} saved` : `${saved.name} registered`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => setApiProblems(fieldErrorsOf(error)),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(screenProblems(form)).length > 0) return;
    if (!screen) {
      save.mutate({ method: "post", path: "/signage-screens", body: createScreenBody(form, id) });
      return;
    }
    const patch = patchScreenBody(form, screen);
    if (patch === null) {
      onClose();
      return;
    }
    save.mutate({ method: "patch", path: `/signage-screens/${screen.id}`, body: patch });
  };
  const submitLabel = screen ? "Save the screen" : "Register the screen";
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {screen ? `Change ${screen.name}` : "Register an in-store screen"}
            </DialogTitle>
            <DialogDescription>
              The screen plays the in-store screen playlists scheduled at its branch.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="screen-branch" label="Branch" required error={shown("branchId")}>
              {screen ? (
                <p id="screen-branch" className="text-sm">
                  {screen.branch.name}
                </p>
              ) : (
                <SelectControl
                  id="screen-branch"
                  value={form.branchId}
                  onChange={(branchId) => set({ branchId })}
                  options={me.branches.map((branch) => ({ value: branch.id, label: branch.name }))}
                  placeholder="Choose the branch"
                  invalid={Boolean(shown("branchId"))}
                />
              )}
            </Field>
            <Field id="screen-name" label="Name" required error={shown("name")}>
              <Input
                {...describedBy("screen-name", shown("name"))}
                value={form.name}
                maxLength={120}
                placeholder="e.g. Entrance screen"
                autoComplete="off"
                onChange={(event) => set({ name: event.target.value })}
              />
            </Field>
            <Field
              id="screen-location"
              label="Where it hangs"
              hint="For the staff who look after it."
              error={shown("location")}
            >
              <Input
                {...describedBy("screen-location", shown("location"))}
                value={form.location}
                maxLength={120}
                placeholder="e.g. Rice aisle end cap"
                autoComplete="off"
                onChange={(event) => set({ location: event.target.value })}
              />
            </Field>
            <Field id="screen-orientation" label="Orientation" required>
              <SelectControl
                id="screen-orientation"
                value={form.orientation}
                onChange={(orientation) => set({ orientation: orientation as SignageOrientation })}
                options={ORIENTATION_OPTIONS}
                placeholder="Choose"
              />
            </Field>
            <div className="sm:col-span-2">
              <SwitchRow
                id="screen-active"
                label="In use"
                description="A switched-off screen gets no schedule and is never flagged as silent."
                checked={form.isActive}
                onCheckedChange={(isActive) => set({ isActive })}
              />
            </div>
          </div>
          <FormError
            message={
              save.isError && Object.keys(fieldErrorsOf(save.error)).length === 0
                ? saveError(save.error)
                : null
            }
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
