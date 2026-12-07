/**
 * Bangla (and any other) text drawn into a bitmap by the browser (D-162). Labels carry the
 * picture instead of the text, so a label printer without Bangla fonts — or one that receives
 * an ESC/POS raster image — prints the conjuncts exactly as the screen shapes them.
 */

/** Fonts tried in turn; Windows has Nirmala UI / Vrinda, Android and Linux have Noto. */
export const BANGLA_FONT_STACK =
  '"Noto Sans Bengali", "Nirmala UI", Vrinda, "Kalpurush", "SolaimanLipi", "Siyam Rupali", sans-serif';

/** Bitmap pixels per CSS pixel: 4 gives ≈ 384 dpi, above a 203/300 dpi label printer. */
export const RASTER_SCALE = 4;
/** Room above and below the glyphs: Bangla vowel signs reach well past the em box. */
const LINE_HEIGHT = 1.5;
/** Bitmaps kept per page (one per distinct name and size). */
const CACHE_LIMIT = 500;

export interface RasterRequest {
  readonly text: string;
  /** Font size in CSS pixels. */
  readonly sizePx: number;
  readonly weight: "normal" | "bold";
}

export interface RasterImage {
  readonly src: string;
  /** Size to show it at, in CSS pixels. */
  readonly width: number;
  readonly height: number;
}

export function rasterKey(request: RasterRequest): string {
  return `${request.weight}|${request.sizePx}|${request.text}`;
}

/** Canvas size in device pixels for text this wide (CSS pixels) at this font size. */
export function rasterSize(textWidth: number, sizePx: number): { width: number; height: number } {
  return {
    width: Math.max(1, Math.ceil(textWidth * RASTER_SCALE)),
    height: Math.max(1, Math.ceil(sizePx * LINE_HEIGHT * RASTER_SCALE)),
  };
}

function inkColour(): string {
  const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
  return ink || "black";
}

const cache = new Map<string, RasterImage | null>();

function draw(request: RasterRequest): RasterImage | null {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  const font = `${request.weight} ${request.sizePx}px ${BANGLA_FONT_STACK}`;
  context.font = font;
  const size = rasterSize(context.measureText(request.text).width, request.sizePx);
  canvas.width = size.width;
  canvas.height = size.height;
  // Resizing resets the context: set everything again, at the bitmap's scale.
  context.scale(RASTER_SCALE, RASTER_SCALE);
  context.font = font;
  context.textBaseline = "middle";
  // The print ink token (black in every theme) on transparent paper.
  context.fillStyle = inkColour();
  context.fillText(request.text, 0, (request.sizePx * LINE_HEIGHT) / 2);
  return {
    src: canvas.toDataURL("image/png"),
    width: size.width / RASTER_SCALE,
    height: size.height / RASTER_SCALE,
  };
}

/** The bitmap of this text, drawn once per page; null where no canvas can be drawn (server). */
export function rasterText(request: RasterRequest): RasterImage | null {
  if (typeof document === "undefined" || request.text.trim() === "") return null;
  const key = rasterKey(request);
  if (cache.has(key)) return cache.get(key) ?? null;
  if (cache.size >= CACHE_LIMIT) cache.clear();
  const image = draw(request);
  cache.set(key, image);
  return image;
}
