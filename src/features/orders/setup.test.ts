import type { DeliverySlotDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { slotProblems, slotsByWeekday, zoneProblems, zoneSpeedsText } from "./delivery-setup";
import { instantToLocal, localToInstant, minutesText, splitList } from "./setup-api";
import { bannerProblems, moveItem } from "./storefront-setup";

describe("set-up helpers", () => {
  it("splits areas by line or comma, once each", () => {
    expect(splitList("Station Road\nKachari Bazar, station road,\n\n 5700 ")).toEqual([
      "Station Road",
      "Kachari Bazar",
      "5700",
    ]);
  });

  it("reads a cut-off in plain words", () => {
    expect(minutesText(0)).toBe("until it starts");
    expect(minutesText(45)).toBe("45 min");
    expect(minutesText(120)).toBe("2 h");
    expect(minutesText(90)).toBe("1 h 30 min");
    expect(minutesText(1440)).toBe("1 day");
    expect(minutesText(2880)).toBe("2 days");
  });

  it("turns Dhaka local times into instants and back", () => {
    expect(localToInstant("2026-12-03T10:00")).toBe("2026-12-03T04:00:00.000Z");
    expect(localToInstant("")).toBeNull();
    expect(instantToLocal("2026-12-03T04:00:00.000Z")).toBe("2026-12-03T10:00");
    expect(instantToLocal(null)).toBe("");
  });
});

describe("zones and slots", () => {
  it("needs a name, somewhere to deliver, real postcodes and the money", () => {
    expect(
      zoneProblems({ name: "A", areas: ["Station Road"], postcodes: [], fee: 4000, minimum: 0 }),
    ).toEqual({});
    expect(
      zoneProblems({ name: " ", areas: [], postcodes: ["57"], fee: null, minimum: null }),
    ).toEqual({
      name: "Enter a name",
      postcodes: "57 is not a 4-digit postcode",
      fee: "Enter the delivery fee (0 for free)",
      minimum: "Enter the minimum order (0 for none)",
    });
    expect(zoneProblems({ name: "A", areas: [], postcodes: [], fee: 0, minimum: 0 }).areas).toBe(
      "List at least one area or postcode, or draw the zone",
    );
  });

  it("takes a drawn outline instead of areas, and names its wrong line (INT-11)", () => {
    const zone = { name: "A", areas: [], postcodes: [], fee: 0, minimum: 0 };
    const outline = "24.85, 89.37\n24.85, 89.38\n24.84, 89.38";
    expect(zoneProblems({ ...zone, outline })).toEqual({});
    expect(zoneProblems({ ...zone, outline: "24.85, 89.37\nhere" }).outline).toBe(
      "Line 2: Write it as latitude, longitude (e.g. 24.8465, 89.3773)",
    );
  });

  it("checks express settings only when express is on (ONL-21)", () => {
    const zone = { name: "A", areas: ["X"], postcodes: [], fee: 0, minimum: 0 };
    expect(
      zoneProblems({ ...zone, express: { enabled: false, surcharge: null, minutes: "" } }),
    ).toEqual({});
    expect(
      zoneProblems({ ...zone, express: { enabled: true, surcharge: null, minutes: "10" } }),
    ).toEqual({
      expressSurcharge: "Enter the express surcharge (0 for none)",
      expressMinutes: "From 15 minutes to 12 hours (720)",
    });
    expect(
      zoneSpeedsText({
        expressEnabled: true,
        expressSurchargePaisa: 3000,
        expressMinutes: 90,
        nextDayEnabled: true,
      }),
    ).toBe("Time slots · express within 1 h 30 min (+৳30.00) · next day");
    expect(zoneSpeedsText({ expressEnabled: false, nextDayEnabled: false })).toBe("Time slots");
  });

  it("checks a slot's window, places and cut-off", () => {
    expect(slotProblems({ start: "10:00", end: "12:00", capacity: "20", cutoff: "60" })).toEqual(
      {},
    );
    expect(slotProblems({ start: "12:00", end: "10:00", capacity: "0", cutoff: "99999" })).toEqual({
      end: "The slot must end after it starts",
      capacity: "Orders per slot, at least 1",
      cutoff: "Minutes before the start, up to a week",
    });
  });

  it("lists slots by weekday from Sunday, each day by start", () => {
    const slot = (weekday: number, startTime: string) =>
      ({ id: `${weekday}-${startTime}`, weekday, startTime }) as DeliverySlotDto;
    const days = slotsByWeekday([slot(4, "16:00"), slot(4, "10:00"), slot(0, "09:00")]);
    expect(days.map((day) => [day.label, day.slots.map((entry) => entry.startTime)])).toEqual([
      ["Sunday", ["09:00"]],
      ["Thursday", ["10:00", "16:00"]],
    ]);
  });
});

describe("banners and featured", () => {
  it("needs a title and a picture; a link is a shop path or https", () => {
    const ok = { title: "Offer", imageId: "f1", link: "/c/rice", startsAt: "", endsAt: "" };
    expect(bannerProblems(ok)).toEqual({});
    expect(bannerProblems({ ...ok, link: "https://example.com/eid" })).toEqual({});
    expect(bannerProblems({ ...ok, title: "", imageId: null, link: "http://x.com" })).toMatchObject(
      {
        title: expect.any(String),
        image: "Upload the picture",
        link: expect.stringContaining("https://"),
      },
    );
    expect(
      bannerProblems({ ...ok, startsAt: "2026-12-10T10:00", endsAt: "2026-12-09T10:00" }).endsAt,
    ).toBe("The banner must end after it starts");
  });

  it("moves a featured product one place", () => {
    expect(moveItem(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });
});
