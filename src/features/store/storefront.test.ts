import type {
  StoreCartDto,
  StoreCategoryDto,
  StoreProductCardDto,
  StoreSlotDto,
} from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { EMPTY_ADDRESS, type AddressInput } from "./address";
import { ApiError } from "@/lib/api";
import { itemOfEntry, unavailableLines } from "./cart-page";
import { childCategories, rangeText, topCategories } from "./catalog";
import {
  blockedProblems,
  creditBlock,
  pointsProblem,
  checkoutBody,
  speedOptions,
  formProblem,
  slotKey,
  slotsByDay,
  type CheckoutForm,
} from "./checkout-model";
import { itemOfCard, unitLabel } from "./model";
import { orderSteps, stepIndex } from "./order-page";
import {
  cartFromServer,
  cartSubtotal,
  saleTypeOfUnit,
  withQty,
  withSubstitution,
  cartLinesBody,
  type LocalCart,
} from "./store-state";

const card: StoreProductCardDto = {
  productId: "p1",
  slug: "mustard-oil-1l",
  name: "Mustard oil 1 L",
  imageUrl: "/files/oil.webp",
  variantCount: 1,
  variant: {
    id: "v1",
    sku: "P1",
    name: "Mustard oil 1 L",
    attributes: {},
    unitCode: "pc",
    saleType: "piece",
    pricePaisa: 28_000,
    mrpPaisa: 30_000,
    stock: { state: "low", availableMilli: 3000 },
    blockedReason: null,
  },
  offers: [],
};

const form: CheckoutForm = {
  fulfilment: "delivery",
  address: { ...EMPTY_ADDRESS, line: "House 12, Road 3", area: "Station Road" },
  speed: "scheduled",
  slot: "",
  paymentMethod: "cod",
  couponCodes: [],
  points: "",
  note: "",
  contactName: "Rahima",
  substitutionPreference: "send_similar",
};

describe("storefront items", () => {
  it("turns a product card into an item with its stock limit", () => {
    const item = itemOfCard(card);
    expect(item).toMatchObject({
      variantId: "v1",
      name: "Mustard oil 1 L",
      unitLabel: "per piece",
      stock: "low",
      maxQtyMilli: 3000,
    });
    expect(
      itemOfCard({
        ...card,
        variant: { ...card.variant, stock: { state: "out", availableMilli: null } },
      }).maxQtyMilli,
    ).toBe(0);
    expect(
      itemOfCard({
        ...card,
        variant: { ...card.variant, stock: { state: "in_stock", availableMilli: null } },
      }).maxQtyMilli,
    ).toBeNull();
    expect(unitLabel({ unitCode: "kg", saleType: "weight" })).toBe("per kg");
    expect(unitLabel({ unitCode: "box", saleType: "piece" })).toBe("per box");
  });
});

describe("cart substitution (ONL-19)", () => {
  it("keeps a line's own choice through quantity changes and sends it", () => {
    const oil = itemOfCard(card);
    const cart = withQty({ branchId: "b1", lines: [] }, oil, 1000);
    const chosen = withSubstitution(cart, oil.variantId, "skip");
    const more = withQty(chosen, oil, 3000);
    expect(more.lines[0]?.substitution).toBe("skip");
    expect(cartLinesBody(more.lines)).toEqual([
      { variantId: oil.variantId, qtyMilli: 3000, substitution: "skip" },
    ]);
    const cleared = withSubstitution(more, oil.variantId, null);
    expect(cleared.lines[0]).not.toHaveProperty("substitution");
    expect(cartLinesBody(cleared.lines)).toEqual([{ variantId: oil.variantId, qtyMilli: 3000 }]);
  });
});

describe("cart in the browser", () => {
  const empty: LocalCart = { branchId: "b1", lines: [] };
  const oil = itemOfCard(card);

  it("adds, changes and removes a line, keeping the order", () => {
    const one = withQty(empty, oil, 1000);
    const two = withQty(withQty(one, { ...oil, variantId: "v2", name: "Rice" }, 2000), oil, 3000);
    expect(two.lines.map((line) => [line.variantId, line.qtyMilli])).toEqual([
      ["v1", 3000],
      ["v2", 2000],
    ]);
    expect(withQty(two, oil, 0).lines.map((line) => line.variantId)).toEqual(["v2"]);
  });

  it("adds shelf price × quantity in paisa", () => {
    const cart = withQty(
      withQty(empty, oil, 2000),
      { ...oil, variantId: "v3", pricePaisa: 5_500, saleType: "weight" },
      1250,
    );
    // 2 × ৳280 + 1.25 kg × ৳55 = ৳560 + ৳68.75
    expect(cartSubtotal(cart.lines)).toBe(62_875);
  });

  it("brings in the server's cart", () => {
    const server: StoreCartDto = {
      branchId: "b1",
      subtotalPaisa: 0,
      updatedAt: null,
      lines: [
        {
          variantId: "v9",
          productName: "Potato",
          variantName: "Potato",
          unitCode: "kg",
          imageUrl: null,
          qtyMilli: 1500,
          unitPricePaisa: 5_000,
          lineTotalPaisa: 7_500,
          stock: { state: "in_stock", availableMilli: null },
          available: true,
        },
      ],
    };
    expect(cartFromServer(server).lines[0]).toMatchObject({
      name: "Potato",
      saleType: "weight",
      unitLabel: "per kg",
      slug: "",
    });
    expect(saleTypeOfUnit("ML")).toBe("volume");
    expect(saleTypeOfUnit("pc")).toBe("piece");
    const unavailable = unavailableLines({
      ...server,
      lines: [{ ...server.lines[0]!, available: false }],
    });
    expect(unavailable.has("v9")).toBe(true);
    const entry = cartFromServer(server).lines[0]!;
    expect(itemOfEntry(entry, { ...server.lines[0]!, unitPricePaisa: 5_200 }).pricePaisa).toBe(
      5_200,
    );
  });
});

describe("browsing", () => {
  const categories: StoreCategoryDto[] = [
    { id: "a", parentId: null, name: "Grocery", imageUrl: null, productCount: 10 },
    { id: "b", parentId: null, name: "Empty", imageUrl: null, productCount: 0 },
    { id: "c", parentId: "a", name: "Rice", imageUrl: null, productCount: 4 },
  ];
  it("shows top categories and sub-categories that have products", () => {
    expect(topCategories(categories).map((entry) => entry.name)).toEqual(["Grocery"]);
    expect(childCategories(categories, "a").map((entry) => entry.name)).toEqual(["Rice"]);
  });
  it("counts the page", () => {
    expect(rangeText(1, 24, 57)).toBe("1–24 of 57");
    expect(rangeText(3, 24, 57)).toBe("49–57 of 57");
    expect(rangeText(1, 24, 0)).toBe("0 products");
  });
});

describe("checkout", () => {
  it("builds the order body from the form", () => {
    expect(
      checkoutBody("b1", {
        ...form,
        address: { ...form.address, postcode: "5700", district: "Rajshahi", division: "Rajshahi" },
        slot: "s1|2026-12-03",
        couponCodes: ["EID10"],
        points: "200",
        note: "  ring twice ",
      }),
    ).toEqual({
      branchId: "b1",
      fulfilment: "delivery",
      address: {
        line: "House 12, Road 3",
        area: "Station Road",
        district: "Rajshahi",
        division: "Rajshahi",
        postcode: "5700",
      },
      speed: "scheduled",
      slotId: "s1",
      slotDate: "2026-12-03",
      paymentMethod: "cod",
      couponCodes: ["EID10"],
      pointsToRedeem: 200,
      note: "ring twice",
      contactName: "Rahima",
      substitutionPreference: "send_similar",
    });
    const pickup = checkoutBody("b1", { ...form, fulfilment: "pickup" });
    expect(pickup).not.toHaveProperty("address");
    expect(pickup.pointsToRedeem).toBe(0);
  });

  it("sends a slot only for a scheduled delivery (ONL-21)", () => {
    const express = checkoutBody("b1", { ...form, speed: "express", slot: "s1|2026-12-03" });
    expect(express.speed).toBe("express");
    expect(express).not.toHaveProperty("slotId");
    const pickup = checkoutBody("b1", { ...form, fulfilment: "pickup", slot: "s1|2026-12-03" });
    expect(pickup).not.toHaveProperty("speed");
    expect(pickup).toMatchObject({ slotId: "s1", slotDate: "2026-12-03" });
  });

  it("sends a courier parcel with its address and pin, no speed and no slot (ONL-18)", () => {
    const pin = { lat: 24.8465, lng: 89.3773 };
    const courier = checkoutBody("b1", {
      ...form,
      fulfilment: "courier",
      address: { ...form.address, district: "Bogura", division: "Rajshahi", location: pin },
      slot: "s1|2026-12-03",
    });
    expect(courier.address).toMatchObject({ district: "Bogura", location: pin });
    expect(courier).not.toHaveProperty("speed");
    expect(courier).not.toHaveProperty("slotId");
    expect(formProblem({ ...form, fulfilment: "courier" })).toBe("Choose the district");
  });

  it("offers only the speeds the zone has", () => {
    expect(speedOptions(null).map((option) => option.value)).toEqual(["scheduled"]);
    const options = speedOptions({ express: { surchargePaisa: 2000, minutes: 45 }, nextDay: true });
    expect(options.map((option) => option.value)).toEqual(["scheduled", "express", "next_day"]);
    expect(options[1]?.note).toBe("Within 45 minutes, ৳20.00 extra");
  });

  it("asks for the address before a quote", () => {
    expect(formProblem(form)).toBeNull();
    const address = (patch: Partial<AddressInput>) => ({
      ...form,
      address: { ...form.address, ...patch },
    });
    expect(formProblem(address({ line: " " }))).toBe("Enter the house and road");
    expect(formProblem(address({ area: "" }))).toBe("Enter the area");
    expect(formProblem(address({ postcode: "57" }))).toBe("A postcode has 4 digits");
    expect(formProblem({ ...address({ line: "", area: "" }), fulfilment: "pickup" })).toBeNull();
  });

  it("groups open slots by day", () => {
    const slot = (id: string, date: string, remaining: number, closesAt: string): StoreSlotDto => ({
      slotId: id,
      date,
      startTime: "10:00",
      endTime: "12:00",
      remaining,
      closesAt,
    });
    const now = new Date("2026-12-02T06:00:00Z");
    const days = slotsByDay(
      [
        slot("a", "2026-12-02", 3, "2026-12-02T03:00:00Z"),
        slot("b", "2026-12-02", 2, "2026-12-02T09:00:00Z"),
        slot("c", "2026-12-03", 0, "2026-12-03T03:00:00Z"),
        slot("d", "2026-12-03", 5, "2026-12-03T03:00:00Z"),
      ],
      now,
    );
    expect(days.map((day) => [day.date, day.slots.map((entry) => entry.slotId)])).toEqual([
      ["2026-12-02", ["b"]],
      ["2026-12-03", ["d"]],
    ]);
    expect(slotKey({ slotId: "d", date: "2026-12-03" })).toBe("d|2026-12-03");
  });

  it("reads the problems of a refused order", () => {
    const refused = new ApiError(
      422,
      "BUSINESS_RULE",
      "Cannot place",
      {
        problems: [{ code: "slot_full", message: "That time is full" }],
      },
      null,
    );
    expect(blockedProblems(refused)).toEqual([{ code: "slot_full", message: "That time is full" }]);
    expect(blockedProblems(new Error("x"))).toEqual([]);
  });
});

describe("order progress", () => {
  it("skips out-for-delivery for a pickup and stops on cancel", () => {
    expect(orderSteps("pickup")).not.toContain("out_for_delivery");
    expect(stepIndex("out_for_delivery", "delivery")).toBe(4);
    expect(stepIndex("cancelled", "delivery")).toBe(-1);
  });
});

describe("points and credit at checkout", () => {
  it("keeps points within the balance and in whole steps", () => {
    const points = { balance: 250, minRedeemPoints: 50 };
    expect(pointsProblem("", points)).toBeNull();
    expect(pointsProblem("200", points)).toBeNull();
    expect(pointsProblem("300", points)).toBe("You have 250 points");
    expect(pointsProblem("120", points)).toBe("Use points in steps of 50");
  });

  it("offers paying on account only when the account allows it", () => {
    expect(creditBlock(null)).toMatch(/credit account/);
    const open = {
      onHold: false,
      limitPaisa: 500_000,
      balancePaisa: 100_000,
      availablePaisa: 400_000,
    };
    expect(creditBlock(open)).toBeNull();
    expect(creditBlock({ ...open, onHold: true })).toBe("Your account is on hold");
    expect(creditBlock({ ...open, availablePaisa: 0 })).toBe("Your credit limit is used up");
  });
});
