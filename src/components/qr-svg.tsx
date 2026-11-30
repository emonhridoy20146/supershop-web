import { useMemo } from "react";
import { qrModules } from "@/lib/qr";
import { cn } from "@/lib/cn";

/** A QR code drawn as SVG in the ink colour, with the 4-module quiet zone the standard needs. */
export function QrSvg({
  text,
  className,
  label,
}: {
  text: string;
  className?: string;
  label: string;
}) {
  const grid = useMemo(() => {
    try {
      return qrModules(text);
    } catch {
      return null;
    }
  }, [text]);
  if (!grid) return null;
  const size = grid.length + 8;
  const path = grid
    .flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : [])))
    .join("");
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={cn("block text-ink", className)}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
