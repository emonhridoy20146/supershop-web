"use client";

import { uuidv7, type SavedViewDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { VisibilityState } from "@tanstack/react-table";
import { Bookmark, Trash2, Users, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { useDensity, type Density } from "@/lib/preferences";
import { queryKeys } from "@/lib/query";

export interface SavedView {
  readonly id: string;
  readonly name: string;
  readonly query: Readonly<Record<string, string | number>>;
  readonly hiddenColumns: VisibilityState;
  readonly density: Density | null;
  readonly isShared: boolean;
  readonly isMine: boolean;
  readonly ownerName: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads a stored view defensively: the config is free-form JSON written by this app. */
export function toSavedView(dto: SavedViewDto): SavedView {
  const query: Record<string, string | number> = {};
  if (isRecord(dto.config.query))
    for (const [key, value] of Object.entries(dto.config.query))
      if (typeof value === "string" || typeof value === "number") query[key] = value;
  const hiddenColumns: VisibilityState = {};
  if (isRecord(dto.config.hiddenColumns))
    for (const [key, value] of Object.entries(dto.config.hiddenColumns))
      if (typeof value === "boolean") hiddenColumns[key] = value;
  const density = dto.config.density;
  return {
    id: dto.id,
    name: dto.name,
    query,
    hiddenColumns,
    density: density === "compact" || density === "comfortable" ? density : null,
    isShared: dto.isShared,
    isMine: dto.isMine,
    ownerName: dto.owner.name,
  };
}

/**
 * Saved views of a list (05 §6a): filters, sort, visible columns and density under a name,
 * private to their owner or shared with every colleague. Stored by the API (`/saved-views`).
 */
export function useSavedViews(screen: string) {
  const queryClient = useQueryClient();
  const key = queryKeys.savedViews(screen);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: key });
  const list = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await api.get<SavedViewDto[]>("/saved-views", { query: { screen } })).map(toSavedView),
    staleTime: 60_000,
  });
  const create = useMutation({
    mutationFn: (view: {
      id: string;
      name: string;
      isShared: boolean;
      config: Record<string, unknown>;
    }) => api.post<SavedViewDto>("/saved-views", { ...view, screen }),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: ({ id, isShared }: { id: string; isShared: boolean }) =>
      api.patch<SavedViewDto>(`/saved-views/${id}`, { isShared }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete<unknown>(`/saved-views/${id}`),
    onSuccess: invalidate,
  });
  return { list, create, update, remove };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export function SavedViewsMenu({
  screen,
  current,
  onApply,
}: {
  screen: string;
  current: {
    query: Readonly<Record<string, string | number | undefined>>;
    hiddenColumns: VisibilityState;
  };
  onApply: (view: SavedView) => void;
}) {
  const { list, create, update, remove } = useSavedViews(screen);
  const { density, setDensity } = useDensity();
  const [naming, setNaming] = useState(false);
  const [id, setId] = useState(() => uuidv7());
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const views = list.data ?? [];
  const mine = views.filter((view) => view.isMine);
  const others = views.filter((view) => !view.isMine);

  const apply = (view: SavedView) => {
    if (view.density) setDensity(view.density);
    onApply(view);
  };
  const close = (open: boolean) => {
    if (!open) {
      setName("");
      setShared(false);
      setError(null);
      setId(uuidv7());
    }
    setNaming(open);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            <Bookmark aria-hidden />
            Views
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel>My views</DropdownMenuLabel>
          {list.isPending ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">Loading…</p>
          ) : list.isError ? (
            <p className="px-2 py-1.5 text-sm text-destructive-strong" role="alert">
              Saved views could not be loaded.
            </p>
          ) : mine.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No saved views yet.</p>
          ) : null}
          {mine.map((view) => (
            <div key={view.id} className="flex items-center gap-1">
              <DropdownMenuItem className="min-w-0 flex-1" onSelect={() => apply(view)}>
                <span className="truncate">{view.name}</span>
              </DropdownMenuItem>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-pressed={view.isShared}
                aria-label={
                  view.isShared
                    ? `Stop sharing view ${view.name}`
                    : `Share view ${view.name} with everyone`
                }
                title={view.isShared ? "Shared with everyone" : "Only you"}
                className={view.isShared ? "text-primary" : "text-muted-foreground"}
                disabled={update.isPending}
                onClick={() =>
                  update.mutate(
                    { id: view.id, isShared: !view.isShared },
                    {
                      onSuccess: () =>
                        toast.success(
                          view.isShared
                            ? `“${view.name}” is private again`
                            : `“${view.name}” is shared with everyone`,
                        ),
                      onError: (caught) => toast.error(message(caught)),
                    },
                  )
                }
              >
                {view.isShared ? <Users aria-hidden /> : <UserRound aria-hidden />}
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete view ${view.name}`}
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(view.id, {
                    onSuccess: () => toast.success(`Deleted view “${view.name}”`),
                    onError: (caught) => toast.error(message(caught)),
                  })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          {others.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Shared by colleagues</DropdownMenuLabel>
              {others.map((view) => (
                <DropdownMenuItem key={view.id} onSelect={() => apply(view)}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{view.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      by {view.ownerName}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setNaming(true)}>Save current view…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={naming} onOpenChange={close}>
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const trimmed = name.trim();
              if (!trimmed) return;
              setError(null);
              // Paging is not part of a view: it always opens on its first page.
              const query = Object.fromEntries(
                Object.entries(current.query).filter(
                  ([field, value]) => value !== undefined && value !== "" && field !== "page",
                ),
              );
              create.mutate(
                {
                  id,
                  name: trimmed,
                  isShared: shared,
                  config: { query, hiddenColumns: current.hiddenColumns, density },
                },
                {
                  onSuccess: () => {
                    toast.success(`Saved view “${trimmed}”`);
                    close(false);
                  },
                  onError: (caught) => setError(message(caught)),
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Save this view</DialogTitle>
              <DialogDescription>
                Keeps the current filters, sort, columns and density under a name.
              </DialogDescription>
            </DialogHeader>
            <FormError message={error} />
            <Field id="view-name" label="Name" required>
              <Input
                id="view-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                autoFocus
              />
            </Field>
            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <label htmlFor="view-shared" className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Share with everyone</span>
                <span className="text-xs text-muted-foreground">
                  Colleagues see it under “Shared by colleagues”. Only you can change or delete it.
                </span>
              </label>
              <Switch id="view-shared" checked={shared} onCheckedChange={setShared} />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => close(false)} disabled={create.isPending}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!name.trim() || create.isPending}
                aria-busy={create.isPending}
              >
                {create.isPending ? "Saving…" : "Save view"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
