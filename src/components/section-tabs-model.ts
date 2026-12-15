/**
 * The tab convention (05 §6b, D-277): a module shows at most a few tabs in its row and the rest
 * under "More". The tab you are on is always in the row: when its place is under "More", it
 * takes the row's last place and the tab that was there moves into "More".
 */
export const VISIBLE_TABS = { wide: 6, narrow: 3 } as const;

export function splitTabs<T>(
  tabs: readonly T[],
  activeIndex: number,
  visible: number,
): { shown: T[]; more: T[] } {
  if (tabs.length <= visible) return { shown: [...tabs], more: [] };
  // "More" itself takes a place, so the row keeps one fewer tab when anything overflows.
  const room = Math.max(1, visible - 1);
  const shown = tabs.slice(0, room);
  const more = tabs.slice(room);
  const at = activeIndex - room;
  const active = at >= 0 ? more[at] : undefined;
  if (active === undefined) return { shown, more };
  const last = shown[shown.length - 1];
  return {
    shown: [...shown.slice(0, -1), active],
    more:
      last === undefined
        ? more.filter((_, i) => i !== at)
        : [last, ...more.filter((_, i) => i !== at)],
  };
}
