import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BRAND_LOCKUP } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { brandMasks } from "./sprite";

const FOLDER = path.join(process.cwd(), "public", "icons", "brand");
const CSS = readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");

/**
 * After the logo changes in `@supershop/shared`, rewrite the files with
 * `UPDATE_BRAND=1 pnpm vitest run src/components/brand/sprite.test.ts`.
 */
describe("brand masks", () => {
  it.each(Object.entries(brandMasks()))(
    "%s holds the outlines of @supershop/shared",
    (name, svg) => {
      const file = path.join(FOLDER, name);
      if (process.env.UPDATE_BRAND === "1") writeFileSync(file, svg);
      expect(readFileSync(file, "utf8")).toBe(svg);
    },
  );

  it("globals.css gives each drawing the lockup's proportions", () => {
    const { horizontal, stacked } = BRAND_LOCKUP;
    expect(CSS).toContain(`aspect-ratio: ${horizontal.width} / ${horizontal.height};`);
    expect(CSS).toContain(`aspect-ratio: ${stacked.width} / ${stacked.height};`);
  });
});
