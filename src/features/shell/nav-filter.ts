import type { NavItem, NavSection } from "./navigation";

/**
 * The sidebar's "Find a screen" (design pass, D-277): the menu narrowed to what the words
 * typed match. Every word must match the item's label, its section's name or one of its
 * keywords (loaded when the box is first used), so "cash bank" finds "Cash and bank".
 */
export function filterNavigation(
  sections: readonly NavSection[],
  query: string,
  keywordsOf: (href: string) => readonly string[] = () => [],
): NavSection[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...sections];
  const hits = (item: NavItem, section: NavSection) => {
    const texts = [item.label, section.label ?? "", ...keywordsOf(item.href)].map((text) =>
      text.toLowerCase(),
    );
    return words.every((word) => texts.some((text) => text.includes(word)));
  };
  return sections
    .map((section) => ({ ...section, items: section.items.filter((item) => hits(item, section)) }))
    .filter((section) => section.items.length > 0);
}
