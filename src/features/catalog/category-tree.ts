import type { CategoryDto } from "@supershop/shared";

/*
 * The category tree as plain functions, apart from the categories screen: pickers on stock,
 * counts, analytics and commission pages need these, and importing them from the screen loaded
 * its form and the catalogue's schemas (05 §11).
 */

export interface CategoryNode {
  readonly category: CategoryDto;
  readonly children: CategoryNode[];
}

/** Categories as a tree in the shop's order; a category whose parent is missing is a root. */
export function buildCategoryTree(categories: readonly CategoryDto[]): CategoryNode[] {
  const nodes = new Map(
    categories.map((category) => [category.id, { category, children: [] as CategoryNode[] }]),
  );
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.category.parent ? nodes.get(node.category.parent.id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: CategoryNode[]) => {
    list.sort(
      (left, right) =>
        left.category.sortOrder - right.category.sortOrder ||
        left.category.name.localeCompare(right.category.name),
    );
    for (const node of list) sort(node.children);
  };
  sort(roots);
  return roots;
}

export function flattenCategories(
  nodes: readonly CategoryNode[],
  level = 0,
): { category: CategoryDto; level: number }[] {
  return nodes.flatMap((node) => [
    { category: node.category, level },
    ...flattenCategories(node.children, level + 1),
  ]);
}

/** Category choices for a picker: the full path of each, in tree order. */
export function categoryOptions(
  categories: readonly CategoryDto[],
): { value: string; label: string }[] {
  return flattenCategories(buildCategoryTree(categories)).map(({ category }) => ({
    value: category.id,
    label: category.path.length > 0 ? category.path.join(" › ") : category.name,
  }));
}
