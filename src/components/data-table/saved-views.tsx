"use client";

import type { VisibilityState } from "@tanstack/react-table";
import { Bookmark, Trash2 } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Field } from "@/components/form/field";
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

export interface SavedView {
  readonly id: string;
  readonly name: string;
  readonly query: Readonly<Record<string, string | number>>;
  readonly hiddenColumns: VisibilityState;
}

const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; views: SavedView[] }>();

function storageKey(userId: string, screen: string): string {
  return `supershop.views.${userId}.${screen}`;
}

function load(key: string): SavedView[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = null;
  }
  const cached = cache.get(key);
  if (cached && cached.raw === raw) return cached.views;
  let views: SavedView[] = [];
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    views = Array.isArray(parsed) ? (parsed as SavedView[]) : [];
  } catch {
    views = [];
  }
  cache.set(key, { raw, views });
  return views;
}

function save(key: string, views: SavedView[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(views));
  } catch {
    toast.error("This browser cannot store saved views");
  }
  for (const listener of listeners) listener();
}

/**
 * Saved views of a list: filters, sort and visible columns under a name (05 §6a). Kept per user
 * in this browser; views shared with colleagues need the `saved_views` API (see PROGRESS.md).
 */
export function useSavedViews(userId: string, screen: string) {
  const key = storageKey(userId, screen);
  const views = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => load(key),
    () => [],
  );
  const add = useCallback(
    (view: Omit<SavedView, "id">) =>
      save(key, [
        ...load(key).filter((item) => item.name !== view.name),
        { ...view, id: crypto.randomUUID() },
      ]),
    [key],
  );
  const remove = useCallback(
    (id: string) =>
      save(
        key,
        load(key).filter((item) => item.id !== id),
      ),
    [key],
  );
  return { views, add, remove };
}

export function SavedViewsMenu({
  userId,
  screen,
  current,
  onApply,
}: {
  userId: string;
  screen: string;
  current: {
    query: Readonly<Record<string, string | number | undefined>>;
    hiddenColumns: VisibilityState;
  };
  onApply: (view: SavedView) => void;
}) {
  const { views, add, remove } = useSavedViews(userId, screen);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            <Bookmark aria-hidden />
            Views
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>Saved views</DropdownMenuLabel>
          {views.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No saved views yet.</p>
          ) : null}
          {views.map((view) => (
            <div key={view.id} className="flex items-center gap-1">
              <DropdownMenuItem className="flex-1" onSelect={() => onApply(view)}>
                {view.name}
              </DropdownMenuItem>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete view ${view.name}`}
                onClick={() => remove(view.id)}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setNaming(true)}>Save current view…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const trimmed = name.trim();
              if (!trimmed) return;
              const query = Object.fromEntries(
                Object.entries(current.query).filter(
                  ([, value]) => value !== undefined && value !== "",
                ),
              ) as Record<string, string | number>;
              add({ name: trimmed, query, hiddenColumns: current.hiddenColumns });
              toast.success(`Saved view “${trimmed}”`);
              setName("");
              setNaming(false);
            }}
          >
            <DialogHeader>
              <DialogTitle>Save this view</DialogTitle>
              <DialogDescription>
                Keeps the current filters, sort and columns under a name.
              </DialogDescription>
            </DialogHeader>
            <Field id="view-name" label="Name" required>
              <Input
                id="view-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                autoFocus
              />
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setNaming(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim()}>
                Save view
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
