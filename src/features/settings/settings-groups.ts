/**
 * Settings in groups (05 §6b, D-277): the settings home shows them under these headings, and a
 * settings page shows only its own group as tabs, never a row of every setting.
 */
export const SETTINGS_GROUPS: readonly {
  readonly name: string;
  readonly hrefs: readonly string[];
}[] = [
  {
    name: "Business",
    hrefs: [
      "/settings/business",
      "/settings/rules",
      "/settings/statutory",
      "/settings/legal-entities",
    ],
  },
  {
    name: "Shops and counters",
    hrefs: [
      "/settings/branches",
      "/settings/regions",
      "/settings/terminals",
      "/settings/desktop-counters",
    ],
  },
  { name: "People and access", hrefs: ["/settings/users", "/settings/roles", "/settings/view-as"] },
  {
    name: "Messages",
    hrefs: [
      "/settings/sms",
      "/settings/sms/do-not-call",
      "/settings/messaging",
      "/settings/messages",
    ],
  },
  { name: "Connections", hrefs: ["/settings/api-keys", "/settings/webhooks"] },
  {
    name: "System",
    hrefs: [
      "/settings/feature-flags",
      "/settings/jobs",
      "/settings/system-health",
      "/settings/data-export",
      "/settings/audit",
    ],
  },
];

/** The group of the settings page at `pathname` (the longest matching path wins). */
export function settingsGroupOf(pathname: string) {
  let best: { group: (typeof SETTINGS_GROUPS)[number]; length: number } | null = null;
  for (const group of SETTINGS_GROUPS) {
    for (const href of group.hrefs) {
      const hit = pathname === href || pathname.startsWith(`${href}/`);
      if (hit && (!best || href.length > best.length)) best = { group, length: href.length };
    }
  }
  return best?.group ?? null;
}
