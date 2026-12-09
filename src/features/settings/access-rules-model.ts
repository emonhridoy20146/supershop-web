import {
  SESSION_CLIENTS,
  SYSTEM_ROLE_DEFINITIONS,
  type Role,
  type SessionClient,
} from "@supershop/shared";

/** 06 §12a (D-232) setting `security.backOfficeIpAllowList`. */
export interface IpAllowList {
  readonly enabled: boolean;
  readonly ranges: readonly string[];
  readonly clients: readonly SessionClient[];
}

/** 06 §12a (D-232) setting `security.roleSessionLifetimes`, one row per role. */
export interface RoleLifetime {
  readonly role: Role;
  readonly idleMinutes: number;
  readonly absoluteMinutes: number;
}

/** Staff roles a lifetime can be set for, in the catalogue's order. */
export const STAFF_ROLES = SYSTEM_ROLE_DEFINITIONS.filter((role) => role.audience === "staff");

const ROLE_NAMES: ReadonlyMap<string, string> = new Map(
  SYSTEM_ROLE_DEFINITIONS.map((role) => [role.key, role.name]),
);

export const roleName = (role: Role): string => ROLE_NAMES.get(role) ?? role;

export const SESSION_CLIENT_LABELS: Readonly<Record<SessionClient, string>> = {
  web: "Browser back office and web POS",
  desktop: "Desktop tills",
  mobile: "Mobile app",
};

export const IP_ALLOWLIST_ERROR =
  "Write each address or range on its own line (e.g. 203.0.113.7 or 203.0.113.0/24, up to 100), add at least one when the list is on, and keep at least one kind of sign-in";

export const ROLE_LIFETIMES_ERROR =
  "Each role once, idle 5–720 minutes and in all 60–10,080 minutes (7 days)";

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/** Ranges one per line, as typed in the box. */
export function rangesText(list: IpAllowList): string {
  return list.ranges.join("\n");
}

/** The box's lines (commas also split), trimmed, blanks left out. */
export function readRanges(text: string): string[] {
  // Splits on a line break or a comma: "10.0.0.1\n10.0.0.2, 10.0.1.0/24" gives three parts; a
  // space alone does not split ("10.0.0.1 10.0.0.2" stays one, and the schema refuses it).
  // https://regex101.com/?regex=%5B%5Cn%2C%5D&testString=10.0.0.1%0A10.0.0.2%2C%2010.0.1.0%2F24
  return text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** Clients in their fixed order, with one switched on or off. */
export function withClient(
  clients: readonly SessionClient[],
  client: SessionClient,
  on: boolean,
): SessionClient[] {
  return SESSION_CLIENTS.filter((each) => (each === client ? on : clients.includes(each)));
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function ipAllowListSummary(list: IpAllowList): string {
  if (!list.enabled) return "Off: staff may sign in from any network";
  const kinds = list.clients.map((client) => SESSION_CLIENT_LABELS[client]).join(", ");
  const count = list.ranges.length;
  const ranges = count === 1 ? "1 address or range" : `${count} addresses or ranges`;
  return `On: ${ranges} · ${kinds}`;
}

/** 240 → "4 h", 4320 → "3 days", 90 → "90 min". */
export function durationText(minutes: number): string {
  if (minutes % MINUTES_PER_DAY === 0) return plural(minutes / MINUTES_PER_DAY, "day");
  if (minutes % MINUTES_PER_HOUR === 0) return `${minutes / MINUTES_PER_HOUR} h`;
  return `${minutes} min`;
}

export function roleLifetimesSummary(rows: readonly RoleLifetime[]): string {
  if (rows.length === 0) return "No role: staff sessions last 12 h idle and 7 days in all";
  return rows
    .map(
      (row) =>
        `${roleName(row.role)}: ${durationText(row.idleMinutes)} idle, ${durationText(row.absoluteMinutes)} in all`,
    )
    .join(" · ");
}

/** A row's minutes as typed; text that is not a whole number reads as NaN, which the schema refuses. */
export function minutesOf(text: string): number {
  const trimmed = text.trim();
  // Digits only: "240" matches; "4h", "1.5" and "" do not.
  // https://regex101.com/?regex=%5E%5Cd%2B%24&testString=240
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}
