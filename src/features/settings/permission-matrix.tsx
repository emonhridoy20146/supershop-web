"use client";

import {
  PERMISSION_GROUPS,
  permissionInfo,
  type Audience,
  type Permission,
  type PermissionDefinition,
} from "@supershop/shared";
import { ChevronDown, Search, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { togglePermissions } from "./permission-matrix-logic";

function labelsOf(permissions: readonly Permission[]): string {
  const labels = permissions.map((permission) => `“${permissionInfo(permission).label}”`);
  return labels.length <= 3
    ? labels.join(", ")
    : `${labels.slice(0, 3).join(", ")} and ${labels.length - 3} more`;
}

/**
 * The role permission matrix (AUTH-07): every permission of the role's audience, grouped by
 * module. Ticking adds what a permission needs; unticking drops what depends on it. Sensitive
 * permissions are marked; differences from a system role's defaults are shown.
 */
export function PermissionMatrix({
  audience,
  value,
  onChange,
  defaults,
  grantable,
  disabled = false,
}: {
  audience: Audience;
  value: ReadonlySet<Permission>;
  onChange: (next: ReadonlySet<Permission>) => void;
  /** Seeded defaults of a system role; differences are flagged. */
  defaults?: ReadonlySet<string> | null;
  /** Permissions the person editing holds; they cannot grant or remove others. */
  grantable: ReadonlySet<string>;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const term = search.trim().toLowerCase();

  const groups = useMemo(
    () =>
      PERMISSION_GROUPS.filter((group) => group.audience === audience)
        .map((group) => {
          const all = group.permissions as readonly PermissionDefinition[];
          return {
            key: group.key as string,
            label: group.label as string,
            all: all.map((definition) => definition.key as Permission),
            shown: all.filter(
              (definition) =>
                (!onlySelected || value.has(definition.key as Permission)) &&
                (term === "" ||
                  definition.label.toLowerCase().includes(term) ||
                  definition.key.includes(term) ||
                  group.label.toLowerCase().includes(term)),
            ),
          };
        })
        .filter((group) => group.shown.length > 0),
    [audience, onlySelected, term, value],
  );

  const toggle = (permissions: readonly Permission[], checked: boolean) => {
    const allowed = permissions.filter((permission) => grantable.has(permission));
    if (allowed.length === 0) return;
    const result = togglePermissions(value, allowed, checked);
    onChange(result.next);
    if (result.alsoChanged.length > 0) {
      toast.info(
        checked
          ? `Also ticked ${labelsOf(result.alsoChanged)}, which this needs.`
          : `Also unticked ${labelsOf(result.alsoChanged)}, which cannot work without it.`,
      );
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-auto">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search permissions"
            aria-label="Search permissions"
            className="pl-9"
          />
        </div>
        <Button
          variant={onlySelected ? "secondary" : "outline"}
          aria-pressed={onlySelected}
          onClick={() => setOnlySelected((current) => !current)}
        >
          Only ticked
        </Button>
        <Button
          variant="ghost"
          onClick={() =>
            setOpened(
              opened.size >= groups.length ? new Set() : new Set(groups.map((group) => group.key)),
            )
          }
        >
          {opened.size >= groups.length ? "Collapse all" : "Expand all"}
        </Button>
        <span className="ml-auto text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {value.size} ticked
        </span>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-lg border">
          <EmptyState
            icon={Search}
            title="No permissions match"
            description="Try another word, or show all permissions."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setOnlySelected(false);
                }}
              >
                Show all
              </Button>
            }
          />
        </div>
      ) : null}

      {groups.map((group) => {
        const held = group.all.filter((permission) => value.has(permission)).length;
        const open = term !== "" || onlySelected || opened.has(group.key);
        const allTicked = held === group.all.length;
        const panelId = `permissions-${group.key}`;
        return (
          <section key={group.key} className="rounded-lg border bg-card">
            <div className="flex items-center gap-3 px-3 py-2 sm:px-4">
              <Checkbox
                aria-label={`All permissions in ${group.label}`}
                checked={allTicked ? true : held > 0 ? "indeterminate" : false}
                disabled={disabled}
                onCheckedChange={(next) => toggle(group.all, next === true)}
              />
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() =>
                  setOpened((current) => {
                    const next = new Set(current);
                    if (next.has(group.key)) next.delete(group.key);
                    else next.add(group.key);
                    return next;
                  })
                }
                className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 text-left sm:min-h-9"
              >
                <h3 className="truncate text-sm font-semibold">{group.label}</h3>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  {held} of {group.all.length}
                  <ChevronDown
                    className={cn("size-4 transition-transform duration-150", open && "rotate-180")}
                    aria-hidden
                  />
                </span>
              </button>
            </div>
            {open ? (
              <ul id={panelId} className="divide-y border-t">
                {group.shown.map((definition) => {
                  const key = definition.key as Permission;
                  const info = permissionInfo(key);
                  const checked = value.has(key);
                  const inputId = `permission-${key}`;
                  const locked = disabled || !grantable.has(key);
                  const wasDefault = defaults ? defaults.has(key) : null;
                  return (
                    <li key={key}>
                      <label
                        htmlFor={inputId}
                        className={cn(
                          "flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5 transition-colors duration-150 hover:bg-muted/50 sm:px-4",
                          locked && "cursor-not-allowed hover:bg-transparent",
                        )}
                      >
                        <Checkbox
                          id={inputId}
                          checked={checked}
                          disabled={locked}
                          onCheckedChange={(next) => toggle([key], next === true)}
                          className="mt-0.5"
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className={cn("text-sm", locked && "text-muted-foreground")}>
                            {info.label}
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-mono">{key}</span>
                            {info.requires.length > 0 ? (
                              <span>
                                needs{" "}
                                {info.requires
                                  .map((required) => permissionInfo(required).label.toLowerCase())
                                  .join(", ")}
                              </span>
                            ) : null}
                            {!disabled && !grantable.has(key) ? (
                              <span>you do not hold this, so you cannot change it</span>
                            ) : null}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          {info.sensitive ? (
                            <Badge tone="warning">
                              <ShieldAlert aria-hidden />
                              Sensitive
                            </Badge>
                          ) : null}
                          {wasDefault !== null && wasDefault !== checked ? (
                            <Badge tone="info">
                              {checked ? "Added to default" : "Removed from default"}
                            </Badge>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
