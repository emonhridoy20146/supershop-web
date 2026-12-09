import type { CatalogSearchResultDto, OrderDto, OrderItemDto, Permission } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { EMPTY_ADDRESS } from "@/features/store/address";
import { orderTone } from "@/features/store/my-account";
import {
  deliveryLabel,
  overdueText,
  codDueFromError,
  rejectedBody,
  isLate,
  whenText,
  addressText,
  allPicked,
  orderActions,
  slotText,
} from "./api";
import { orderKind } from "./board";
import { cashByRider, heldTotal, varianceText, type CodHeldRow } from "./cod-hand-in";
import { deliveryOrder } from "./deliveries";
import { initialPick, isWeighed, pickBody, substituteProblem } from "./order-page";
import {
  phoneOrderBody,
  phoneOrderEstimate,
  phoneOrderProblems,
  type PhoneOrderForm,
} from "./phone-order";

const item = (id: string, status: OrderItemDto["status"], qtyMilli = 2000): OrderItemDto => ({
  id,
  lineNo: 1,
  variant: { id: `v-${id}`, sku: "P1", name: "Soap", productName: "Soap", unitCode: "pc" },
  qtyMilli,
  pickedMilli: status === "pending" ? null : qtyMilli,
  unitPricePaisa: 6000,
  lineTotalPaisa: 12_000,
  substitute: null,
  status,
  note: null,
});

const everyone = () => true;
const only =
  (...allowed: Permission[]) =>
  (permission: Permission) =>
    allowed.includes(permission);

describe("order actions", () => {
  const base = {
    fulfilment: "delivery" as const,
    assignedTo: null,
    items: [item("a", "pending")],
    returnRequest: null,
  };

  it("follows the workflow and the user's permissions", () => {
    expect(orderActions({ ...base, status: "placed" }, everyone)).toEqual(["confirm", "cancel"]);
    expect(orderActions({ ...base, status: "confirmed" }, only("order.pick"))).toEqual([
      "start-picking",
    ]);
    expect(orderActions({ ...base, status: "picking" }, everyone)).toEqual(["pick", "cancel"]);
    expect(
      orderActions({ ...base, status: "picking", items: [item("a", "picked")] }, everyone),
    ).toEqual(["pick", "pack", "cancel"]);
    expect(orderActions({ ...base, status: "packed" }, everyone)).toEqual(["assign", "return"]);
    expect(
      orderActions(
        { ...base, status: "packed", assignedTo: { id: "r", name: "Karim" } },
        only("order.deliver"),
      ),
    ).toEqual(["dispatch"]);
    expect(orderActions({ ...base, status: "out_for_delivery" }, everyone)).toEqual([
      "deliver",
      "request-return",
      "return",
    ]);
    // ONL-31: once asked, the rider waits for the branch to take it back.
    const asked = {
      ...base,
      status: "out_for_delivery" as const,
      returnRequest: { reason: "not_at_home" as const, note: null, at: "x", by: null },
    };
    expect(orderActions(asked, only("order.deliver"))).toEqual(["deliver"]);
    expect(orderActions({ ...base, status: "delivered" }, everyone)).toEqual(["return"]);
    expect(orderActions({ ...base, status: "cancelled" }, everyone)).toEqual([]);
  });

  it("hands a pickup over at the shop without a rider", () => {
    expect(orderActions({ ...base, fulfilment: "pickup", status: "packed" }, everyone)).toEqual([
      "deliver",
      "return",
    ]);
  });

  it("leaves a courier parcel's going out and delivery to the courier's tracking (ONL-18)", () => {
    const courier = { ...base, fulfilment: "courier" as const };
    expect(orderActions({ ...courier, status: "packed" }, everyone)).toEqual(["return"]);
    expect(orderActions({ ...courier, status: "out_for_delivery" }, everyone)).toEqual(["return"]);
  });

  it("lists the goods refused at the door (ONL-31)", () => {
    const sent = [
      item("a", "picked", 2000),
      { ...item("b", "substituted", 1000), substitute: { id: "v-sub", sku: "P9", name: "Soap 2" } },
    ];
    expect(
      rejectedBody(sent, {
        a: { qtyMilli: 1000, reason: "damaged" },
        b: { qtyMilli: 1000, reason: "wrong_item" },
      }),
    ).toEqual([
      { variantId: "v-a", qtyMilli: 1000, reason: "damaged" },
      { variantId: "v-sub", qtyMilli: 1000, reason: "wrong_item" },
    ]);
    expect(rejectedBody(sent, { a: { qtyMilli: null, reason: "damaged" } })).toEqual([]);
  });

  it("reads the new cash due from a mismatch refusal", () => {
    const mismatch = new ApiError(
      422,
      "BUSINESS_RULE",
      "The cash to collect is ৳50.00",
      {
        rule: "COD_MISMATCH",
        codDuePaisa: 5000,
        codCollectedPaisa: 9000,
      },
      null,
    );
    expect(codDueFromError(mismatch)).toBe(5000);
    expect(codDueFromError(new Error("network"))).toBeNull();
  });

  it("packs only when every line is decided", () => {
    expect(allPicked([item("a", "picked"), item("b", "removed")])).toBe(true);
    expect(allPicked([item("a", "picked"), item("b", "pending")])).toBe(false);
    expect(allPicked([])).toBe(false);
  });
});

describe("order text", () => {
  it("writes the address and the slot", () => {
    expect(
      addressText({
        line: "House 12, Road 3",
        area: "Station Road",
        postcode: "5700",
        landmark: "the mosque",
      }),
    ).toBe("House 12, Road 3, Station Road, 5700 (near the mosque)");
    expect(addressText({ line: "", area: "Kachari Bazar" })).toBe("Kachari Bazar");
    expect(addressText(null)).toBeNull();
    expect(
      slotText(
        { slotDate: "2026-12-03", slot: { startTime: "10:00", endTime: "12:00" } },
        (d) => d,
      ),
    ).toBe("2026-12-03, 10:00–12:00");
    expect(slotText({ slotDate: null, slot: null }, (d) => d)).toBeNull();
    expect(orderKind({ fulfilment: "pickup", source: "whatsapp" })).toBe("Pickup · WhatsApp");
    expect(orderKind({ fulfilment: "courier", source: "web" })).toBe("Courier · Website");
    expect(orderTone("delivered")).toBe("success");
    expect(orderTone("cancelled")).toBe("neutral");
    expect(orderTone("picking")).toBe("info");
  });
});

describe("speed and lateness (ONL-20, ONL-21)", () => {
  const base = { slotDate: null, slot: null, fulfilment: "delivery", speed: "scheduled" } as const;
  it("says how it goes out", () => {
    expect(whenText({ ...base, speed: "express" }, (d) => d)).toBe("Express");
    expect(whenText({ ...base, speed: "next_day", slotDate: "2026-12-03" }, (d) => d)).toBe(
      "Next day, 2026-12-03",
    );
    expect(whenText(base, (d) => d)).toBe("As soon as ready");
    expect(
      whenText(
        { ...base, slotDate: "2026-12-03", slot: { startTime: "10:00", endTime: "12:00" } },
        (d) => d,
      ),
    ).toBe("2026-12-03, 10:00–12:00");
  });

  it("is late only while open and past the expected time", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    expect(isLate({ status: "packed", etaAt: "2026-12-02T09:30:00Z" }, now)).toBe(true);
    expect(isLate({ status: "packed", etaAt: "2026-12-02T10:30:00Z" }, now)).toBe(false);
    expect(isLate({ status: "delivered", etaAt: "2026-12-02T09:30:00Z" }, now)).toBe(false);
    expect(isLate({ status: "placed", etaAt: null }, now)).toBe(false);
  });
});

describe("picking", () => {
  it("starts from the ordered quantity and sends lines with one", () => {
    const items = [item("a", "pending", 2000), item("b", "short", 3000)];
    const lines = initialPick(items);
    expect(lines.a?.pickedMilli).toBe(2000);
    const substitute = { variantId: "v-x" } as CatalogSearchResultDto;
    expect(
      pickBody(items, {
        ...lines,
        a: { pickedMilli: 1000, substitute },
        b: { pickedMilli: null, substitute: null },
      }),
    ).toEqual({
      lines: [
        { itemId: "a", pickedMilli: 1000, substituteVariantId: "v-x", customerApproved: false },
      ],
    });
  });

  it("follows the customer's choice for a replacement (ONL-19)", () => {
    const substitute = { variantId: "v-x" } as CatalogSearchResultDto;
    const line = { pickedMilli: 0, substitute };
    const of = (substitution: OrderItemDto["substitution"]) =>
      ({ ...item("a", "pending", 1000), substitution }) as OrderItemDto;
    expect(substituteProblem(of("send_similar"), line)).toBeNull();
    expect(substituteProblem(of("skip"), line)).toMatch(/leave this out/);
    expect(substituteProblem(of("call_me"), line)).toMatch(/Call the customer first/);
    expect(substituteProblem(of("call_me"), { ...line, customerApproved: true })).toBeNull();
    expect(substituteProblem(of("skip"), { pickedMilli: 0, substitute: null })).toBeNull();
  });

  it("picks weighed and measured lines by the scale (ONL-22)", () => {
    expect(isWeighed("kg")).toBe(true);
    expect(isWeighed("L")).toBe(true);
    expect(isWeighed("pc")).toBe(false);
  });
});

describe("riders' cash (ONL-32) and deadlines (ONL-33)", () => {
  const row = (orderId: string, rider: string | null, cash: number) =>
    ({
      orderId,
      number: orderId,
      branchId: "b1",
      assignedTo: rider ? { id: rider, name: rider === "r1" ? "Karim" : "Abul" } : null,
      codCollectedPaisa: cash,
      deliveredAt: null,
    }) as const;

  it("groups held cash by rider, a hand-in each", () => {
    const groups = cashByRider([
      row("o1", "r1", 5000),
      row("o2", "r2", 3000),
      row("o3", "r1", 2000),
    ]);
    expect(groups.map((group) => [group.name, group.rows.length, group.totalPaisa])).toEqual([
      ["Abul", 1, 3000],
      ["Karim", 2, 7000],
    ]);
  });

  it("says a difference in words", () => {
    expect(varianceText(0)).toBe("Exact");
    expect(varianceText(-2000)).toBe("Short ৳20.00");
    expect(varianceText(500)).toBe("Over ৳5.00");
  });

  it("labels the delivery with the VAT its fee includes (VAT-22)", () => {
    expect(deliveryLabel(391)).toBe("Delivery (VAT ৳3.91 incl.)");
    expect(deliveryLabel(391, 1500)).toBe("Delivery (VAT 15% ৳3.91 incl.)");
    expect(deliveryLabel(250, 750)).toBe("Delivery (VAT 7.5% ৳2.50 incl.)");
    expect(deliveryLabel(0)).toBe("Delivery");
    expect(deliveryLabel(undefined)).toBe("Delivery");
  });

  it("names the missed guideline deadline", () => {
    expect(overdueText(["handover"])).toBe("Past the handover deadline");
    expect(overdueText(["handover", "delivery"])).toBe("Past the delivery deadline");
  });
});

describe("deliveries and cash", () => {
  const order = (id: string, status: OrderDto["status"], slotDate: string | null) =>
    ({
      id,
      status,
      slotDate,
      slot: slotDate ? { startTime: "10:00", endTime: "12:00" } : null,
    }) as OrderDto;

  it("puts orders already out first, then by slot", () => {
    expect(
      deliveryOrder([
        order("a", "packed", "2026-12-04"),
        order("b", "packed", "2026-12-03"),
        order("c", "out_for_delivery", "2026-12-05"),
        order("d", "packed", null),
      ]).map((entry) => entry.id),
    ).toEqual(["c", "b", "a", "d"]);
  });

  it("adds the cash of the chosen orders", () => {
    const rows: CodHeldRow[] = [
      {
        orderId: "a",
        number: "1",
        branchId: "b",
        assignedTo: null,
        codCollectedPaisa: 18_000,
        deliveredAt: null,
      },
      {
        orderId: "b",
        number: "2",
        branchId: "b",
        assignedTo: null,
        codCollectedPaisa: 6_050,
        deliveredAt: null,
      },
    ];
    expect(heldTotal(rows, new Set(["a", "b"]))).toBe(24_050);
    expect(heldTotal(rows, new Set())).toBe(0);
  });
});

describe("phone orders", () => {
  const soap = { variantId: "v1", pricePaisa: 6000, saleType: "piece" } as CatalogSearchResultDto;
  const form: PhoneOrderForm = {
    source: "phone",
    customer: null,
    newPhone: "01712-345678",
    newName: "Karim",
    lines: [{ item: soap, qtyMilli: 2000 }],
    fulfilment: "pickup",
    address: EMPTY_ADDRESS,
    speed: "scheduled",
    slot: "",
    paymentMethod: "cod",
    substitutionPreference: "skip",
    coupons: " eid10, EID10 new20 ",
    points: "",
    note: "",
  };

  it("checks the caller, the lines and the address", () => {
    expect(phoneOrderProblems(form)).toEqual({});
    expect(
      phoneOrderProblems({ ...form, newPhone: "123", lines: [], fulfilment: "delivery" }),
    ).toMatchObject({
      newPhone: "Enter the caller's mobile number",
      lines: "Add at least one product",
      line: "Enter the house and road",
      area: "Enter the area",
    });
  });

  it("sends a courier order with its address and district, without speed or slot (ONL-18)", () => {
    const address = {
      line: "House 9",
      area: "Sadar",
      upazila: "",
      district: "",
      division: "",
      postcode: "",
      landmark: "",
    };
    const courier = { ...form, fulfilment: "courier" as const, address, slot: "s1|2026-12-03" };
    expect(phoneOrderProblems(courier)).toEqual({ district: "Choose the district" });
    const body = phoneOrderBody("o1", "b1", {
      ...courier,
      address: { ...address, district: "Bogura" },
    });
    expect(body).toMatchObject({ fulfilment: "courier", address: { district: "Bogura" } });
    expect(body).not.toHaveProperty("speed");
    expect(body).not.toHaveProperty("slotId");
  });

  it("builds the order body with a new customer and clean coupons", () => {
    expect(phoneOrderBody("o1", "b1", form)).toMatchObject({
      id: "o1",
      branchId: "b1",
      source: "phone",
      customer: { phone: "01712345678", name: "Karim" },
      lines: [{ variantId: "v1", qtyMilli: 2000 }],
      fulfilment: "pickup",
      couponCodes: ["EID10", "NEW20"],
      pointsToRedeem: 0,
      substitutionPreference: "skip",
    });
    expect(phoneOrderEstimate(form.lines)).toBe(12_000);
    // ONL-19: a line's own choice goes with the line.
    const withChoice = {
      ...form,
      lines: [{ item: soap, qtyMilli: 1000, substitution: "send_similar" as const }],
    };
    expect(phoneOrderBody("o1", "b1", withChoice).lines).toEqual([
      { variantId: "v1", qtyMilli: 1000, substitution: "send_similar" },
    ]);
  });
});
