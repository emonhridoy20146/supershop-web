"use client";

import type { GeoPoint } from "@supershop/shared";
import { outlinePicture, PICTURE_SIZE } from "./geo";

const PIN_RADIUS = 5;

/**
 * INT-11 (D-171): the drawn outline as a small picture, north up, to check its shape before
 * saving; the branch pin shows as a dot. Not a map: there are no streets under it.
 */
export function OutlinePreview({
  corners,
  pin = null,
  label,
}: {
  corners: readonly GeoPoint[];
  pin?: GeoPoint | null;
  label: string;
}) {
  const picture = outlinePicture(corners, pin);
  return (
    <svg
      viewBox={`0 0 ${PICTURE_SIZE} ${PICTURE_SIZE}`}
      role="img"
      aria-label={label}
      className="size-40 shrink-0 rounded-md border bg-muted/40"
    >
      {picture.points ? (
        <polygon
          points={picture.points}
          className="fill-primary/15 stroke-primary"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      ) : null}
      {picture.pin ? (
        <circle
          cx={picture.pin.x}
          cy={picture.pin.y}
          r={PIN_RADIUS}
          className="fill-destructive stroke-background"
          strokeWidth={2}
        />
      ) : null}
    </svg>
  );
}
