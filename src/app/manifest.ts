import { BRAND_COLOR, BRAND_NAME, BRAND_SHORT_NAME } from "@supershop/shared";
import type { MetadataRoute } from "next";

/**
 * The installable staff app (D-024, task 6.19): handheld screens under `/m/` — deliveries now,
 * put-away, picking, packing, receiving and counts as the warehouse API lands. The colours are
 * the brand primary and background (the manifest cannot read CSS tokens).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/m/home",
    name: `${BRAND_NAME} staff`,
    short_name: BRAND_SHORT_NAME,
    description: "Handheld screens for Howlader Supershop staff: deliveries and warehouse work.",
    start_url: "/m/home",
    scope: "/m/",
    display: "standalone",
    orientation: "portrait",
    background_color: BRAND_COLOR.light.background,
    theme_color: BRAND_COLOR.light.primary,
    icons: [
      { src: "/icons/staff-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/staff-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/staff-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
