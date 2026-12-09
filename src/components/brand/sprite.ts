import { BRAND_LOCKUP, BRAND_MARK, BRAND_WORDS, type BrandPlacement } from "@supershop/shared";

/**
 * The logo as mask images, `public/icons/brand/<drawing>-<layer>.svg`: one file per colour
 * layer of each drawing. `globals.css` (`.brand-logo`) paints each layer with a design token
 * through its mask, so the logo follows the theme and costs no route JavaScript (05 §11).
 * `sprite.test.ts` fails when a file falls behind `@supershop/shared`, and rewrites them when
 * asked.
 */
export function brandMasks(): Record<string, string> {
  const svg = (width: number, height: number, content: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${content}</svg>\n`;
  const outline = (d: string, at?: BrandPlacement) =>
    `<path${at ? ` transform="translate(${at.x} ${at.y}) scale(${at.scale})"` : ""} d="${d}"/>`;
  const files: Record<string, string> = {
    "mark-accent.svg": svg(BRAND_MARK.size, BRAND_MARK.size, outline(BRAND_MARK.accent)),
    "mark-brand.svg": svg(BRAND_MARK.size, BRAND_MARK.size, outline(BRAND_MARK.body)),
  };
  for (const name of ["horizontal", "stacked"] as const) {
    const lockup = BRAND_LOCKUP[name];
    const layer = (content: string) => svg(lockup.width, lockup.height, content);
    files[`${name}-accent.svg`] = layer(outline(BRAND_MARK.accent, lockup.mark));
    files[`${name}-brand.svg`] = layer(
      outline(BRAND_MARK.body, lockup.mark) + outline(BRAND_WORDS.howlader, lockup.howlader),
    );
    files[`${name}-word.svg`] = layer(outline(BRAND_WORDS.supershop, lockup.supershop));
  }
  return files;
}
