import type { RegionDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { buildRegionTree } from "./regions";

function region(id: string, name: string, parentId: string | null): RegionDto {
  return {
    id,
    code: id.toUpperCase(),
    name,
    description: null,
    parent: parentId ? { id: parentId, code: parentId.toUpperCase(), name: parentId } : null,
    path: [name],
    depth: 1,
    isActive: true,
    branchCount: 0,
    childCount: 0,
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
  };
}

describe("buildRegionTree", () => {
  it("nests regions under their parents in name order", () => {
    const tree = buildRegionTree([
      region("s", "Savar", "d"),
      region("r", "Rajshahi", null),
      region("d", "Dhaka", null),
      region("g", "Gazipur", "d"),
    ]);
    expect(tree.map((node) => node.region.name)).toEqual(["Dhaka", "Rajshahi"]);
    expect(tree[0]?.children.map((node) => node.region.name)).toEqual(["Gazipur", "Savar"]);
  });

  it("shows a region as a root when its parent is not in the list", () => {
    const tree = buildRegionTree([region("s", "Savar", "d")]);
    expect(tree.map((node) => node.region.name)).toEqual(["Savar"]);
  });
});
