import { describe, expect, it } from "vitest";
import { SETTINGS_NAV } from "@/features/shell/navigation";
import { SETTINGS_GROUPS, settingsGroupOf } from "./settings-groups";

describe("settings groups (D-277)", () => {
  it("puts every settings screen in exactly one group", () => {
    const grouped = SETTINGS_GROUPS.flatMap((group) => group.hrefs);
    const screens = SETTINGS_NAV.map((item) => item.href).filter((href) => href !== "/settings");
    expect([...grouped].sort()).toEqual([...screens].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it("finds a page's group by its deepest settings path", () => {
    expect(settingsGroupOf("/settings/sms/do-not-call")?.name).toBe("Messages");
    expect(settingsGroupOf("/settings/branches/new")?.name).toBe("Shops and counters");
    expect(settingsGroupOf("/settings")).toBeNull();
  });
});
