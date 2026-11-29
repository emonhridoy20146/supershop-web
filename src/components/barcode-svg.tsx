import { useMemo } from "react";
import { barRuns, barcodeSymbol } from "@/lib/barcode";
import { cn } from "@/lib/cn";

/** Quiet zone on each side, in modules (EAN needs 11 on the left, Code 128 needs 10). */
const QUIET = 11;

/**
 * A barcode drawn as SVG bars in the ink colour (CAT-12). Its width follows the container; the
 * symbol keeps its proportions horizontally and fills the given height.
 */
export function BarcodeSvg({
  code,
  className,
  showText = true,
}: {
  code: string;
  className?: string;
  showText?: boolean;
}) {
  const symbol = useMemo(() => {
    try {
      return barcodeSymbol(code);
    } catch {
      return null;
    }
  }, [code]);
  if (!symbol) return <span className="text-[7pt] text-ink">Barcode {code} cannot be drawn</span>;
  const width = symbol.modules.length + QUIET * 2;
  return (
    <span className={cn("flex min-h-0 flex-col items-center text-ink", className)}>
      <svg
        viewBox={`0 0 ${width} 40`}
        preserveAspectRatio="none"
        className="block min-h-0 w-full flex-1"
        role="img"
        aria-label={`Barcode ${symbol.text}`}
        shapeRendering="crispEdges"
      >
        {barRuns(symbol.modules).map(([start, size]) => (
          <rect key={start} x={start + QUIET} y={0} width={size} height={40} fill="currentColor" />
        ))}
      </svg>
      {showText ? (
        <span className="font-mono text-[7pt] leading-none tracking-wider">{symbol.text}</span>
      ) : null}
    </span>
  );
}
