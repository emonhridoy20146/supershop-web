"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { rasterText, type RasterRequest } from "@/lib/raster-text";

const noSubscription = () => () => {};

/**
 * Text printed as a picture (D-162: Bangla product names on labels). The bitmap is drawn by
 * the browser after hydration; it scales down to fit the label's width.
 */
export function RasterText({
  text,
  sizePx,
  weight = "bold",
  lang = "bn",
  className,
}: Omit<RasterRequest, "weight"> & {
  weight?: RasterRequest["weight"];
  lang?: string;
  className?: string;
}) {
  const image = useSyncExternalStore(
    noSubscription,
    () => rasterText({ text, sizePx, weight }),
    () => null,
  );
  if (!image) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a generated bitmap, not a site image
    <img
      src={image.src}
      alt={text}
      lang={lang}
      width={image.width}
      height={image.height}
      className={cn("block h-auto max-w-full object-contain object-left", className)}
    />
  );
}
