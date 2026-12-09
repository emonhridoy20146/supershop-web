import { emptyFindingCounts, type ShelfCameraDto, type ShelfFindingDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  bayOptions,
  cameraProblems,
  createBody,
  EMPTY_CAMERA,
  formFromCamera,
  patchBody,
} from "./camera-form-model";
import {
  baysText,
  cameraStateText,
  cameraStateTone,
  countsText,
  findingText,
  imageLink,
  minutesText,
  osaText,
  refillText,
  slotText,
} from "./model";

const FIXTURE_ID = "01900000-0000-7000-8000-0000000000f1";
const BRANCH_ID = "01900000-0000-7000-8000-0000000000b1";
const CAMERA_ID = "01900000-0000-7000-8000-0000000000c1";
const OSA_BP = 9250;
const THREE_BAYS = 3;
const MINUTES_45 = 45;
const MINUTES_200 = 200;
const MINUTES_120 = 120;
const STOCK_MILLI = 4000;
const BAY_1 = 1;
const BAY_2 = 2;
const SHELF_3 = 3;
const PLACE_2 = 2;
const FACINGS_4 = 4;
const OPEN_2 = 2;
const GAPS_2 = 2;

const camera: ShelfCameraDto = {
  id: CAMERA_ID,
  branchId: BRANCH_ID,
  code: "CAM-1",
  name: "Dairy fridge camera",
  vendor: "Trax",
  fixture: { id: FIXTURE_ID, code: "D-01", name: "Dairy fridge" },
  bays: [BAY_2, BAY_1],
  note: null,
  isActive: true,
  inPilot: true,
  lastCaptureAt: "2026-12-08T04:00:00.000Z",
  silent: false,
  openFindings: OPEN_2,
  createdAt: "2026-12-01T04:00:00.000Z",
  updatedAt: "2026-12-02T04:00:00.000Z",
};

const finding: ShelfFindingDto = {
  id: "01900000-0000-7000-8000-0000000000a1",
  branchId: BRANCH_ID,
  cameraId: CAMERA_ID,
  fixture: camera.fixture,
  bay: BAY_1,
  shelf: SHELF_3,
  position: PLACE_2,
  kind: "gap",
  status: "open",
  expected: { id: "v1", sku: "P000001", name: "Milk 1 L" },
  seen: null,
  seenCode: null,
  facingsExpected: FACINGS_4,
  facingsSeen: 0,
  labelPricePaisa: null,
  tillPricePaisa: null,
  onHandMilli: STOCK_MILLI,
  firstSeenAt: "2026-12-08T04:00:00.000Z",
  lastSeenAt: "2026-12-08T04:00:00.000Z",
  taskId: null,
  resolvedAt: null,
  resolvedBy: null,
  note: null,
};

describe("camera form", () => {
  it("names each missing field in plain words", () => {
    expect(cameraProblems(EMPTY_CAMERA)).toEqual({
      code: "Use 1 to 12 capitals, digits or dashes",
      name: "Give the camera a name",
      vendor: "Name the camera system's maker",
      fixtureId: "Choose the fixture it watches",
    });
  });

  it("builds the new camera with sorted bays", () => {
    const form = { ...formFromCamera(camera), bays: ["2", "1"] };
    expect(cameraProblems(form)).toEqual({});
    expect(createBody(form, CAMERA_ID, BRANCH_ID)).toMatchObject({
      id: CAMERA_ID,
      branchId: BRANCH_ID,
      bays: [BAY_1, BAY_2],
      note: null,
    });
  });

  it("sends only what changed, with the version it was opened on", () => {
    const form = { ...formFromCamera(camera), name: "Fridge camera" };
    expect(patchBody(form, camera)).toEqual({
      name: "Fridge camera",
      ifUnmodifiedSince: camera.updatedAt,
    });
  });

  it("offers each bay of the fixture", () => {
    expect(bayOptions(THREE_BAYS).map((option) => option.label)).toEqual([
      "Bay 1",
      "Bay 2",
      "Bay 3",
    ]);
  });
});

describe("what the screens say", () => {
  it("names bays, slots and availability", () => {
    expect(baysText([])).toBe("The whole fixture");
    expect(baysText([1])).toBe("Bay 1");
    expect(baysText([BAY_1, BAY_2])).toBe("Bays 1, 2");
    expect(slotText(finding)).toBe("Bay 1, shelf 3, place 2");
    expect(osaText(OSA_BP)).toBe("92.5%");
    expect(osaText(null)).toBe("Nothing checked");
  });

  it("says where a camera stands", () => {
    expect(cameraStateText(camera)).toBe("Sending");
    expect(cameraStateTone(camera)).toBe("success");
    expect(cameraStateText({ ...camera, silent: true })).toBe("Silent");
    expect(cameraStateTone({ ...camera, silent: true })).toBe("destructive");
    expect(cameraStateText({ ...camera, inPilot: false })).toBe("Outside the pilot");
    expect(cameraStateText({ ...camera, lastCaptureAt: null })).toBe("No picture yet");
    expect(cameraStateText({ ...camera, isActive: false })).toBe("Switched off");
  });

  it("lists only the kinds found", () => {
    expect(countsText(emptyFindingCounts())).toBe("Nothing wrong");
    expect(countsText({ ...emptyFindingCounts(), gap: GAPS_2, price_mismatch: 1 })).toBe(
      "2 × Empty slot · 1 × Label price differs from the till",
    );
  });

  it("puts minutes to fix in hours and minutes", () => {
    expect(minutesText(null)).toBe("None fixed yet");
    expect(minutesText(MINUTES_45)).toBe("45 min");
    expect(minutesText(MINUTES_120)).toBe("2 h");
    expect(minutesText(MINUTES_200)).toBe("3 h 20 min");
  });

  it("says what the camera saw against the planogram", () => {
    expect(findingText(finding)).toBe("Milk 1 L: the slot is empty");
    expect(findingText({ ...finding, kind: "low_facings", facingsSeen: 1 })).toBe(
      "Milk 1 L: 1 of 4 facings",
    );
    expect(
      findingText({
        ...finding,
        kind: "misplaced",
        seen: { id: "v2", sku: "P2", name: "Yoghurt" },
      }),
    ).toBe("Yoghurt where Milk 1 L belongs");
    expect(findingText({ ...finding, kind: "unknown_item", seenCode: "123" })).toContain(
      "Code 123 matches no item",
    );
    expect(findingText({ ...finding, kind: "label_missing" })).toBe("Milk 1 L: no shelf label");
    expect(findingText({ ...finding, kind: "price_mismatch" })).toContain("differs from the till");
    expect(findingText({ ...finding, kind: "misplaced", expected: null, seen: null })).toBe(
      "Another item where nothing planned belongs",
    );
  });

  it("tells a refill from a reorder, and opens only web links", () => {
    expect(refillText(STOCK_MILLI)).toBe("Stock in the branch: refill it");
    expect(refillText(0)).toBe("None in stock");
    expect(refillText(null)).toBeNull();
    expect(imageLink("https://vendor.example/p/1")).toBe("https://vendor.example/p/1");
    expect(imageLink("frame-77")).toBeNull();
    expect(imageLink(null)).toBeNull();
  });
});
