import type { CategoryDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { buildCategoryTree, categoryOptions, flattenCategories } from "./category-tree";

function category(id: string, name: string, parent: string | null, sortOrder = 0): CategoryDto {
  return {
    id,
    name,
    slug: id,
    parent: parent ? { id: parent, name: parent } : null,
    path: parent ? [parent, name] : [name],
    depth: parent ? 2 : 1,
    sortOrder,
    image: null,
    isActive: true,
    productCount: 0,
    pointsExcluded: false,
    childCount: 0,
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
  };
}

describe("category tree", () => {
  const list = [
    category("rice", "Rice", "grocery", 2),
    category("oil", "Oil", "grocery", 1),
    category("dairy", "Dairy", null, 5),
    category("grocery", "Grocery", null, 1),
  ];

  it("orders siblings by position, then by name", () => {
    const tree = buildCategoryTree(list);
    expect(tree.map((node) => node.category.name)).toEqual(["Grocery", "Dairy"]);
    expect(tree[0]?.children.map((node) => node.category.name)).toEqual(["Oil", "Rice"]);
  });

  it("flattens depth-first with levels", () => {
    expect(
      flattenCategories(buildCategoryTree(list)).map(({ category: item, level }) => [
        item.id,
        level,
      ]),
    ).toEqual([
      ["grocery", 0],
      ["oil", 1],
      ["rice", 1],
      ["dairy", 0],
    ]);
  });

  it("labels picker options with the full path", () => {
    expect(categoryOptions(list)[1]).toEqual({ value: "oil", label: "grocery › Oil" });
  });
});

describe("product search words (CAT-26)", () => {
  it("splits words typed one per line or with commas", async () => {
    const { splitAliases } = await import("./product-form");
    expect(splitAliases("alu, potato\n\n  batata ,")).toEqual(["alu", "potato", "batata"]);
    expect(splitAliases("")).toEqual([]);
  });
});
