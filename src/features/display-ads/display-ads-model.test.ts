import { uuidv7, type DisplayPlaylistScheduleDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  daysText,
  durationText,
  emptyPlaylist,
  move,
  newItem,
  playlistBody,
  scheduleText,
} from "./display-ads-model";

const FILE = { id: uuidv7(), url: "https://files.example/a.png" };
const TOO_SHORT = "2";
const HALF_MINUTE = 30;
const MINUTE_AND_HALF = 90;
const TWO_MINUTES = 120;
const PRIORITY = 5;
/** ISO weekdays. */
const [MON, TUE, WED, THU, FRI, SAT, SUN] = [1, 2, 3, 4, 5, 6, 7] as const;
const WEEK = [MON, TUE, WED, THU, FRI, SAT, SUN];
const WORK_WEEK = [MON, TUE, WED, THU, FRI];

describe("display ad playlists (CFD-09, D-196)", () => {
  it("needs a picture and sensible seconds", () => {
    const empty = playlistBody({ ...emptyPlaylist(), name: "Eid" }, uuidv7());
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.problems.items).toBe("Add at least one picture");

    const item = { ...newItem(FILE), seconds: TOO_SHORT };
    const short = playlistBody({ ...emptyPlaylist(), name: "Eid", items: [item] }, uuidv7());
    expect(short.ok).toBe(false);
    if (!short.ok)
      expect(short.problems["items.0.durationSeconds"]).toBe(
        "Show each picture for 3 to 300 seconds",
      );
  });

  it("builds the body: every branch as null, days sorted, empty dates as null", () => {
    const base = emptyPlaylist();
    const [schedule] = base.schedules;
    if (!schedule) throw new Error("A new playlist starts with a schedule");
    const form = {
      ...base,
      name: "  Eid offers ",
      items: [{ ...newItem(FILE), title: " Soap " }],
      schedules: [{ ...schedule, days: [FRI, MON, WED], priority: String(PRIORITY) }],
    };
    const id = uuidv7();
    const result = playlistBody(form, id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body.id).toBe(id);
    expect(result.body.name).toBe("Eid offers");
    expect(result.body.items[0]?.title).toBe("Soap");
    expect(result.body.schedules[0]).toMatchObject({
      branchId: null,
      daysOfWeek: [MON, WED, FRI],
      startsOn: null,
      endsOn: null,
      priority: PRIORITY,
    });
  });

  it("refuses a day chosen twice and no days at all", () => {
    const base = emptyPlaylist();
    const [schedule] = base.schedules;
    if (!schedule) throw new Error("A new playlist starts with a schedule");
    const result = playlistBody(
      { ...base, name: "X", items: [newItem(FILE)], schedules: [{ ...schedule, days: [] }] },
      uuidv7(),
    );
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.problems["schedules.0.daysOfWeek"]).toBe("Choose at least one day");
  });

  it("moves entries up and down, and stays put at the ends", () => {
    expect(move(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(move(["a", "b", "c"], ["a", "b", "c"].length - 1, -1)).toEqual(["a", "c", "b"]);
    expect(move(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });

  it("reads days, schedules and durations", () => {
    expect(daysText(WEEK)).toBe("Every day");
    expect(daysText([...WORK_WEEK].reverse())).toBe("Mon–Fri");
    expect(daysText([SAT, SUN])).toBe("Sat–Sun");
    expect(daysText([MON, WED])).toBe("Mon, Wed");
    const schedule: DisplayPlaylistScheduleDto = {
      branch: null,
      daysOfWeek: WORK_WEEK,
      windows: [{ from: "09:00", to: "12:00" }],
      startsOn: "2026-12-01",
      endsOn: null,
      priority: PRIORITY,
    };
    expect(scheduleText(schedule)).toBe(
      "Every branch · Mon–Fri · 09:00–12:00 · from 1 Dec 2026 · priority 5",
    );
    expect(durationText(HALF_MINUTE)).toBe("30 s");
    expect(durationText(MINUTE_AND_HALF)).toBe("1 min 30 s");
    expect(durationText(TWO_MINUTES)).toBe("2 min");
  });
});
