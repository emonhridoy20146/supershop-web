import type {
  BackupRunDto,
  BackupStatus,
  HealthArea,
  HealthLevel,
  HealthProblemDto,
  TerminalHealthState,
} from "@supershop/shared";

type Tone = "success" | "warning" | "destructive" | "neutral";

/** ADM-05: the page's overall state in words, with the badge tone (never colour alone). */
export const HEALTH_LEVEL_TEXT: Readonly<Record<HealthLevel, { label: string; tone: Tone }>> = {
  ok: { label: "All working", tone: "success" },
  warning: { label: "Needs attention", tone: "warning" },
  critical: { label: "Critical", tone: "destructive" },
};

export const HEALTH_AREA_LABELS: Readonly<Record<HealthArea, string>> = {
  api: "API",
  database: "Database",
  worker: "Background jobs",
  backup: "Backups",
  terminals: "Terminals",
};

export const TERMINAL_STATE_TEXT: Readonly<
  Record<TerminalHealthState, { label: string; tone: Tone }>
> = {
  online: { label: "Online", tone: "success" },
  offline: { label: "Offline", tone: "warning" },
  never: { label: "Never connected", tone: "neutral" },
};

export const BACKUP_STATUS_TEXT: Readonly<Record<BackupStatus, { label: string; tone: Tone }>> = {
  succeeded: { label: "Succeeded", tone: "success" },
  failed: { label: "Failed", tone: "destructive" },
};

/** Worse levels come later. */
const LEVEL_ORDER: readonly HealthLevel[] = ["ok", "warning", "critical"];

/** The worst level among an area's problems ("ok" when it has none). */
export function areaLevel(problems: readonly HealthProblemDto[], area: HealthArea): HealthLevel {
  return problems
    .filter((problem) => problem.area === area)
    .reduce<HealthLevel>(
      (worst, problem) =>
        LEVEL_ORDER.indexOf(problem.level) > LEVEL_ORDER.indexOf(worst) ? problem.level : worst,
      "ok",
    );
}

const BYTES_PER_UNIT = 1024;
const BYTE_UNITS = ["bytes", "KB", "MB", "GB", "TB"] as const;
/** One decimal below ten of a unit ("1.5 GB"), none above ("312 MB"). */
const DECIMALS_BELOW = 10;

/** "312 MB", "1.5 GB", "800 bytes". */
export function formatBytes(bytes: number): string {
  const exponent = Math.min(
    bytes > 0 ? Math.floor(Math.log(bytes) / Math.log(BYTES_PER_UNIT)) : 0,
    BYTE_UNITS.length - 1,
  );
  const value = bytes / BYTES_PER_UNIT ** exponent;
  const unit = BYTE_UNITS[exponent] ?? "bytes";
  if (exponent === 0) return `${bytes.toLocaleString("en-US")} ${bytes === 1 ? "byte" : unit}`;
  return `${value < DECIMALS_BELOW ? value.toFixed(1) : Math.round(value).toLocaleString("en-US")} ${unit}`;
}

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86_400;

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** "3 days 4 hours", "5 hours 12 minutes", "12 minutes", "under a minute". */
export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / SECONDS_PER_DAY);
  const hours = Math.floor((seconds % SECONDS_PER_DAY) / SECONDS_PER_HOUR);
  const minutes = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  if (days > 0)
    return hours > 0 ? `${plural(days, "day")} ${plural(hours, "hour")}` : plural(days, "day");
  if (hours > 0) {
    return minutes > 0
      ? `${plural(hours, "hour")} ${plural(minutes, "minute")}`
      : plural(hours, "hour");
  }
  return minutes > 0 ? plural(minutes, "minute") : "under a minute";
}

/** How long a backup run took: "4 min 12 s", "38 s". */
export function runTook(run: Pick<BackupRunDto, "startedAt" | "finishedAt">): string {
  const seconds = Math.max(
    0,
    Math.round(
      (new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()) / MS_PER_SECOND,
    ),
  );
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = seconds % SECONDS_PER_MINUTE;
  if (minutes === 0) return `${rest} s`;
  return rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/** "12 ms" round trip; a slow one reads as such (the page shows the number either way). */
export function latencyText(ms: number): string {
  return `${Math.round(ms).toLocaleString("en-US")} ms`;
}
