import type { MetadataRoute } from "next";

/**
 * The installable staff app (D-024, task 6.19): handheld screens under `/m/` — deliveries now,
 * put-away, picking, packing, receiving and counts as the warehouse API lands. The colours are
 * the brand primary and background (the manifest cannot read CSS tokens).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/m/home",
    name: "SuperShop staff",
    short_name: "SuperShop",
    description: "Handheld screens for SuperShop staff: deliveries and warehouse work.",
    start_url: "/m/home",
    scope: "/m/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fbfdfc",
    theme_color: "#00754b",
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
