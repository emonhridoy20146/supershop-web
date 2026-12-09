"use client";

import { SESSION_CLIENTS } from "@supershop/shared";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useMySessions } from "@/features/auth/account-api";
import {
  minutesOf,
  rangesText,
  readRanges,
  roleName,
  SESSION_CLIENT_LABELS,
  STAFF_ROLES,
  withClient,
  type IpAllowList,
  type RoleLifetime,
} from "./access-rules-model";
import { SelectControl } from "./form-controls";

const RANGE_ROWS = 5;
/** A new row starts at the privileged roles' default: 4 h idle, 3 days in all. */
const NEW_IDLE_MINUTES = 240;
const NEW_ABSOLUTE_MINUTES = 4320;

/** 06 §12a (D-232): the networks staff may sign in and work from. */
export function IpAllowListEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: IpAllowList;
  onChange: (value: IpAllowList) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState(() => rangesText(value));
  const hintId = `${id}-hint`;
  return (
    <div id={id} className="flex w-full flex-col gap-3">
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Switch
          checked={value.enabled}
          disabled={disabled}
          onCheckedChange={(enabled) => onChange({ ...value, enabled })}
        />
        Only allow these networks
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Addresses and ranges, one per line
        <Textarea
          rows={RANGE_ROWS}
          value={text}
          disabled={disabled}
          aria-describedby={hintId}
          className="font-mono"
          placeholder={"203.0.113.7\n203.0.113.0/24"}
          onChange={(event) => {
            setText(event.target.value);
            onChange({ ...value, ranges: readRanges(event.target.value) });
          }}
        />
      </label>
      <SignInNetwork
        ranges={value.ranges}
        disabled={disabled}
        onAdd={(ip) => {
          const ranges = [...value.ranges, ip];
          setText(ranges.join("\n"));
          onChange({ ...value, ranges });
        }}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        IPv4 or IPv6, with /bits for a range. The network you save from must be on the list, or the
        save is refused so you cannot lock yourself out.
      </p>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm">Applies to</legend>
        {SESSION_CLIENTS.map((client) => (
          <label
            key={client}
            className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
          >
            <Checkbox
              checked={value.clients.includes(client)}
              disabled={disabled}
              onCheckedChange={(next) =>
                onChange({ ...value, clients: withClient(value.clients, client, next === true) })
              }
            />
            {SESSION_CLIENT_LABELS[client]}
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/**
 * The address this sign-in came from (the current session's), so the owner can put their own
 * network on the list before turning it on. Whether a range already covers it is the API's to
 * say when saving (IP_ALLOWLIST_LOCKOUT); here only an exact entry counts as listed.
 */
function SignInNetwork({
  ranges,
  onAdd,
  disabled,
}: {
  ranges: readonly string[];
  onAdd: (ip: string) => void;
  disabled?: boolean;
}) {
  const sessions = useMySessions();
  const ip = sessions.data?.find((session) => session.current)?.ip ?? null;
  if (!ip) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span>
        You signed in from <span className="font-mono">{ip}</span>.
      </span>
      {ranges.includes(ip) ? (
        <span className="text-muted-foreground">It is on the list.</span>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onAdd(ip)}
        >
          <Plus aria-hidden />
          Add it to the list
        </Button>
      )}
    </p>
  );
}

interface LifetimeRow {
  readonly key: number;
  readonly role: RoleLifetime["role"];
  readonly idle: string;
  readonly absolute: string;
}

const rowsOf = (value: readonly RoleLifetime[]): LifetimeRow[] =>
  value.map((row, index) => ({
    key: index,
    role: row.role,
    idle: String(row.idleMinutes),
    absolute: String(row.absoluteMinutes),
  }));

const valueOf = (rows: readonly LifetimeRow[]): RoleLifetime[] =>
  rows.map((row) => ({
    role: row.role,
    idleMinutes: minutesOf(row.idle),
    absoluteMinutes: minutesOf(row.absolute),
  }));

/** 06 §12a (D-232): shorter idle and total session lifetimes for some roles. */
export function RoleLifetimesEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly RoleLifetime[];
  onChange: (value: RoleLifetime[]) => void;
  disabled?: boolean;
}) {
  const [rows, setRows] = useState(() => rowsOf(value));
  const [nextKey, setNextKey] = useState(value.length);
  const update = (next: LifetimeRow[]) => {
    setRows(next);
    onChange(valueOf(next));
  };
  const change = (key: number, patch: Partial<LifetimeRow>) =>
    update(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const unused = STAFF_ROLES.find((role) => !rows.some((row) => row.role === role.key));
  const options = STAFF_ROLES.map((role) => ({ value: role.key, label: role.name }));
  return (
    <div id={id} className="flex w-full flex-col gap-2">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No role: every staff session lasts 12 h idle and 7 days in all.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li
              key={row.key}
              className="grid grid-cols-1 items-end gap-2 rounded-md border p-2 sm:grid-cols-[1fr_9rem_9rem_auto]"
            >
              <label className="flex flex-col gap-1 text-sm">
                Role
                <SelectControl
                  id={`${id}-role-${row.key}`}
                  value={row.role}
                  options={options}
                  placeholder="Choose a role"
                  disabled={disabled}
                  onChange={(role) => {
                    const chosen = STAFF_ROLES.find((entry) => entry.key === role);
                    if (chosen) change(row.key, { role: chosen.key });
                  }}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Idle (minutes)
                <Input
                  inputMode="numeric"
                  value={row.idle}
                  disabled={disabled}
                  onChange={(event) => change(row.key, { idle: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                In all (minutes)
                <Input
                  inputMode="numeric"
                  value={row.absolute}
                  disabled={disabled}
                  onChange={(event) => change(row.key, { absolute: event.target.value })}
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${roleName(row.role)}`}
                disabled={disabled}
                onClick={() => update(rows.filter((entry) => entry.key !== row.key))}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        disabled={disabled || unused === undefined}
        onClick={() => {
          if (!unused) return;
          update([
            ...rows,
            {
              key: nextKey,
              role: unused.key,
              idle: String(NEW_IDLE_MINUTES),
              absolute: String(NEW_ABSOLUTE_MINUTES),
            },
          ]);
          setNextKey(nextKey + 1);
        }}
      >
        <Plus aria-hidden />
        Add a role
      </Button>
    </div>
  );
}
