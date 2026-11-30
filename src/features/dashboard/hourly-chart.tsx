"use client";

import { formatBDT, paisa } from "@supershop/shared";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface HourPoint {
  readonly hour: number;
  readonly todayPaisa: number;
  readonly yesterdayPaisa: number;
}

/** "9 am", "12 pm", "6 pm". */
export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "am" : "pm";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${suffix}`;
}

/** The hours worth drawing: from the first to the last hour that sold on either day. */
export function activeHours(points: readonly HourPoint[]): HourPoint[] {
  const sold = points.filter((point) => point.todayPaisa !== 0 || point.yesterdayPaisa !== 0);
  if (sold.length === 0) return [];
  const first = Math.min(...sold.map((point) => point.hour));
  const last = Math.max(...sold.map((point) => point.hour));
  return points.filter((point) => point.hour >= first && point.hour <= last);
}

/** A round axis top above the biggest value, and the 3–4 gridline values under it. */
export function niceScale(max: number): { top: number; ticks: number[] } {
  if (max <= 0) return { top: 100, ticks: [0, 50, 100] };
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= top + step / 2; value += step) ticks.push(value);
  return { top, ticks };
}

/** "৳1.2k", "৳35k", "৳1.5L" — short axis labels (lakh above ৳1 lakh). */
export function shortTaka(valuePaisa: number): string {
  const taka = valuePaisa / 100;
  if (taka >= 100_000) return `৳${(taka / 100_000).toFixed(taka >= 1_000_000 ? 0 : 1)}L`;
  if (taka >= 1000) return `৳${(taka / 1000).toFixed(taka >= 10_000 ? 0 : 1)}k`;
  return `৳${Math.round(taka)}`;
}

const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 48 } as const;

/**
 * RPT-01: net sales by hour, today as bars and the compared day as a dashed line (shape as
 * well as colour tells them apart). Hovering or focusing an hour shows both values; the same
 * figures are in the table below for screen readers.
 */
export function HourlyChart({
  points,
  todayLabel,
  compareLabel,
}: {
  points: readonly HourPoint[];
  todayLabel: string;
  compareLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(260, Math.round(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const hours = activeHours(points);
  const { top, ticks } = niceScale(
    Math.max(0, ...hours.flatMap((point) => [point.todayPaisa, point.yesterdayPaisa])),
  );
  const plotWidth = width - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const slot = hours.length > 0 ? plotWidth / hours.length : plotWidth;
  const barWidth = Math.max(2, Math.min(28, slot - 4));
  const y = (value: number) => PAD.top + plotHeight - (Math.max(0, value) / top) * plotHeight;
  const x = (index: number) => PAD.left + slot * index + slot / 2;
  const labelEvery = Math.max(1, Math.ceil(hours.length / Math.max(2, Math.floor(plotWidth / 56))));
  const line = hours
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(point.yesterdayPaisa).toFixed(1)}`,
    )
    .join(" ");
  const shown = active === null ? null : (hours[active] ?? null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm bg-chart-1" />
          {todayLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="18" height="6" className="text-chart-2" aria-hidden>
            <line
              x1="0"
              y1="3"
              x2="18"
              y2="3"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          </svg>
          {compareLabel}
        </span>
      </div>
      <div ref={box} className="relative w-full" onMouseLeave={() => setActive(null)}>
        {hours.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            No sales yet on either day
          </p>
        ) : (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Net sales by hour: ${todayLabel} and ${compareLabel}`}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  className="stroke-chart-grid"
                  strokeWidth="1"
                />
                <text
                  x={PAD.left - 6}
                  y={y(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-muted-foreground text-[11px] tabular-nums"
                >
                  {shortTaka(tick)}
                </text>
              </g>
            ))}
            {hours.map((point, index) => {
              const barTop = y(point.todayPaisa);
              const barHeight = PAD.top + plotHeight - barTop;
              return (
                <g key={point.hour}>
                  {barHeight > 0 ? (
                    <path
                      d={`M${x(index) - barWidth / 2},${PAD.top + plotHeight} V${barTop + Math.min(4, barHeight)} Q${x(index) - barWidth / 2},${barTop} ${x(index) - barWidth / 2 + Math.min(4, barWidth / 2)},${barTop} H${x(index) + barWidth / 2 - Math.min(4, barWidth / 2)} Q${x(index) + barWidth / 2},${barTop} ${x(index) + barWidth / 2},${barTop + Math.min(4, barHeight)} V${PAD.top + plotHeight} Z`}
                      className={cn(
                        "fill-chart-1 transition-opacity",
                        active !== null && active !== index && "opacity-50",
                      )}
                    />
                  ) : null}
                  {index % labelEvery === 0 ? (
                    <text
                      x={x(index)}
                      y={HEIGHT - 8}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {hourLabel(point.hour)}
                    </text>
                  ) : null}
                </g>
              );
            })}
            <path
              d={line}
              fill="none"
              className="stroke-chart-2"
              strokeWidth="2"
              strokeDasharray="5 4"
              strokeLinejoin="round"
            />
            {shown ? (
              <>
                <line
                  x1={x(active ?? 0)}
                  x2={x(active ?? 0)}
                  y1={PAD.top}
                  y2={PAD.top + plotHeight}
                  className="stroke-muted-foreground"
                  strokeWidth="1"
                />
                <circle
                  cx={x(active ?? 0)}
                  cy={y(shown.yesterdayPaisa)}
                  r="4"
                  className="fill-chart-2 stroke-card"
                  strokeWidth="2"
                />
              </>
            ) : null}
            {hours.map((point, index) => (
              <rect
                key={point.hour}
                x={PAD.left + slot * index}
                y={PAD.top}
                width={slot}
                height={plotHeight}
                fill="transparent"
                role="img"
                tabIndex={0}
                aria-label={`${hourLabel(point.hour)}: ${formatBDT(paisa(point.todayPaisa))} ${todayLabel.toLowerCase()}, ${formatBDT(paisa(point.yesterdayPaisa))} ${compareLabel.toLowerCase()}`}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="outline-none focus-visible:stroke-ring"
              />
            ))}
          </svg>
        )}
        {shown && active !== null ? (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 flex min-w-40 -translate-x-1/2 flex-col gap-1 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
            // Dynamic position of the tooltip over the hovered hour (05 §2 allows it for charts).
            style={{ left: Math.min(Math.max(x(active), 80), width - 80) }}
          >
            <span className="font-medium">
              {hourLabel(shown.hour)} – {hourLabel((shown.hour + 1) % 24)}
            </span>
            <span className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm bg-chart-1" aria-hidden />
                {todayLabel}
              </span>
              <span className="tabular-nums">{formatBDT(paisa(shown.todayPaisa))}</span>
            </span>
            <span className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-2.5 bg-chart-2" aria-hidden />
                {compareLabel}
              </span>
              <span className="tabular-nums">{formatBDT(paisa(shown.yesterdayPaisa))}</span>
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
